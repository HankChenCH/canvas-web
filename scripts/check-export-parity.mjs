#!/usr/bin/env node
// 出口面对等清单检查（spec 20261201-d840 实现决策 2 护栏 a，lint 级）：
// 比对 canvas-editor-vue / canvas-editor-react 两包子路径出口的导出符号集与
// publishConfig 发布面结构，结构级差异即红。
//
// 对等口径：
// - 子路径覆盖：两包 exports 键集合比对（不含 `.` 与 ./package.json；css 出口
//   只比存在性——主题令牌另有 check-theme-tokens.mjs 锁）；
// - 符号集：每个非 css 子路径解析开发期出口目标（src 源码），静态解析 TS/TSX
//   源码收集导出符号（`export *` 递归、.vue 视为仅 default 的模块），并记录
//   type-only 符号（interface/type alias——等价类 2 判定用）；
// - `.` 聚合出口不做跨包符号比对（它是域 barrel 的并集，逐域比对已覆盖漂移），
//   只做结构自洽校验：各域子路径符号集必须 ⊆ `.` 的符号集；
// - publishConfig 发布面：两包 publishConfig.exports 键集合比对 + 共有键目标
//   结构逐字段比对（dist 切换形制同构）——check 只读开发期 exports 时的盲区
//   由本节补齐（65de finding 1 交接，工单 20261201-0433 落地）。
//
// 结构等价类（脚本内机器判定，无白名单文件——工单 20261201-0433 起白名单清零；
// 等价差异仍逐条打印，机器可见不静默）：
//   等价类 1 css 转发 shim：单侧独有的 css 出口若其源文件仅为 @import theme.css
//     的转发（注释除外），即历史兼容 shim——令牌面由 check-theme-tokens.mjs 锁
//     单源，转发出口不携带独立样式面，不要求另一包镜像（首例：vue ./panel-theme.css）。
//   等价类 2 绑定形态契约类型：单侧 type-only 且后缀 Props/Handle、且基名符号
//     两包同子路径皆导出——vue defineProps/defineExpose 的导出形态无对应物，
//     框架形态差异非行为漂移（首例：react CanvasSurfaceProps / GuidesOverlayHandle）。
//   等价类 3 spec 单侧指派面：登记于下方 SPEC_ASSIGNED（条目须带 spec 引用与
//     理由；登记过期未命中任何差异即红，防「删了差异忘删登记」）；仅接受 spec
//     文本显式指派单侧承载的条目（首例：spec FR-9/实现决策 4——文档交换 hooks
//     为 react 绑定职责「以 hooks/props 形态把该面暴露完整」，vue 宿主语义为
//     直接调用内核门面，spec 不要求 vue 侧补 composable）。
//
// 可独立运行：node scripts/check-export-parity.mjs（npm script: pnpm check:export-parity）。
import { readFileSync, existsSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import ts from "typescript";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PACKAGES = { vue: "canvas-editor-vue", react: "canvas-editor-react" };

// 等价类 3 登记（spec 单侧指派面；过期未命中即红）：
const SPEC_ASSIGNED = [
  {
    subpath: "./shared",
    side: "react",
    symbols: ["useDocumentExchange", "DocumentCodec", "DocumentExchange"],
    reason: "spec 20261201-d840 FR-9/实现决策 4：文档交换 hooks 是 react 绑定职责（hooks 形态暴露内核既有交换面），vue 宿主直接调 EditorSession 门面，spec 不要求 vue 侧 composable",
  },
  {
    subpath: "./canvas",
    side: "vue",
    symbols: ["ExpressionMagnifier"],
    reason: "spec 20261231-2f46 实现决策 5：放大浮层仅落 vue 绑定层（canvas-editor-vue），react 绑定不镜像该组件（显式单侧指派）；溯源补记：单侧承载先前由票 20261231-b0e9 改动面行落实，spec 显式指派句见 20270101-622a 收口补记",
  },
];

const problems = [];
const fail = (message) => problems.push(message);
const allDiffs = [];
/** 等价差异（机器判定放行，仍逐条打印：机器可见） */
const equivalent = [];

// ---------- 源码符号收集 ----------

/** 相对引用解析：补 .ts/.tsx/.vue/index.ts/index.tsx 后缀（包内无 paths 别名） */
function resolveModule(fromFile, specifier) {
  if (!specifier.startsWith(".")) return null;
  const base = path.resolve(path.dirname(fromFile), specifier);
  const candidates = [base, `${base}.ts`, `${base}.tsx`, `${base}.vue`, path.join(base, "index.ts"), path.join(base, "index.tsx")];
  const isFile = (candidate) => {
    try {
      return statSync(candidate).isFile();
    } catch {
      return false;
    }
  };
  return candidates.find(isFile) ?? null;
}

function collectBindingNames(name, names) {
  if (ts.isIdentifier(name)) {
    names.add(name.text);
  } else if (ts.isObjectBindingPattern(name) || ts.isArrayBindingPattern(name)) {
    for (const element of name.elements) {
      if (!ts.isOmittedExpression(element)) collectBindingNames(element.name, names);
    }
  }
}

/**
 * 解析一个源码模块的导出符号集（`export *` 递归展开；.vue 只有 default）。
 * 返回 { names, typeNames }：typeNames ⊆ names，只收 interface/type alias
 * 声明与 `export type { … }` 再出口（等价类 2 判定 type-only 用）。
 */
function collectExports(file, seen = new Set()) {
  const names = new Set();
  const typeNames = new Set();
  if (seen.has(file)) return { names, typeNames }; // 环防御
  seen.add(file);
  if (file.endsWith(".vue")) {
    names.add("default"); // SFC 组件经 barrel 以 `export { default as X }` 消费
    return { names, typeNames };
  }
  const source = ts.createSourceFile(
    file,
    readFileSync(file, "utf8"),
    ts.ScriptTarget.ES2022,
    true,
    file.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
  source.forEachChild((node) => {
    // export { A as B } from './x' / export * from './x' / export * as N from './x'
    if (ts.isExportDeclaration(node)) {
      const clause = node.exportClause;
      if (node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)) {
        const resolved = resolveModule(file, node.moduleSpecifier.text);
        if (resolved === null) {
          fail(`无法解析再出口：${path.relative(root, file)} → '${node.moduleSpecifier.text}'`);
        } else if (clause && ts.isNamespaceExport(clause)) {
          names.add(clause.name.text);
        } else if (clause && ts.isNamedExports(clause)) {
          for (const element of clause.elements) {
            // 导出名 = 别名（element.name）：`export { default as X }` 的对等符号是 X
            names.add(element.name.text);
            // `export type { X }` / `export { type X }`（声明级或元素级 type 标记）
            // 是 type-only 符号
            if (node.isTypeOnly || element.isTypeOnly) typeNames.add(element.name.text);
          }
        } else {
          const nested = collectExports(resolved, seen);
          for (const name of nested.names) names.add(name);
          for (const name of nested.typeNames) typeNames.add(name);
        }
      }
      return;
    }
    // export default
    if (ts.isExportAssignment(node)) {
      names.add("default");
      return;
    }
    // export const/function/class/interface/type/enum …
    const hasExport = node.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword) ?? false;
    if (!hasExport) return;
    if (ts.isVariableStatement(node)) {
      for (const declaration of node.declarationList.declarations) {
        collectBindingNames(declaration.name, names);
      }
    } else if (ts.isFunctionDeclaration(node) || ts.isClassDeclaration(node) || ts.isEnumDeclaration(node)) {
      if (node.name) names.add(node.name.text);
    } else if (ts.isInterfaceDeclaration(node) || ts.isTypeAliasDeclaration(node)) {
      names.add(node.name.text);
      typeNames.add(node.name.text);
    } else if (ts.isModuleDeclaration(node) && node.name && ts.isIdentifier(node.name)) {
      names.add(node.name.text);
    }
  });
  return { names, typeNames };
}

