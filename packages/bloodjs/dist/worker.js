// BloodJS Worker runner (Node 20+ / Bun `node:worker_threads`).
// Runs Wasm execution off the main event loop so wall-clock `timeoutMs` and `AbortSignal`
// can terminate infinite loops (`while (true) {}`) within milliseconds.

import { parentPort } from "node:worker_threads";

const encoder = new TextEncoder();

let exp = null;

function readU32LE(buf, off) {
  return (buf[off] | (buf[off + 1] << 8) | (buf[off + 2] << 16) | (buf[off + 3] << 24)) >>> 0;
}

function allocBytes(e, bytes) {
  const len = bytes.length;
  const allocLen = Math.max(1, len);
  const ptr = e.blood_alloc(allocLen, 16) >>> 0;
  if (ptr === 0) throw new Error("bloodjs: Wasm allocation failed");
  if (len > 0) {
    new Uint8Array(e.memory.buffer, ptr, len).set(bytes);
  }
  return { ptr, len, allocLen };
}

function callWithGrowingOutBuf(e, invoke, initialCap = 131072) {
  let cap = initialCap;
  for (let attempt = 0; attempt < 5; attempt++) {
    const outPtr = e.blood_alloc(cap, 16) >>> 0;
    if (outPtr === 0) throw new Error("bloodjs: Wasm output buffer allocation failed");
    try {
      const n = invoke(outPtr, cap);
      if (n === -100) {
        const view = new Uint8Array(e.memory.buffer, outPtr, 4);
        const needed = readU32LE(view, 0);
        cap = Math.max(cap * 2, needed + 64);
        continue;
      }
      if (n < 0) {
        throw new Error(`bloodjs: Wasm export returned error code ${n}`);
      }
      return new Uint8Array(e.memory.buffer, outPtr, n).slice();
    } finally {
      e.blood_free(outPtr, cap);
    }
  }
  throw new Error("bloodjs: response exceeded maximum output buffer growth");
}

async function ensureExports(wasmModule) {
  if (exp) return exp;
  const inst =
    wasmModule instanceof WebAssembly.Module
      ? await WebAssembly.instantiate(wasmModule, {})
      : (await WebAssembly.instantiate(wasmModule, {})).instance;
  exp = inst.exports;
  if (typeof exp.__wasm_call_ctors === "function") {
    exp.__wasm_call_ctors();
  }
  return exp;
}

if (parentPort) {
  parentPort.on("message", async (msg) => {
    const { id, op } = msg;
    try {
      const e = await ensureExports(msg.wasmModule);
      let packetBytes;
      if (op === "eval") {
        const specBytes = encoder.encode(msg.specJson ?? "");
        const srcBytes = encoder.encode(msg.code ?? "");
        const sAlloc = allocBytes(e, specBytes);
        const cAlloc = allocBytes(e, srcBytes);
        try {
          const hasSpec = specBytes.length > 0 && typeof e.bjs_eval_json_with_spec === "function";
          packetBytes = callWithGrowingOutBuf(e, (outPtr, outCap) =>
            hasSpec
              ? e.bjs_eval_json_with_spec(
                  sAlloc.ptr,
                  sAlloc.len,
                  cAlloc.ptr,
                  cAlloc.len,
                  msg.maxSteps >>> 0,
                  msg.maxMemKb >>> 0,
                  outPtr,
                  outCap
                )
              : e.bjs_eval_json(cAlloc.ptr, cAlloc.len, msg.maxSteps >>> 0, msg.maxMemKb >>> 0, outPtr, outCap)
          );
        } finally {
          e.blood_free(sAlloc.ptr, sAlloc.allocLen);
          e.blood_free(cAlloc.ptr, cAlloc.allocLen);
        }
      } else if (op === "start") {
        const specBytes = encoder.encode(msg.specJson ?? "{}");
        const srcBytes = encoder.encode(msg.code ?? "");
        const sAlloc = allocBytes(e, specBytes);
        const cAlloc = allocBytes(e, srcBytes);
        try {
          packetBytes = callWithGrowingOutBuf(e, (outPtr, outCap) =>
            e.bjs_sandbox_start(
              sAlloc.ptr,
              sAlloc.len,
              cAlloc.ptr,
              cAlloc.len,
              msg.maxSteps >>> 0,
              msg.maxMemKb >>> 0,
              outPtr,
              outCap
            )
          );
        } finally {
          e.blood_free(sAlloc.ptr, sAlloc.allocLen);
          e.blood_free(cAlloc.ptr, cAlloc.allocLen);
        }
      } else if (op === "step") {
        const snap = msg.snapshot instanceof Uint8Array ? msg.snapshot : new Uint8Array(msg.snapshot);
        const resBytes = encoder.encode(msg.resolutionsJson ?? "[]");
        const snapAlloc = allocBytes(e, snap);
        const resAlloc = allocBytes(e, resBytes);
        try {
          packetBytes = callWithGrowingOutBuf(e, (outPtr, outCap) =>
            e.bjs_sandbox_step(snapAlloc.ptr, snapAlloc.len, resAlloc.ptr, resAlloc.len, outPtr, outCap)
          );
        } finally {
          e.blood_free(snapAlloc.ptr, snapAlloc.allocLen);
          e.blood_free(resAlloc.ptr, resAlloc.allocLen);
        }
      } else {
        throw new Error(`bloodjs worker: unknown op '${op}'`);
      }
      parentPort.postMessage({ id, ok: true, packetBytes }, [packetBytes.buffer]);
    } catch (err) {
      parentPort.postMessage({
        id,
        ok: false,
        error: err instanceof Error ? err.message : String(err),
        errorName: err instanceof Error && err.name ? err.name : "Error",
      });
    }
  });
}
