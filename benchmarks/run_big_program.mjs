// A program made of many small functions, on the BloodJS VM and QuickJS-NG: node benchmarks/run_big_program.mjs [--passes N]
// 60 modules, each with its own functions of a line or two, numbers that they capture and an object layout of its
// own, and 2,000 more layouts made at the start. No loop or function in it is worth much by itself: what counts
// is what a call, a captured variable and a property cost. The engines take turns, each keeps its fastest run,
// and both must return the result of Node.
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const MODULES = 60, LAYOUTS = 2000, FRAMES = 200;

/** Random numbers that are the same in each run. */
let seed = 1;
const random = () => ((seed = Math.imul(seed, 48271) >>> 0) % 65521) / 65521;
const int = (lo, hi) => lo + Math.floor(random() * (hi - lo + 1));
const k = () => (0.1 + random() * 2.9).toFixed(3);

const module = (_, m) => `modules.push((function () {
  var speed = ${k()}, high = ${k()}, reach = ${k()}, force = ${k()}, ease = ${k()}, gap = ${k()}, state = 0, items = [];
  function clamp(x, a, b) { return x < a ? a : x > b ? b : x }
  function lerp(a, b, t) { return a + (b - a) * t }
  function wave(t) { return clamp(t * speed - Math.floor(t * speed), 0, 1) * high }
  function dist(a, b) { var dx = a.x - b.x, dy = a.y - b.y; return dx * dx + dy * dy }
  function near(a, b) { return dist(a, b) < reach * reach * 40 }
  function push(a, b) { if (near(a, b) && a !== b) { a.vx += (a.x - b.x) * force * 0.01; a.vy += (a.y - b.y) * force * 0.01 } }
  function move(e, dt) { e.x = clamp(e.x + e.vx * dt, -50, 50); e.y = clamp(e.y + e.vy * dt, -50, 50); e.vx *= 0.98; e.vy = lerp(e.vy, wave(e.x), ease * 0.1) }
  function make(i) { return { ${Array.from({ length: int(1, 8) }, (_, i) => `p${m}_${i}: ${int(0, 99)}`).join(", ")}, x: i * gap, y: i - ${int(0, 9)}, vx: 0, vy: 0 } }
  for (var i = 0; i < ${int(3, 9)}; i++) items.push(make(i));
  function step(dt) { for (var i = 0; i < items.length; i++) { for (var j = 0; j < items.length; j++) push(items[i], items[j]); move(items[i], dt) } state += items[0].x }
  return { step: step, get: function () { return state } }
})());`;

const program = `var modules = [], made = 0;
${Array.from({ length: MODULES }, module).join("\n")}
for (var l = 0; l < ${LAYOUTS}; l++) { var o = {}; o["a" + l % 97] = l; o["b" + l] = 1; made += o["a" + l % 97] }
var now = typeof performance !== "undefined" ? function () { return performance.now() } : Date.now;
function frame(dt) { for (var i = 0; i < modules.length; i++) modules[i].step(dt) }
var best = Infinity;
for (var f = 0; f < ${FRAMES}; f++) { var t0 = now(); for (var r = 0; r < 5; r++) frame(0.016); best = Math.min(best, (now() - t0) / 5) }
var total = 0;
for (var i = 0; i < modules.length; i++) total += modules[i].get();
(typeof console !== "undefined" ? console.log : print)(best, total.toFixed(6), made);
`;

const here = dirname(fileURLToPath(import.meta.url));
const at = process.argv.indexOf("--passes");
const passes = at < 0 ? 5 : Number(process.argv[at + 1]);
if (!Number.isInteger(passes) || passes < 1) throw new Error("--passes needs a whole number above 0");

const dir = mkdtempSync(join(tmpdir(), "bloodjs-big-"));
try {
  const file = join(dir, "big.js");
  writeFileSync(file, program);
  const run = (bin, ...args) => {
    const [ms, ...result] = execFileSync(bin, [...args, file], { encoding: "utf8" }).trim().split(" ");
    return { us: Number(ms) * 1000, result: result.join(" ") };
  };
  const want = run(process.execPath).result;
  const engines = { "BloodJS VM": [process.env.BLOODJS_BIN ?? join(here, "../bloodjs"), "--jitless", "--unlimited"], "QuickJS-NG": [process.env.QJS_BIN ?? "qjs"] };
  const best = { "BloodJS VM": Infinity, "QuickJS-NG": Infinity };
  for (let p = 0; p < passes; p++) {
    for (const [name, command] of Object.entries(engines)) {
      const { us, result } = run(...command);
      if (result !== want) throw new Error(`${name} returns ${result}, Node returns ${want}`);
      best[name] = Math.min(best[name], us);
    }
  }
  console.log("| Engine | One frame |\n|---|---:|");
  for (const [name, us] of Object.entries(best)) console.log(`| ${name} | ${us.toFixed(0)} µs |`);
  console.log(`\nBloodJS VM vs QuickJS-NG: ${(best["QuickJS-NG"] / best["BloodJS VM"]).toFixed(2)}×`);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
