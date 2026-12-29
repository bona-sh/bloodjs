import bloodjsWasm from "../../packages/bloodjs/dist/bloodjs.wasm";
import { WORKLOADS } from "./zomi_workloads";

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
  maxMemKb = 8192,
  timed = false
): { ok: boolean; result: string; errorCode?: number; elapsedUs?: number } {
  const enc = new TextEncoder().encode(code);
  const srcLen = enc.length;
  const srcPtr = exp.blood_alloc(Math.max(1, srcLen), 16) >>> 0;
  const outCap = 8192;
  const outPtr = exp.blood_alloc(outCap, 16) >>> 0;
  if (srcPtr === 0 || outPtr === 0) {
    if (srcPtr !== 0) exp.blood_free(srcPtr, Math.max(1, srcLen));
    if (outPtr !== 0) exp.blood_free(outPtr, outCap);
    return { ok: false, result: "wasm OOM", errorCode: -5, elapsedUs: timed ? 0 : undefined };
  }
  try {
    new Uint8Array(exp.memory.buffer, srcPtr, srcLen).set(enc);
    const t0 = timed ? performance.now() : 0;
    const written = exp.bjs_eval_str(srcPtr, srcLen, maxSteps, maxMemKb, outPtr, outCap);
    const elapsedUs = timed ? Number(((performance.now() - t0) * 1000).toFixed(2)) : undefined;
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
      const res = evalInWasm(exp, code, maxSteps, maxMemKb, true);
      return Response.json({ engine: "bloodjs-wasm-vm", wasmInitMs, ...res });
    }

    if (url.pathname === "/bench") {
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

        const v8 = spec.createRunner()(5);
        const aot = exp.bjs_bench_aot(spec.id, 5);
        const interp = exp.bjs_bench_interp(spec.id, 5);
        results.push({
          workload: spec.name,
          entities: spec.entities,
          scores_at_5f: { v8, aot, interp },
          parity_ok: Number.isFinite(v8) && aot === v8 && interp === v8,
        });
      }

      if (!results.length) {
        return Response.json({ ok: false, error: "no matching workloads" }, { status: 400 });
      }
      const ok = results.every(row => row.parity_ok);
      return Response.json(
        {
          ok,
          runtime: "Cloudflare Workers (workerd / V8)",
          wasm_memory_mb: Number((exp.memory.buffer.byteLength / (1024 * 1024)).toFixed(2)),
          sandbox_verification: sandboxCheck,
          benchmarks: results,
        },
        { status: ok ? 200 : 500 }
      );
    }

    return Response.json({
      service: "bloodjs-wasm-worker",
      wasm_init_ms: wasmInitMs,
      endpoints: ["/bench", "/eval?code=fib(15)"],
    });
  },
};