// ---------- 装载 ----------

const exportsBySide = {};
const publishExportsBySide = {};
for (const [side, pkgName] of Object.entries(PACKAGES)) {
  const pkgDir = path.join(root, "packages", pkgName);
  try {
    const pkg = JSON.parse(readFileSync(path.join(pkgDir, "package.json"), "utf8"));
    exportsBySide[side] = pkg.exports ?? {};
    publishExportsBySide[side] = pkg.publishConfig?.exports ?? null;
    if (publishExportsBySide[side] === null) {
      fail(`${pkgName} 缺 publishConfig.exports（发布面形制漂移）`);
    }
  } catch (error) {
    fail(`${pkgName} package.json 读取失败：${error.message}`);
    exportsBySide[side] = {};
    publishExportsBySide[side] = {};
  }
}

/** 开发期出口目标的源码路径（exports 形状 { types, default } 取 default） */
const devTarget = (exportValue) =>
  typeof exportValue === "string" ? exportValue : (exportValue?.default ?? null);
const isCssSubpath = (subpath, side) =>
  subpath === "./package.json" || String(devTarget(exportsBySide[side][subpath]) ?? "").endsWith(".css");
const subpathsOf = (side) => Object.keys(exportsBySide[side]).filter((k) => k !== ".");

/** 某侧某子路径的导出符号集（css/缺失返回 null） */
function symbolSetFor(side, subpath) {
  const target = devTarget(exportsBySide[side][subpath]);
  if (typeof target !== "string") return null;
  const file = path.join(root, "packages", PACKAGES[side], target);
  if (!existsSync(file)) {
    fail(`${PACKAGES[side]} 出口 ${subpath} 指向不存在的文件：${target}`);
    return { names: new Set(), typeNames: new Set() };
  }
  return collectExports(file);
}

