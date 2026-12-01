#!/usr/bin/env node
// 夹具同步检查（spec 20261201-ecbe 实现决策 5，工票 20261201-7903，lint 级）：
// 三份包 README 的最小用法代码块 ↔ fixtures/readme-minimal 夹具文件的内容一致性
// 比对——README 改块而夹具未跟（或反向）即红，防护栏夹具与用户文档漂移。
// 先例：check:export-parity 的内容比对形态（ADR 0004）。
//
// 抽块口径（写模式与检查模式共用同一实现，「原样抽为夹具」的唯一权威）：
// - 按 FIXTURES 配置的章节标题前缀定位章节，收其下（至下一个任意级标题为止）
//   全部指定语言围栏块，按出现顺序拼接，块间以一个空行分隔；
// - 块内容除「首尾空行收齐 + 末尾单换行」外逐字节原样保留；
// - 章节缺失 / 章节下无指定语言围栏块即抛错红（README 结构漂移同步暴露）。
//
// 用法：
//   node scripts/readme-fixture-sync.mjs          # 写模式：从 README 抽块写夹具文件（开发期生成工具）
//   node scripts/readme-fixture-sync.mjs --check  # 检查模式：内存重抽与盘上夹具逐字节比对，漂移即非零退出
// package.json scripts: readme-fixture-sync（写）/ check:fixture-sync（检查，CI 闸门）。
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

/** README → 夹具映射：章节标题前缀 + 围栏语言定位「最小用法块」（spec FR-4 三块） */
const FIXTURES = [
  {
    readme: "packages/canvas-browser-renderer/README.md",
    out: "fixtures/readme-minimal/src/canvas-browser-renderer.ts",
    lang: "ts",
    sections: ["## 使用"],
  },
  {
    readme: "packages/canvas-editor-vue/README.md",
    out: "fixtures/readme-minimal/src/canvas-editor-vue.ts",
    lang: "ts",
    sections: ["## 使用"],
  },
  {
    readme: "packages/canvas-editor-react/README.md",
    out: "fixtures/readme-minimal/src/canvas-editor-react.tsx",
    lang: "tsx",
    sections: ["## 最小用法一", "## 最小用法二"],
  },
];

/**
 * 从 README 文本抽配置章节的指定语言围栏块并拼为夹具内容。
 * 围栏状态机跨整篇扫描（围栏内的 # 不算标题）；任一配置章节未命中或其下
 * 无指定语言块即抛错（带来源指认）。
 */
function extractFixtureContent(readmeText, sections, lang, source) {
  const blocks = [];
  const pending = [...sections];
  let inSection = false;
  let collecting = null;
  for (const line of readmeText.split("\n")) {
    const trimmed = line.trim();
    if (collecting !== null) {
      if (trimmed === "```") {
        blocks.push(collecting);
        collecting = null;
      } else {
        collecting.push(line);
      }
      continue;
    }
    if (trimmed.startsWith("```")) {
      if (inSection && trimmed.slice(3).trim() === lang) collecting = [];
      continue;
    }
    if (/^#{1,6}\s/.test(trimmed)) {
      const hit = pending.findIndex((prefix) => trimmed.startsWith(prefix));
      inSection = hit !== -1;
      if (hit !== -1) pending.splice(hit, 1);
    }
  }
  if (pending.length > 0) {
    throw new Error(
      `${source} 未命中章节：${pending.join("、")}（README 标题漂移？请同步本脚本的 sections 配置）`,
    );
  }
  if (blocks.length === 0) {
    throw new Error(`${source} 配置章节下无 \`${lang}\` 围栏块（抽块配置或 README 结构漂移）`);
  }
  return blocks
    .map((block) => {
      while (block.length > 0 && block[0].trim() === "") block.shift();
      while (block.length > 0 && block.at(-1).trim() === "") block.pop();
      return block.join("\n") + "\n";
    })
    .join("\n");
}

const check = process.argv.includes("--check");
let drifted = false;
for (const fixture of FIXTURES) {
  const readmePath = path.join(root, fixture.readme);
  const outPath = path.join(root, fixture.out);
  let expected;
  try {
    expected = extractFixtureContent(
      readFileSync(readmePath, "utf8"),
      fixture.sections,
      fixture.lang,
      fixture.readme,
    );
  } catch (error) {
    console.error(`夹具同步检查：红（${error.message}）`);
    process.exit(1);
  }
  if (!check) {
    mkdirSync(path.dirname(outPath), { recursive: true });
    writeFileSync(outPath, expected);
    console.log(
      `已从 ${fixture.readme} 抽 ${fixture.sections.length} 章节的 \`${fixture.lang}\` 块 → ${fixture.out}`,
    );
    continue;
  }
  const actual = readFileSync(outPath, "utf8");
  if (actual === expected) continue;
  drifted = true;
  console.error(`夹具同步检查：红（${fixture.out} 与 ${fixture.readme} 抽块不一致）`);
  const expectedLines = expected.split("\n");
  const actualLines = actual.split("\n");
  for (let i = 0; i < Math.max(expectedLines.length, actualLines.length); i++) {
    if (expectedLines[i] !== actualLines[i]) {
      console.error(`  首差异在第 ${i + 1} 行：`);
      console.error(`    README 抽块期望：${JSON.stringify(expectedLines[i] ?? "<无>")}`);
      console.error(`    夹具实际      ：${JSON.stringify(actualLines[i] ?? "<无>")}`);
      break;
    }
  }
}
if (check) {
  if (drifted) process.exit(1);
  console.log(
    `夹具同步检查：绿（${FIXTURES.length} 份 README 最小用法块 ↔ 夹具逐字节一致）`,
  );
}
