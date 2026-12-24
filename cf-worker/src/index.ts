import bloodjsWasm from "../../packages/bloodjs/dist/bloodjs.wasm";
import { WORKLOADS, type WorkloadSpec } from "./zomi_workloads";

interface BloodJsExports {
  memory: WebAssembly.Memory;
  __wasm_call_ctors?: () => void;
  blood_alloc: (size: number, align: number) => number;
  blood_free: (ptr: number, size: number) => void;
  bjs_eval_f64: (ptr: number, len: number, maxSteps: number, maxMemKb: number) => number;
  bjs_eval_str: (
    ptr: number,
    len: number,
    maxSteps: number,
    maxMemKb: number,
    outPtr: number,
    outLen: number
  ) => number;
  bjs_bench_aot: (workloadId: number, frames: number) => number;
  bjs_bench_interp: (workloadId: number, frames: number) => number;
}

let cachedExports: BloodJsExports | null = null;
let initMs = 0;

async function getWasm(): Promise<{ exp: BloodJsExports; initMs: number }> {
  if (cachedExports) return { exp: cachedExports, initMs };
  const t0 = performance.now();
  const inst = await WebAssembly.instantiate(bloodjsWasm, {});
  const exp = inst.exports as unknown as BloodJsExports;
  if (exp.__wasm_call_ctors) exp.__wasm_call_ctors();
  initMs = Number((performance.now() - t0).toFixed(3));
  cachedExports = exp;
  return { exp, initMs };
}

function evalInWasm(
  exp: BloodJsExports,
  code: string,
  maxSteps = 5_000_000,
  maxMemKb = 8192
): { ok: boolean; result: string; errorCode?: number; elapsedUs: number } {
  const enc = new TextEncoder().encode(code);
  const srcLen = enc.length;
  const srcPtr = exp.blood_alloc(Math.max(1, srcLen), 16) >>> 0;
  const outCap = 8192;
  const outPtr = exp.blood_alloc(outCap, 16) >>> 0;
  if (srcPtr === 0 || outPtr === 0) {
    if (srcPtr !== 0) exp.blood_free(srcPtr, Math.max(1, srcLen));
    if (outPtr !== 0) exp.blood_free(outPtr, outCap);
    return { ok: false, result: "wasm OOM", errorCode: -5, elapsedUs: 0 };
  }
  try {
    new Uint8Array(exp.memory.buffer, srcPtr, srcLen).set(enc);
    const t0 = performance.now();
    const written = exp.bjs_eval_str(srcPtr, srcLen, maxSteps, maxMemKb, outPtr, outCap);
    const elapsedUs = Number(((performance.now() - t0) * 1000).toFixed(2));
    if (written < 0) {
      const names: Record<number, string> = {
        [-1]: "SyntaxError",
        [-2]: "CompileError",
        [-3]: "RuntimeError",
        [-4]: "StepBudgetExceeded",
        [-5]: "MemoryLimitExceeded",
        [-6]: "StackOverflow",
      };
      return { ok: false, result: names[written] ?? `Error(${written})`, errorCode: written, elapsedUs };
    }
    const outBytes = new Uint8Array(exp.memory.buffer, outPtr, written).slice();
    return { ok: true, result: new TextDecoder().decode(outBytes), elapsedUs };
  } finally {
    exp.blood_free(srcPtr, Math.max(1, srcLen));
    exp.blood_free(outPtr, outCap);
  }
}

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
}

function measureDifferentialUs(
  runFn: (frames: number) => number,
  warmup: number,
  initBatch: number,
  trials: number,
  targetMs = 60
): { p50Us: number; minUs: number; maxUs: number; batchUsed: number; lastScore: number } {
  // Warm up engine / Wasm TurboFan tier-up before timing
  runFn(warmup + initBatch);
  runFn(warmup + initBatch);

  // Measure base setup + warmup frames
  const baseTimes: number[] = [];
  for (let t = 0; t < 3; t++) {
    const t0 = performance.now();
    runFn(warmup);
    baseTimes.push(performance.now() - t0);
  }
  const baseMs = median(baseTimes);

  // Auto-calibrate batch so each trial runs >= targetMs (eliminates CF Workers 1ms clock quantization)
  let batch = initBatch;
  for (let attempt = 0; attempt < 6; attempt++) {
    const t0 = performance.now();
    runFn(warmup + batch);
    const deltaMs = performance.now() - t0 - baseMs;
    if (deltaMs >= targetMs || batch >= 250_000) break;
    const scale = deltaMs < 1 ? 8 : Math.min(8, Math.max(2, Math.ceil((targetMs * 1.15) / deltaMs)));
    batch = Math.min(250_000, batch * scale);
  }

  const perFrameUs: number[] = [];
  let lastScore = 0;
  for (let t = 0; t < trials; t++) {
    const t0 = performance.now();
    lastScore = runFn(warmup + batch);
    const totalMs = performance.now() - t0;
    const deltaMs = Math.max(0.01, totalMs - baseMs);
    perFrameUs.push((deltaMs * 1000) / batch);
  }
  const sorted = [...perFrameUs].sort((a, b) => a - b);
  return {
    p50Us: Number(sorted[Math.floor(sorted.length / 2)].toFixed(2)),
    minUs: Number(sorted[0].toFixed(2)),
    maxUs: Number(sorted[sorted.length - 1].toFixed(2)),
    batchUsed: batch,
    lastScore: Number(lastScore.toFixed(4)),
  };
}

