// Loaded by run_wasm_aot.mjs in standalone d8 after the workload definitions.
const expected = JSON.parse(arguments[1]);

const CHECK_FRAMES = 5;

const wasm = readbuffer(arguments[0]);
const { exports: exp } = new WebAssembly.Instance(new WebAssembly.Module(wasm), {});
exp.__wasm_call_ctors?.();

let failed = false;
console.log(`Standalone d8 ${version()}: scores after ${CHECK_FRAMES} frames`);
for (const spec of WORKLOADS) {
  const v8Score = spec.createRunner()(CHECK_FRAMES);
  const aotScore = exp.bjs_bench_aot(spec.id, CHECK_FRAMES);
  if (!Number.isFinite(v8Score) || v8Score !== aotScore || v8Score !== expected[spec.name]) {
    console.log(`${spec.name}: score differs: d8 ${v8Score}, AOT ${aotScore}, Node ${expected[spec.name]}`);
    failed = true;
  } else {
    console.log(`${spec.name}: matched ${v8Score}`);
  }
}
if (failed) throw Error("Wasm parity failed");
