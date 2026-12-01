#!/usr/bin/env node
// 出口面对等清单检查（spec 20261201-d840 实现决策 2 护栏 a，lint 级）：
// 比对 canvas-editor-vue / canvas-editor-react 两包子路径出口的导出符号集，
// 结构级差异即红；白名单（scripts/export-parity.whitelist.json）显式豁免须留
// 理由（spec FR-6 异常流负向验证条目）。
//
// 对等口径：
// - 子路径覆盖：两包 exports 键集合比对（不含 `.` 与 ./package.json；css 出口
//   只比存在性——主题令牌另有 check-theme-tokens.mjs 锁）；
// - 符号集：每个非 css 子路径解析开发期出口目标（src 源码），静态解析 TS/TSX
//   源码收集导出符号（`export *` 递归、.vue 视为仅 default 的模块）；
// - `.` 聚合出口不做跨包符号比对（它是域 barrel 的并集，逐域比对已覆盖漂移），
//   只做结构自洽校验：各域子路径符号集必须 ⊆ `.` 的符号集。
// 白名单条目 { subpath, side, symbol, reason }：symbol '*' = 整条子路径仅在
// side 一侧；白名单条目未命中任何差异、或条目重复 = 白名单过期，同样红
// （防「删了差异忘删豁免」与重复条目对账歧义的假绿）。
//
// 可独立运行：node scripts/check-export-parity.mjs（npm script: pnpm check:export-parity）。
import { readFileSync, existsSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import ts from "typescript";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PACKAGES = { vue: "canvas-editor-vue", react: "canvas-editor-react" };
const whitelistPath = path.join(root, "scripts", "export-parity.whitelist.json");

const problems = [];
const fail = (message) => problems.push(message);
const allDiffs = [];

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

/** 解析一个源码模块的导出符号集（`export *` 递归展开；.vue 只有 default） */
function collectExports(file, seen = new Set()) {
  const names = new Set();
  if (seen.has(file)) return names; // 环防御
  seen.add(file);
  if (file.endsWith(".vue")) {
    names.add("default"); // SFC 组件经 barrel 以 `export { default as X }` 消费
    return names;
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
          }
        } else {
          for (const nested of collectExports(resolved, seen)) names.add(nested);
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
    } else if (ts.isModuleDeclaration(node) && node.name && ts.isIdentifier(node.name)) {
      names.add(node.name.text);
    }
  });
  return names;
}

// ---------- 装载 ----------

const exportsBySide = {};
for (const [side, pkgName] of Object.entries(PACKAGES)) {
  const pkgDir = path.join(root, "packages", pkgName);
  try {
    const pkg = JSON.parse(readFileSync(path.join(pkgDir, "package.json"), "utf8"));
    exportsBySide[side] = pkg.exports ?? {};
  } catch (error) {
    fail(`${pkgName} package.json 读取失败：${error.message}`);
    exportsBySide[side] = {};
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
    return new Set();
  }
  return collectExports(file);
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
  for (const symbol of [...vueSet].filter((s) => !reactSet.has(s)).sort()) {
    allDiffs.push({ subpath, side: "vue", symbol });
  }
  for (const symbol of [...reactSet].filter((s) => !vueSet.has(s)).sort()) {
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
    const missing = [...set].filter((s) => !rootSet.has(s)).sort();
    if (missing.length > 0) {
      fail(`${PACKAGES[side]} 的 ${subpath} 符号未进根 barrel：${missing.join(", ")}`);
    }
  }
}

// ---------- 白名单对账 ----------

let whitelist = [];
try {
  whitelist = JSON.parse(readFileSync(whitelistPath, "utf8"));
  if (!Array.isArray(whitelist)) fail("白名单文件应为数组（scripts/export-parity.whitelist.json）");
} catch (error) {
  fail(`白名单读取失败（${whitelistPath}）：${error.message}`);
}

const usedWhitelist = new Set();
const matchedDiffs = new Set();
allDiffs.forEach((diff, i) => {
  const index = whitelist.findIndex(
    (entry, j) =>
      !usedWhitelist.has(j) &&
      entry.subpath === diff.subpath &&
      entry.side === diff.side &&
      entry.symbol === diff.symbol,
  );
  if (index !== -1) {
    usedWhitelist.add(index);
    matchedDiffs.add(i);
  }
});
// 白名单条目重复 = 对账歧义（后写覆盖先写是典型假绿），显式拒绝
const seenEntries = new Set();
for (let j = 0; j < whitelist.length; j++) {
  const entry = whitelist[j];
  const key = `${entry.subpath}|${entry.side}|${entry.symbol}`;
  if (seenEntries.has(key)) fail(`白名单条目重复：${key}`);
  seenEntries.add(key);
  if (!usedWhitelist.has(j)) {
    fail(`白名单条目未命中任何差异（过期豁免，请删除）：${key}（理由：${entry.reason ?? "未填"}）`);
  }
}

// ---------- 结论 ----------

const unwhitelisted = allDiffs.filter((_, i) => !matchedDiffs.has(i));

if (problems.length > 0 || unwhitelisted.length > 0) {
  console.error("出口面对等清单检查：红");
  for (const problem of problems) console.error(problem);
  if (unwhitelisted.length > 0) {
    console.error("未豁免的出口面差异（补齐镜像或在白名单留理由）：");
    for (const diff of unwhitelisted) {
      console.error(`  [${diff.subpath}] 仅 ${diff.side} 包有：${diff.symbol}`);
    }
  }
  process.exit(1);
}
console.log(
  `出口面对等清单检查：绿（子路径 ${union.length} 条比对，差异 ${allDiffs.length} 条全在白名单且各带理由）`,
);