// ---------- 等价类判定 ----------

/** 等价类 1：css 源文件是否为 theme.css 纯转发 shim（剥注释后仅剩 @import theme.css） */
function isCssThemeShim(side, subpath) {
  const target = devTarget(exportsBySide[side][subpath]);
  if (typeof target !== "string" || !target.endsWith(".css")) return false;
  const file = path.join(root, "packages", PACKAGES[side], target);
  let css;
  try {
    css = readFileSync(file, "utf8");
  } catch {
    return false;
  }
  const body = css.replace(/\/\*[\s\S]*?\*\//g, "").trim();
  if (body === "") return false; // 空文件不判 shim（转发必须显式指到单源）
  const lines = body.split(";").map((line) => line.trim()).filter((line) => line !== "");
  return lines.length > 0 && lines.every((line) => /^@import\s+['"]\.\/theme\.css['"]$/.test(line));
}

/** 等价类 2：单侧 type-only 的 Props/Handle 形态契约类型，基名两包同子路径皆导出 */
function isFormContractType(diff) {
  const { subpath, side, symbol } = diff;
  const otherSide = side === "vue" ? "react" : "vue";
  const match = /^(.+)(Props|Handle)$/.exec(symbol);
  if (match === null) return false;
  const base = match[1];
  const own = symbolSetFor(side, subpath);
  const other = symbolSetFor(otherSide, subpath);
  return own.typeNames.has(symbol) && other.names.has(base) && own.names.has(base);
}

/** 等价类 3：spec 单侧指派登记命中（按条目×符号去重——一条登记豁免多个符号） */
const specAssignedHits = new Set();
function isSpecAssigned(diff) {
  const { subpath, side, symbol } = diff;
  const index = SPEC_ASSIGNED.findIndex(
    (entry, i) =>
      entry.subpath === subpath && entry.side === side && entry.symbols.includes(symbol),
  );
  if (index === -1) return false;
  const hitKey = `${index}:${symbol}`;
  if (specAssignedHits.has(hitKey)) return false; // 同符号重复差异只放行一次
  specAssignedHits.add(hitKey);
  return true;
}

/** 差异分类：命中等价类返回理由（放行并打印），否则 null（红） */
function classify(diff) {
  if (diff.symbol === "*") {
    // 子路径级差异：等价类 1（css 转发 shim）
    if (isCssThemeShim(diff.side, diff.subpath)) {
      return "css 转发 shim（源文件仅 @import theme.css，令牌面由 check-theme-tokens 锁单源；历史兼容出口不镜像）";
    }
    return null;
  }
  if (isFormContractType(diff)) {
    return "绑定形态契约类型（type-only Props/Handle，基名组件两包皆有导出；vue defineProps/defineExpose 无导出对应物）";
  }
  if (isSpecAssigned(diff)) {
    return `spec 单侧指派面：${SPEC_ASSIGNED.find((e) => e.symbols.includes(diff.symbol) && e.subpath === diff.subpath)?.reason ?? ""}`;
  }
  return null;
}

// ---------- 子路径覆盖比对 ----------

const union = [...new Set([...subpathsOf("vue"), ...subpathsOf("react")])].sort();
for (const subpath of union) {
  const inVue = subpath in exportsBySide.vue;
  const inReact = subpath in exportsBySide.react;
  if (inVue && inReact) continue;
  allDiffs.push({ subpath, side: inVue ? "vue" : "react", symbol: "*" });
}

// ---------- 符号集比对（两包共有的非 css 子路径） ----------

for (const subpath of union) {
  if (!(subpath in exportsBySide.vue && subpath in exportsBySide.react)) continue;
  if (isCssSubpath(subpath, "vue")) continue;
  const vueSet = symbolSetFor("vue", subpath);
  const reactSet = symbolSetFor("react", subpath);
  if (vueSet === null || reactSet === null) {
    fail(`子路径 ${subpath} 出口形状异常（开发期目标应为 { types, default } 指向源码）`);
    continue;
  }
  for (const symbol of [...vueSet.names].filter((s) => !reactSet.names.has(s)).sort()) {
    allDiffs.push({ subpath, side: "vue", symbol });
  }
  for (const symbol of [...reactSet.names].filter((s) => !vueSet.names.has(s)).sort()) {
    allDiffs.push({ subpath, side: "react", symbol });
  }
}

// ---------- `.` 聚合出口结构自洽（域符号集 ⊆ 根符号集，包内各自校验） ----------

for (const side of Object.keys(PACKAGES)) {
  const rootTarget = devTarget(exportsBySide[side]["."]);
  if (typeof rootTarget !== "string") {
    fail(`${PACKAGES[side]} 缺 . 聚合出口`);
    continue;
  }
  const rootSet = collectExports(path.join(root, "packages", PACKAGES[side], rootTarget));
  for (const subpath of subpathsOf(side)) {
    if (isCssSubpath(subpath, side)) continue;
    const set = symbolSetFor(side, subpath);
    const missing = [...set.names].filter((s) => !rootSet.names.has(s)).sort();
    if (missing.length > 0) {
      fail(`${PACKAGES[side]} 的 ${subpath} 符号未进根 barrel：${missing.join(", ")}`);
    }
  }
}

// ---------- publishConfig 发布面比对（键集合 + 共有键目标结构同构） ----------

if (publishExportsBySide.vue !== null && publishExportsBySide.react !== null) {
  const publishUnion = [...new Set([...Object.keys(publishExportsBySide.vue), ...Object.keys(publishExportsBySide.react)])].sort();
  for (const subpath of publishUnion) {
    const inVue = subpath in publishExportsBySide.vue;
    const inReact = subpath in publishExportsBySide.react;
    if (!(inVue && inReact)) {
      const diff = { subpath, side: inVue ? "vue" : "react", symbol: "*" };
      const reason = classify(diff);
      if (reason !== null) {
        equivalent.push({ surface: "publishConfig", ...diff, reason });
      } else {
        allDiffs.push({ publish: true, ...diff });
      }
      continue;
    }
    // 共有键：目标结构逐字段同构（dist 切换形制漂移即红）
    const vueTarget = JSON.stringify(publishExportsBySide.vue[subpath]);
    const reactTarget = JSON.stringify(publishExportsBySide.react[subpath]);
    if (vueTarget !== reactTarget) {
      fail(`publishConfig 出口 ${subpath} 切换形制两包不同构：vue=${vueTarget} react=${reactTarget}`);
    }
  }
}

// ---------- 差异对账（等价类放行 + spec 登记过期检查） ----------

const unclassified = [];
for (const diff of allDiffs) {
  const reason = classify(diff);
  if (reason !== null) {
    equivalent.push({ surface: diff.publish ? "publishConfig" : "exports", ...diff, reason });
  } else {
    unclassified.push(diff);
  }
}
// spec 登记过期：条目内任一登记符号未命中任何差异（防「删了差异忘删登记」）
for (let i = 0; i < SPEC_ASSIGNED.length; i++) {
  const stale = SPEC_ASSIGNED[i].symbols.filter((s) => !specAssignedHits.has(`${i}:${s}`));
  if (stale.length > 0) {
    fail(
      `spec 单侧指派登记过期（符号未命中任何差异，请删除）：[${SPEC_ASSIGNED[i].subpath}] ${SPEC_ASSIGNED[i].side} ${stale.join("/")}（${SPEC_ASSIGNED[i].reason}）`,
    );
  }
}

// ---------- 结论 ----------

if (problems.length > 0 || unclassified.length > 0) {
  console.error("出口面对等清单检查：红");
  for (const problem of problems) console.error(problem);
  if (unclassified.length > 0) {
    console.error("未豁免的出口面差异（补齐镜像或在等价类/登记留口径）：");
    for (const diff of unclassified) {
      console.error(
        `  [${diff.publish ? "publishConfig " : ""}${diff.subpath}] 仅 ${diff.side} 包有：${diff.symbol}`,
      );
    }
  }
  process.exit(1);
}
console.log(
  `出口面对等清单检查：绿（exports 子路径 ${union.length} 条比对，publishConfig 键 ${publishExportsBySide.vue ? Object.keys(publishExportsBySide.vue).length : 0} 条比对；差异 ${allDiffs.length} 条全为结构等价类，白名单文件已清零）`,
);
for (const item of equivalent) {
  console.log(`  等价放行 [${item.surface} ${item.subpath}] 仅 ${item.side} 包有：${item.symbol} —— ${item.reason}`);
}
