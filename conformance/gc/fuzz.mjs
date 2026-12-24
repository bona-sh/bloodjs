// node conformance/gc/fuzz.mjs [--bin PATH] [--seed N] [--count N] [--rounds N]
//
// Random programs, run as they are and with `--gc-stress`: a value that native code uses while nothing keeps it alive
// changes what they print.
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const arg = (name, dflt) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? dflt : process.argv[i + 1]; };
const bin = arg("bin", "./bloodjs"), from = Number(arg("seed", 1)), count = Number(arg("count", 50)), rounds = arg("rounds", "300");
const source = readFileSync(new URL("calls.js", import.meta.url), "utf8");
const dir = mkdtempSync(join(tmpdir(), "bloodjs-gc-fuzz-"));
const file = join(dir, "calls.js");
const run = (extra) => {
  const r = spawnSync(bin, ["--async", "--max-steps", "30000000", ...extra, file], { encoding: "utf8", timeout: 60_000 });
  const lines = (r.stdout + r.stderr + (r.error ?? "")).split("\n");
  // How deep a recursion gets depends on how much of the stack each call took
  const deep = lines.findIndex((l) => l.includes("Maximum call stack"));
  return deep < 0 ? lines : lines.slice(0, deep);
};
let bad = 0, compared = 0;
for (let seed = from; seed < from + count; seed++) {
  writeFileSync(file, source.replace("= SEED;", `= ${seed};`).replace("< ROUNDS;", `< ${rounds};`));
  const plain = run([]), stressed = run(["--gc-stress"]);
  compared += plain.length;
  if (plain.join("\n") === stressed.join("\n")) continue;
  bad++;
  const at = plain.findIndex((l, i) => l !== stressed[i]);
  console.log(`seed ${seed}, line ${at}\n  plain    ${plain[at]}\n  stressed ${stressed[at]}`);
}
rmSync(dir, { recursive: true });
console.log(`${count} programs, ${compared} results: ${bad} programs differ`);
process.exit(bad ? 1 : 0);
