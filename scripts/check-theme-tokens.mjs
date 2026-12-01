#!/usr/bin/env node
// 主题令牌同源检查（spec 20261201-d840 测试决策 seam 2，lint 级）：
// 比对 canvas-editor-vue / canvas-editor-react 两包 theme.css 的自定义属性
// （--cn-* 令牌）名集合——任一包单边增删令牌即红，输出差异令牌清单（spec FR-5
// 异常流负向验证条目）。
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
 * 提取 css 文件中「定义」的自定义属性名集合（声明 `--x:`；var() 消费不冒号
 * 结尾，不计入）。对账显式拒绝重复定义间的命名冲突不适用——同名令牌跨选择器
 * 重复定义是主题覆盖的正常形态，集合语义按名去重。
 */
function tokenNames(cssFile, label) {
  let css;
  try {
    css = readFileSync(cssFile, "utf8");
  } catch (error) {
    fail(`${label} theme.css 读取失败（${cssFile}）：${error.message}`);
    return null;
  }
  const names = new Set();
  for (const match of css.matchAll(/--[A-Za-z][\w-]*\s*:/g)) {
    names.add(match[0].replace(/\s*:$/, "").trim());
  }
  return names;
}

// ---------- 比对 ----------

const sides = PACKAGES.map((pkgName) => {
  const file = themeCssPath(pkgName);
  return { pkgName, file, names: file === null ? null : tokenNames(file, pkgName) };
});

if (sides.every((s) => s.names instanceof Set) && sides.length === 2) {
  const [vue, react] = sides;
  const onlyInVue = [...vue.names].filter((n) => !react.names.has(n)).sort();
  const onlyInReact = [...react.names].filter((n) => !vue.names.has(n)).sort();
  if (onlyInVue.length > 0) {
    fail(`仅 vue 包有的令牌（react 缺镜像）：\n  ${onlyInVue.join("\n  ")}`);
  }
  if (onlyInReact.length > 0) {
    fail(`仅 react 包有的令牌（vue 缺镜像）：\n  ${onlyInReact.join("\n  ")}`);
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
  `主题令牌同源检查：绿（vue/react 两包 theme.css 令牌名集合一致，共 ${vue.names.size} 个令牌）`,
);
