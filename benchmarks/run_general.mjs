// 28 ordinary programs on the BloodJS VM and QuickJS-NG: node benchmarks/run_general.mjs [--passes N]
// The engines take turns, each program keeps its fastest run, and both must return the results of Node.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const at = process.argv.indexOf("--passes");
const passes = at < 0 ? 3 : Number(process.argv[at + 1]);
if (!Number.isInteger(passes) || passes < 1) throw new Error("--passes needs a whole number above 0");

const dir = mkdtempSync(join(tmpdir(), "bloodjs-general-"));
try {
  const file = join(dir, "general.js");
  writeFileSync(file, `var MS = 150;\n${readFileSync(join(here, "general.js"), "utf8")}`);
  const run = (bin, ...args) => execFileSync(bin, [...args, file], { encoding: "utf8" }).trim().split("\n").map((line) => {
    const [program, ms, ...result] = line.split(" ");
    return { program, us: Number(ms) * 1000, result: result.join(" ") };
  });
  const rows = new Map(run(process.execPath).map(({ program, result }) => [program, { result, bloodjs: Infinity, quickjs: Infinity }]));
  const keep = (engine, runs) => {
    if (runs.length !== rows.size) throw new Error(`${engine} ran ${runs.length} of ${rows.size} programs`);
    for (const { program, us, result } of runs) {
      const row = rows.get(program);
      if (row.result !== result) throw new Error(`${engine} returns ${result} for ${program}, Node returns ${row.result}`);
      row[engine] = Math.min(row[engine], us);
    }
  };
  for (let p = 0; p < passes; p++) {
    keep("bloodjs", run(process.env.BLOODJS_BIN ?? join(here, "../bloodjs"), "--jitless", "--unlimited"));
    keep("quickjs", run(process.env.QJS_BIN ?? "qjs"));
  }
  console.log("| Program | BloodJS VM | QuickJS-NG | vs QuickJS |\n|---|---:|---:|---:|");
  const ratios = [];
  for (const [program, { bloodjs, quickjs }] of rows) {
    const ratio = quickjs / bloodjs;
    ratios.push(ratio);
    console.log(`| \`${program}\` | ${bloodjs.toFixed(0)} | ${quickjs.toFixed(0)} | ${ratio.toFixed(2)}×${ratio < 1 ? " *(slower)*" : ""} |`);
  }
  const geomean = Math.exp(ratios.reduce((sum, r) => sum + Math.log(r), 0) / ratios.length);
  console.log(`| **Geomean** | | | **${geomean.toFixed(2)}×** |\n| **Rows won** | | | ${ratios.filter((r) => r > 1).length}/${ratios.length} |`);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
