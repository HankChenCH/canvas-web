#!/usr/bin/env bash
# registry 跨包类型互检（spec 20261201-ecbe 实现决策 4，工票 20261201-7903）：
# 两模式共用两腿夹具（fixtures/readme-minimal + fixtures/full-assembly，只过
# tsc --noEmit 类型面不执行渲染），任一模式任一腿类型错误即红（退出非零）。
#
#   pack      workspace pack 模式（PR/push 门，ci.yml job）：四个 workspace 包
#             build → pack tarball → 临时目录干净安装 → 两腿同一 tsc 命令。
#             前置：仓库根已 pnpm install。pnpm overrides 把四包钉到 tarball——
#             editor 对 renderer 的依赖经 pack 重写为区间（workspace:* → ^x.y.z），
#             不钉则临时安装会落回 registry 上的同名旧版（旧 setImage 面），装出来
#             就不是被测组合。@hankchen/canvas 核心不在本仓，走 registry caret
#             （与 workspace 模式同源，见 fixtures/full-assembly/package.json）。
#   registry  registry latest 模式（每日 schedule 巡检 + check:registry-type-guard，
#             FR-2 集成级承载）：干净目录 npm 安装 published latest 包组（canvas +
#             editor + renderer + vue + react）→ npm ls 无冲突断言 → 两腿同一 tsc
#             命令。发布链（renderer 3.0.0 等，票 20261201-2708）落地前该腿对
#             putImage 必红——那是护栏在抓已发布态的缝隙，绿态证据归验收报告。
#
# 临时宿主目录退出即清（TYPE_GUARD_KEEP=1 保留，路径见输出，供负向注入等调试复用）；
# 夹具 src + tsconfig 进临时目录，package.json 不带——干净安装的依赖形制正是被测组合。
# 用法：bash scripts/registry-type-guard.sh pack|registry
set -euo pipefail

MODE="${1:?用法: registry-type-guard.sh pack|registry}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
WORK="$(mktemp -d "${TMPDIR:-/tmp}/registry-type-guard.XXXXXX")"
trap '[[ "${TYPE_GUARD_KEEP:-}" == 1 ]] || rm -rf "$WORK"' EXIT
echo "临时宿主目录：$WORK"

# ---- 两腿夹具落临时宿主（src + tsconfig；同一 tsc 命令跨模式复用） ----
mkdir -p "$WORK/fixtures/readme-minimal" "$WORK/fixtures/full-assembly"
cp -R "$ROOT/fixtures/readme-minimal/src" "$WORK/fixtures/readme-minimal/src"
cp "$ROOT/fixtures/readme-minimal/tsconfig.json" "$WORK/fixtures/readme-minimal/tsconfig.json"
cp -R "$ROOT/fixtures/full-assembly/src" "$WORK/fixtures/full-assembly/src"
cp "$ROOT/fixtures/full-assembly/tsconfig.json" "$WORK/fixtures/full-assembly/tsconfig.json"
cp "$ROOT/tsconfig.base.json" "$WORK/tsconfig.base.json"

run_legs() {
  local failed=""
  for leg in readme-minimal full-assembly; do
    if (cd "$WORK" && ./node_modules/.bin/tsc --noEmit -p "fixtures/$leg/tsconfig.json"); then
      echo "[腿] ${leg}：tsc 绿"
    else
      echo "[腿] ${leg}：tsc 红（类型错误即互检命中）" >&2
      failed="$leg"
    fi
  done
  [[ -z "$failed" ]] || { echo "互检红：$MODE 模式 $failed 腿类型错误" >&2; return 1; }
  echo "互检绿：$MODE 模式两腿 tsc 全绿"
}

PACKAGES="canvas-browser-renderer canvas-editor canvas-editor-vue canvas-editor-react"

if [[ "$MODE" == "pack" ]]; then
  echo "== registry 跨包类型互检：workspace pack 模式 =="
  cd "$ROOT"
  # 发布形制先行：tarball 的 publishConfig.exports 切 dist 面，缺 build 即空壳包
  pnpm --filter "@hankchen/canvas-browser-renderer" --filter "@hankchen/canvas-editor" \
    --filter "@hankchen/canvas-editor-vue" --filter "@hankchen/canvas-editor-react" build
  mkdir -p "$WORK/pkgs"
  override_lines=""
  for dir in $PACKAGES; do
    pnpm --filter "@hankchen/$dir" pack --pack-destination "$WORK/pkgs" >/dev/null
    version="$(node -p "require('$ROOT/packages/$dir/package.json').version")"
    tarball="$WORK/pkgs/hankchen-$dir-$version.tgz"
    [[ -f "$tarball" ]] || { echo "pack 产物缺失：$tarball（pnpm pack 命名形制漂移？）" >&2; exit 1; }
    override_lines="${override_lines}  \"@hankchen/$dir\": \"file:./pkgs/$(basename "$tarball")\"\n"
    echo "packed @hankchen/$dir@$version"
  done
  # overrides 写 pnpm-workspace.yaml（pnpm 10 起不再读 package.json 的 pnpm 字段）
  cat > "$WORK/pnpm-workspace.yaml" <<YAML
overrides:
$(printf '%b' "$override_lines")
YAML
  cat > "$WORK/package.json" <<JSON
{
  "name": "registry-type-guard-pack-host",
  "private": true,
  "dependencies": {
    "@hankchen/canvas": "^2.1.0",
    "@hankchen/canvas-browser-renderer": "*",
    "@hankchen/canvas-editor": "*",
    "@hankchen/canvas-editor-react": "*",
    "@hankchen/canvas-editor-vue": "*"
  },
  "devDependencies": {
    "@types/react": "^19.2.7",
    "react": "^19.2.4",
    "typescript": "~5.9.3",
    "vue": "^3.5.0"
  }
}
JSON
  (cd "$WORK" && pnpm install --no-frozen-lockfile >/dev/null)
elif [[ "$MODE" == "registry" ]]; then
  echo "== registry 跨包类型互检：registry latest 模式 =="
  cat > "$WORK/package.json" <<'JSON'
{
  "name": "registry-type-guard-latest-host",
  "private": true,
  "dependencies": {
    "@hankchen/canvas": "latest",
    "@hankchen/canvas-browser-renderer": "latest",
    "@hankchen/canvas-editor": "latest",
    "@hankchen/canvas-editor-react": "latest",
    "@hankchen/canvas-editor-vue": "latest"
  },
  "devDependencies": {
    "@types/react": "^19.2.7",
    "react": "^19.2.4",
    "typescript": "~5.9.3",
    "vue": "^3.5.0"
  }
}
JSON
  (cd "$WORK" && npm install --no-audit --no-fund >/dev/null)
  # 安装树自洽断言（FR-2）：npm ls 对 UNMET/INVALID 非零退出，版本树随输出留痕
  (cd "$WORK" && npm ls @hankchen/canvas @hankchen/canvas-browser-renderer \
    @hankchen/canvas-editor @hankchen/canvas-editor-react @hankchen/canvas-editor-vue)
else
  echo "未知模式：$MODE（pack|registry）" >&2
  exit 1
fi

run_legs
