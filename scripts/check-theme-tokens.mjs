#!/usr/bin/env node
// 主题令牌同源检查（spec 20261201-d840 测试决策 seam 2，lint 级；spec
// 20261201-359b FR-5 扩值比对）：
// 比对 canvas-editor-vue / canvas-editor-react 两包 theme.css 的自定义属性
// （--cn-* 令牌）名集合与字面量值——任一包单边增删令牌、或同名令牌值漂移、
// 或声明缺终结分号即红，输出差异令牌与两侧值清单（spec FR-5 异常流负向验证
// 条目）。
//
// 事实源：两包 package.json exports 的 ./theme.css 出口（单源接线，漂移即找不到
// 目标文件而红）。可独立运行：node scripts/check-theme-tokens.mjs
// （npm script: pnpm check:theme-tokens）。全部通过打印一行绿并退出 0。
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PACKAGES = ["canvas-editor-vue", "canvas-editor-react"];

const problems = [];
const fail = (message) => problems.push(message);

/** 从 package.json exports 解析 theme.css 实际路径（开发期出口指 src） */
function themeCssPath(pkgName) {
  const pkgDir = path.join(root, "packages", pkgName);
  let pkg;
  try {
    pkg = JSON.parse(readFileSync(path.join(pkgDir, "package.json"), "utf8"));
  } catch (error) {
    fail(`${pkgName} package.json 读取失败：${error.message}`);
    return null;
  }
  const target = pkg.exports?.["./theme.css"];
  if (typeof target !== "string") {
    fail(`${pkgName} exports 缺 ./theme.css 字符串出口（形制漂移）`);
    return null;
  }
  return path.join(pkgDir, target);
}

/**
 * 提取 css 文件中「定义」的自定义属性（声明 `--x: 值;`；var() 消费不冒号
 * 结尾，不计入）：单遍扫描按名收集字面量值序列，名集合由同一次扫描的键集
 * 派生——名与值口径由构造保证同源，不存在「名计入、值缺席」的漂移缝隙。
 * 同名令牌跨选择器重复定义是主题覆盖的正常形态（夜间/日间块各一处）——值
 * 收集为声明序列表逐处比对（任一处漂移即红，不取 last-wins 以免漏掉首处
 * 定义）。
 *
 * 声明缺终结分号（值串终止于块边界或文件尾而非 `;`）显式报红并指认令牌名，
 * 不静默跳过（CODING_STANDARDS：降级必须可观察或留痕）——字面量口径在该
 * 声明上取值失效，红即人工补分号。
 *
 * 值口径 = 字面量文本全等（spec 20261201-359b FR-5，不做 css 语义解析）：
 * 首尾 trim 沿名集合比对既有规整先例；引号、大小写、内部空白（跨行续行）
 * 一律不规整——镜像文件的格式差异也是字面量差异，红即人工对齐。值含 `;`
 * 超出口径（扫描按声明终结符切分），出现需人工对齐。
 */
function tokenTable(cssFile, label) {
  let css;
  try {
    css = readFileSync(cssFile, "utf8");
  } catch (error) {
    fail(`${label} theme.css 读取失败（${cssFile}）：${error.message}`);
    return null;
  }
  const values = new Map();
  for (const match of css.matchAll(/(--[A-Za-z][\w-]*)\s*:\s*([^;{}]*?)(;|(?=[{}])|$)/g)) {
    if (match[3] !== ";") {
      fail(`${label} 自定义属性声明缺终结分号：${match[1]}（值串终止于块边界或文件尾）`);
    }
    const occurrences = values.get(match[1]) ?? [];
    occurrences.push(match[2].trim());
    values.set(match[1], occurrences);
  }
  return { names: new Set(values.keys()), values };
}

/** 差异清单展示：多处定义带处序号；跨行字面量把换行显式标出保单行可读 */
function formatValues(occurrences) {
  const shown = occurrences.map((value) => value.replace(/\n/g, "\\n"));
  return shown.length === 1
    ? shown[0]
    : shown.map((value, index) => `第${index + 1}处 ${value}`).join(" / ");
}

// ---------- 比对 ----------

const sides = PACKAGES.map((pkgName) => {
  const file = themeCssPath(pkgName);
  return { pkgName, file, table: file === null ? null : tokenTable(file, pkgName) };
});

if (sides.every((s) => s.table !== null)) {
  const [vue, react] = sides;
  const onlyInVue = [...vue.table.names].filter((n) => !react.table.names.has(n)).sort();
  const onlyInReact = [...react.table.names].filter((n) => !vue.table.names.has(n)).sort();
  if (onlyInVue.length > 0) {
    fail(`仅 vue 包有的令牌（react 缺镜像）：\n  ${onlyInVue.join("\n  ")}`);
  }
  if (onlyInReact.length > 0) {
    fail(`仅 react 包有的令牌（vue 缺镜像）：\n  ${onlyInReact.join("\n  ")}`);
  }
  // 值比对（FR-5）：名集合一致的同名令牌，逐名比对声明序值列表——
  // 名与两侧值一次收齐再判漂移（名集合派生自值表键集，检索必命中）
  const drifted = [...vue.table.names]
    .filter((n) => react.table.names.has(n))
    .sort()
    .map((name) => ({
      name,
      vueValues: vue.table.values.get(name),
      reactValues: react.table.values.get(name),
    }))
    .filter(({ vueValues, reactValues }) => {
      return (
        vueValues.length !== reactValues.length ||
        vueValues.some((value, index) => value !== reactValues[index])
      );
    })
    .map(({ name, vueValues, reactValues }) => {
      return `  ${name}\n    vue   = ${formatValues(vueValues)}\n    react = ${formatValues(reactValues)}`;
    });
  if (drifted.length > 0) {
    fail(`同名令牌值漂移（字面量不一致）${drifted.length} 个：\n${drifted.join("\n")}`);
  }
}

// ---------- 结论 ----------

if (problems.length > 0) {
  console.error("主题令牌同源检查：红");
  for (const problem of problems) console.error(problem);
  process.exit(1);
}
const [vue, react] = sides;
console.log(
  `主题令牌同源检查：绿（vue/react 两包 theme.css 令牌名与值一致，共 ${vue.table.names.size} 个令牌）`,
);