function measureV8SteadyUs(
  spec: WorkloadSpec,
  trials: number,
  targetMs = 60
): { p50Us: number; minUs: number; maxUs: number; batchUsed: number; scoreAt5: number } {
  // First verify exact score at 5 frames for parity check
  const parityRunner = spec.createRunner();
  const scoreAt5 = Number(parityRunner(5).toFixed(4));

  // Warmup V8 TurboFan JIT thoroughly before timing
  const runner = spec.createRunner();
  runner(Math.max(100, spec.v8Batch * 4));

  // Auto-calibrate batch so each trial runs >= targetMs
  let batch = spec.v8Batch;
  for (let attempt = 0; attempt < 6; attempt++) {
    const t0 = performance.now();
    runner(batch);
    const dtMs = performance.now() - t0;
    if (dtMs >= targetMs || batch >= 250_000) break;
    const scale = dtMs < 1 ? 8 : Math.min(8, Math.max(2, Math.ceil((targetMs * 1.15) / dtMs)));
    batch = Math.min(250_000, batch * scale);
  }

  const perFrameUs: number[] = [];
  for (let t = 0; t < trials; t++) {
    const t0 = performance.now();
    runner(batch);
    const dtMs = Math.max(0.01, performance.now() - t0);
    perFrameUs.push((dtMs * 1000) / batch);
  }
  const sorted = [...perFrameUs].sort((a, b) => a - b);
  return {
    p50Us: Number(sorted[Math.floor(sorted.length / 2)].toFixed(2)),
    minUs: Number(sorted[0].toFixed(2)),
    maxUs: Number(sorted[sorted.length - 1].toFixed(2)),
    batchUsed: batch,
    scoreAt5,
  };
}

export default {
  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const { exp, initMs: wasmInitMs } = await getWasm();

    if (url.pathname === "/eval") {
      let code = url.searchParams.get("code") ?? "";
      if (request.method === "POST") {
        code = await request.text();
      }
      if (!code) {
        return Response.json({ ok: false, error: "provide ?code=... or POST body" }, { status: 400 });
      }
      const maxSteps = Number(url.searchParams.get("maxSteps") ?? "5000000");
      const maxMemKb = Number(url.searchParams.get("maxMemKb") ?? "8192");
      const res = evalInWasm(exp, code, maxSteps, maxMemKb);
      return Response.json({ engine: "bloodjs-wasm-vm", wasmInitMs, ...res });
    }

    if (url.pathname === "/bench") {
      const trials = Math.min(15, Math.max(3, Number(url.searchParams.get("trials") ?? "7")));
      const filter = url.searchParams.get("only");

      // Confirm native eval() is blocked in CF Workers while BloodJS-Wasm safely runs dynamic JS!
      let nativeEvalBlocked = false;
      try {
        // eslint-disable-next-line no-eval
        (0, eval)("1 + 1");
      } catch {
        nativeEvalBlocked = true;
      }

      const sandboxCheck = {
        nativeEvalBlocked,
        bloodjsDynamicEval: evalInWasm(exp, "function fib(n){return n<=1?n:fib(n-1)+fib(n-2);} fib(15);"),
        bloodjsInfiniteLoopBlocked: evalInWasm(exp, "while(true){}", 5000, 1024),
        bloodjsMemoryBombBlocked: evalInWasm(exp, "new Float32Array(50000000);", 500000, 256),
      };

      const results = [];
      for (const spec of WORKLOADS) {
        if (filter && !spec.name.includes(filter)) continue;

        const v8 = measureV8SteadyUs(spec, trials);
        const aotScoreAt5 = Number(exp.bjs_bench_aot(spec.id, 5).toFixed(4));
        const interpScoreAt5 = Number(exp.bjs_bench_interp(spec.id, 5).toFixed(4));

        const aot = measureDifferentialUs(
          (frames) => exp.bjs_bench_aot(spec.id, frames),
          2,
          spec.aotBatch,
          trials
        );
        const interp = measureDifferentialUs(
          (frames) => exp.bjs_bench_interp(spec.id, frames),
          2,
          spec.interpBatch,
          Math.min(trials, 5)
        );

        const parityAotVsV8 = Math.abs(aotScoreAt5 - v8.scoreAt5) < 0.05;
        const parityInterpVsV8 = Math.abs(interpScoreAt5 - v8.scoreAt5) < 0.05;

        results.push({
          workload: spec.name,
          entities: spec.entities,
          v8_jit_us: v8.p50Us,
          bloodjs_wasm_aot_simd128_us: aot.p50Us,
          bloodjs_wasm_interp_us: interp.p50Us,
          aot_vs_v8_speedup: Number((v8.p50Us / Math.max(0.01, aot.p50Us)).toFixed(2)),
          aot_vs_interp_speedup: Number((interp.p50Us / Math.max(0.01, aot.p50Us)).toFixed(1)),
          scores_at_5f: { v8: v8.scoreAt5, aot: aotScoreAt5, interp: interpScoreAt5 },
          parity_ok: parityAotVsV8 && parityInterpVsV8,
        });
      }

      return Response.json(
        {
          runtime: "Cloudflare Workers (workerd / V8)",
          wasm_init_ms: wasmInitMs,
          wasm_memory_mb: Number((exp.memory.buffer.byteLength / (1024 * 1024)).toFixed(2)),
          sandbox_verification: sandboxCheck,
          benchmarks: results,
        },
        { headers: { "content-type": "application/json; charset=utf-8" } }
      );
    }

    return Response.json({
      service: "bloodjs-wasm-worker",
      wasm_init_ms: wasmInitMs,
      endpoints: ["/bench", "/eval?code=fib(15)"],
    });
  },
};
