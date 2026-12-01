#!/usr/bin/env node
// README 浏览器兼容表格的同源检查（spec 20261130-42ff 测试决策 seam 3，lint 级）。
//
// 单一事实源（README 是派生物，漂移即本脚本红）：
//   scripts/browser-baseline.json —— 最低版本线锚点（Canvas2D roundRect 版本线，A5 复核口径）；
//   .browserslistrc               —— 构建目标（playground 经 browserslist-to-esbuild 接线）。
//
// 可独立运行：node scripts/check-browser-baseline.mjs（npm script: pnpm check:browser-baseline）。
// 任一漂移以非零退出并打印「期望 / 实际」，全部通过打印一行绿并退出 0。
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const readmePath = path.join(root, "README.md");
const anchorPath = path.join(root, "scripts", "browser-baseline.json");
const browserslistPath = path.join(root, ".browserslistrc");

const problems = [];
const fail = (message) => problems.push(message);

const readFile = (filePath, label) => {
  try {
    return readFileSync(filePath, "utf8");
  } catch (error) {
    fail(`${label} 读取失败（${filePath}）：${error.message}`);
    return null;
  }
};

// ---------- 事实源装载 ----------

const anchorRaw = readFile(anchorPath, "锚点常量");
const browserslistRaw = readFile(browserslistPath, ".browserslistrc");
const readmeRaw = readFile(readmePath, "README");

let anchorMinVersions = null;
if (anchorRaw !== null) {
  const anchor = JSON.parse(anchorRaw); // 常量文件写坏属检查器自身故障，直接崩出栈定位
  if (anchor.anchor !== "CanvasRenderingContext2D.roundRect") {
    fail(`锚点常量的 anchor 应为 CanvasRenderingContext2D.roundRect，实际：${anchor.anchor}`);
  }
  if (typeof anchor.minVersions !== "object" || anchor.minVersions === null) {
    fail(`锚点常量缺 minVersions 对象（${anchorPath}）`);
  } else {
    anchorMinVersions = anchor.minVersions;
    for (const [engine, version] of Object.entries(anchorMinVersions)) {
      if (!Number.isInteger(version) || version <= 0) {
        fail(`锚点常量 ${engine} 版本应为正整数，实际：${version}`);
      }
    }
  }
}

// .browserslistrc 活动行：去注释、去空行、保序。
const browserslistTargets =
  browserslistRaw === null
    ? null
    : browserslistRaw
        .split("\n")
        .map((line) => line.replace(/#.*$/, "").trim())
        .filter((line) => line.length > 0);

// ---------- README 派生物解析 ----------

// 段落定位：### 标题起、到下一个 ##/### 标题止。找不到即漂移（README 缺段）。
const readSection = (readme, heading) => {
  const lines = readme.split("\n");
  const start = lines.findIndex((line) => line.trim() === heading);
  if (start === -1) return null;
  const end = lines.findIndex(
    (line, i) => i > start && /^#{2,3} /.test(line.trim()),
  );
  return lines.slice(start + 1, end === -1 ? lines.length : end).join("\n");
};

// 最低版本线表格：表头「| 浏览器 | 最低版本 |」，行「| Chrome | 99+ |」。
// 引擎行重复即报错（rows 后写覆盖先写，「加新行忘删旧行」会无声绕过对账）。
const readMinVersionTable = (section) => {
  if (section === null) return null;
  const rows = new Map();
  const rowLines = new Map();
  let sawHeader = false;
  for (const line of section.split("\n")) {
    const cells = line.split("|").map((cell) => cell.trim());
    if (cells.length < 3) continue;
    if (cells[1] === "浏览器" && cells[2] === "最低版本") {
      sawHeader = true;
      continue;
    }
    const version = /^(\d+)\+$/.exec(cells[2]);
    if (!sawHeader || !cells[1] || !version) continue;
    if (rows.has(cells[1])) {
      fail(
        `README 最低版本线 ${cells[1]} 行重复，对账口径不明：两行分别为「${rowLines.get(cells[1])}」与「${line.trim()}」`,
      );
    }
    rows.set(cells[1], Number(version[1]));
    rowLines.set(cells[1], line.trim());
  }
  return sawHeader ? rows : null;
};

// 构建目标说明：段内首个围栏代码块中的查询行（与 .browserslistrc 逐行对应）。
const readBuildTargetBlock = (section) => {
  if (section === null) return null;
  const fence = /```[^\n]*\n([\s\S]*?)```/.exec(section);
  if (fence === null) return null;
  return fence[1]
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
};

const minVersionTable =
  readmeRaw === null ? null : readMinVersionTable(readSection(readmeRaw, "### 最低版本线"));
const buildTargetBlock =
  readmeRaw === null ? null : readBuildTargetBlock(readSection(readmeRaw, "### 构建目标"));

// ---------- 一致性断言（期望值只来自两份事实源） ----------

if (readmeRaw === null) {
  fail("README 读取失败，无法核对派生内容");
} else {
  if (minVersionTable === null) {
    fail('README 缺「### 最低版本线」表格（表头须为「| 浏览器 | 最低版本 |」，版本格式「99+」）');
  } else {
    for (const [engine, expected] of Object.entries(anchorMinVersions ?? {})) {
      const actual = minVersionTable.get(engine);
      if (actual === undefined) {
        fail(`README 最低版本线缺 ${engine} 行（锚点要求 ${engine} ${expected}+）`);
      } else if (actual !== expected) {
        fail(`README 最低版本线 ${engine} ${actual}+ 与锚点 ${expected}+ 不一致（scripts/browser-baseline.json）`);
      }
    }
    for (const engine of minVersionTable.keys()) {
      if (!Object.hasOwn(anchorMinVersions ?? {}, engine)) {
        fail(`README 最低版本线多出锚点之外的引擎行：${engine}（锚点常量未声明，不得自行承诺）`);
      }
    }
  }

  if (buildTargetBlock === null) {
    fail("README 缺「### 构建目标」段落或段内没有围栏代码块列出 .browserslistrc 查询");
  } else if (browserslistTargets !== null) {
    const count = (list) =>
      [...new Set(list)].map((query) => [query, list.filter((q) => q === query).length]);
    const readmeCounts = count(buildTargetBlock);
    const fileCounts = count(browserslistTargets);
    for (const [query, expected] of fileCounts) {
      const actual = readmeCounts.find(([q]) => q === query)?.[1] ?? 0;
      if (actual !== expected) {
        fail(`README 构建目标中「${query}」出现 ${actual} 次，.browserslistrc 为 ${expected} 次`);
      }
    }
    for (const [query] of readmeCounts) {
      if (!browserslistTargets.includes(query)) {
        fail(`README 构建目标声明了 .browserslistrc 没有的查询：${query}`);
      }
    }
  }
}

if (problems.length > 0) {
  console.error(`浏览器基线同源检查：${problems.length} 处漂移`);
  for (const problem of problems) console.error(`- ${problem}`);
  process.exit(1);
}
console.log("浏览器基线同源检查通过：README 版本线 = 锚点常量（roundRect），构建目标 = .browserslistrc");
