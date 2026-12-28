// Loaded by run_wasm_aot.mjs in standalone d8 after the workload definitions.
const expected = JSON.parse(arguments[1]);

const ROUNDS = 7;
const TARGET_MS = 25;
const CHECK_FRAMES = 5;

const wasm = readbuffer(arguments[0]);
const { exports: exp } = new WebAssembly.Instance(new WebAssembly.Module(wasm), {});
exp.__wasm_call_ctors?.();

const time = (fn) => {
  const t0 = performance.now();
  fn();
  return performance.now() - t0;
};
const median = (xs) => xs.sort((a, b) => a - b)[xs.length >> 1];

// Some frames of these games cost more than others, so both sides time the same ones: the first FRAMES of a fresh
// game, as often as it takes to fill TARGET_MS. Building the game is timed apart and left out.
const FRAMES = 120;
const perFrame = (run, build) => {
  let ms = 0;
  let frames = 0;
  while (ms < TARGET_MS) {
    const setup = build ? time(build) : 0;
    ms += run() - setup;
    frames += FRAMES;
  }
  return (ms * 1000) / frames;
};

let failed = false;
const ratios = [];
console.log(`Standalone d8 ${version()}`);
console.log("workload".padEnd(22), "V8 JIT µs".padStart(10), "Wasm AOT µs".padStart(12), "ratio".padStart(7));
for (const spec of WORKLOADS) {
  const aotRun = (frames) => exp.bjs_bench_aot(spec.id, frames);

  const v8Score = spec.createRunner()(CHECK_FRAMES);
  const aotScore = aotRun(CHECK_FRAMES);
  const agrees = v8Score === aotScore && v8Score === expected[spec.name];
  if (!agrees) failed = true;

  const aot = [];
  const v8 = [];
  for (let i = -1; i < ROUNDS; i++) {
    const a = perFrame(() => time(() => aotRun(FRAMES)), () => aotRun(0));
    const v = perFrame(() => {
      const game = spec.createRunner();
      return time(() => game(FRAMES));
    });
    if (i < 0) continue; // warm-up
    aot.push(a);
    v8.push(v);
  }
  const [a, v] = [median(aot), median(v8)];
  ratios.push(v / a);
  console.log(
    spec.name.padEnd(22),
    v.toFixed(2).padStart(10),
    a.toFixed(2).padStart(12),
    `${(v / a).toFixed(2)}×`.padStart(7),
    agrees ? "" : `  score differs: d8 ${v8Score}, AOT ${aotScore}, Node ${expected[spec.name]}`
  );
}
const geomean = Math.exp(ratios.reduce((s, r) => s + Math.log(r), 0) / ratios.length);
console.log(`geomean ${geomean.toFixed(2)}×, Wasm AOT faster on ${ratios.filter((r) => r > 1).length}/${ratios.length}`);
if (failed) throw Error("Wasm parity failed");
