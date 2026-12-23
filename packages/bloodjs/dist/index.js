// BloodJS — Zero-JIT, confined, resumable JavaScript sandbox compiled from Blood to WebAssembly.
// Works across Node 18+, Bun, Deno, Cloudflare Workers, and browsers with zero dependencies.

const encoder = new TextEncoder();
const decoder = new TextDecoder();

let cachedExports = null;
let initPromise = null;

async function defaultLoadWasm() {
  const wasmUrl = new URL("./bloodjs.wasm", import.meta.url);
  if (typeof process !== "undefined" && process.versions && process.versions.node) {
    const { readFile } = await import("node:fs/promises");
    return await readFile(wasmUrl);
  }
  const resp = await fetch(wasmUrl);
  if (!resp.ok) {
    throw new Error(`bloodjs: failed to fetch bloodjs.wasm (${resp.status})`);
  }
  return await resp.arrayBuffer();
}

/**
 * Initialize (or return the cached) BloodJS WebAssembly instance.
 * Pass a `WebAssembly.Module` or `BufferSource` in environments without filesystem/relative fetch
 * (e.g. Cloudflare Workers `import wasm from "bloodjs/bloodjs.wasm"`).
 */
export async function init(wasmSource) {
  if (cachedExports && !wasmSource) return cachedExports;
  if (initPromise && !wasmSource) return initPromise;

  const load = async () => {
    const src = wasmSource ?? (await defaultLoadWasm());
    const inst =
      src instanceof WebAssembly.Module
        ? await WebAssembly.instantiate(src, {})
        : (await WebAssembly.instantiate(src, {})).instance;
    const exp = inst.exports;
    if (typeof exp.__wasm_call_ctors === "function") {
      exp.__wasm_call_ctors();
    }
    if (!wasmSource) {
      cachedExports = exp;
    }
    return exp;
  };

  if (wasmSource) return load();
  initPromise = load();
  return initPromise;
}

function allocBytes(exp, bytes) {
  const len = bytes.length;
  const allocLen = Math.max(1, len);
  const ptr = exp.blood_alloc(allocLen, 16) >>> 0;
  if (ptr === 0) throw new Error("bloodjs: Wasm allocation failed");
  if (len > 0) {
    new Uint8Array(exp.memory.buffer, ptr, len).set(bytes);
  }
  return { ptr, len, allocLen };
}

function readU32LE(buf, off) {
  return (buf[off] | (buf[off + 1] << 8) | (buf[off + 2] << 16) | (buf[off + 3] << 24)) >>> 0;
}

function decodePacket(bytes) {
  if (bytes.length < 13) {
    return { status: 3, payload: "bloodjs: malformed response packet", logs: [], snapshot: new Uint8Array(0) };
  }
  let pos = 0;
  const status = bytes[pos++];
  const payloadLen = readU32LE(bytes, pos);
  pos += 4;
  const payload = decoder.decode(bytes.subarray(pos, pos + payloadLen));
  pos += payloadLen;
  const logsLen = readU32LE(bytes, pos);
  pos += 4;
  const logsRaw = decoder.decode(bytes.subarray(pos, pos + logsLen));
  pos += logsLen;
  const snapLen = readU32LE(bytes, pos);
  pos += 4;
  const snapshot = snapLen > 0 ? bytes.slice(pos, pos + snapLen) : new Uint8Array(0);
  let logs = [];
  try {
    logs = JSON.parse(logsRaw);
  } catch {}
  return { status, payload, logs, snapshot };
}

function callWithGrowingOutBuf(exp, invoke, initialCap = 131072) {
  let cap = initialCap;
  for (let attempt = 0; attempt < 4; attempt++) {
    const outPtr = exp.blood_alloc(cap, 16) >>> 0;
    if (outPtr === 0) throw new Error("bloodjs: Wasm output buffer allocation failed");
    try {
      const n = invoke(outPtr, cap);
      if (n === -100) {
        const view = new Uint8Array(exp.memory.buffer, outPtr, 4);
        const needed = readU32LE(view, 0);
        cap = Math.max(cap * 2, needed + 64);
        continue;
      }
      if (n < 0) {
        throw new Error(`bloodjs: Wasm export returned error code ${n}`);
      }
      const copy = new Uint8Array(exp.memory.buffer, outPtr, n).slice();
      return decodePacket(copy);
    } finally {
      exp.blood_free(outPtr, cap);
    }
  }
  throw new Error("bloodjs: response exceeded maximum output buffer growth");
}

function parseJsonOrUndefined(raw) {
  if (raw === "" || raw === "undefined") return undefined;
  return JSON.parse(raw);
}

/**
 * Evaluate synchronous confined JS inside BloodJS Wasm and return `{ ok, value | error, logs }`.
 */
export async function evalSync(code, options = {}) {
  const exp = await init(options.wasm);
  const srcBytes = encoder.encode(code);
  const src = allocBytes(exp, srcBytes);
  const maxSteps = options.maxSteps ?? 10_000_000;
  const maxMemKb = options.maxMemoryBytes ? Math.ceil(options.maxMemoryBytes / 1024) : 32768;
  try {
    const pkt = callWithGrowingOutBuf(exp, (outPtr, outCap) =>
      exp.bjs_eval_json(src.ptr, src.len, maxSteps >>> 0, maxMemKb >>> 0, outPtr, outCap)
    );
    if (pkt.status === 1) {
      return { ok: true, value: parseJsonOrUndefined(pkt.payload), logs: pkt.logs };
    }
    return { ok: false, error: pkt.payload, logs: pkt.logs };
  } finally {
    exp.blood_free(src.ptr, src.allocLen);
  }
}

/**
 * Low-level resumable BloodJS sandbox with verified `BJSS` v1 binary snapshots (`toBytes` / `fromBytes`).
 */
export class Sandbox {
  constructor(exp, state) {
    this._exp = exp;
    this._status = state.status;
    this._pendingCalls = state.pendingCalls;
    this._value = state.value;
    this._error = state.error;
    this._logs = state.logs;
    this._snapshot = state.snapshot;
  }

  static _fromPacket(exp, pkt, prevLogs = []) {
    const logs = prevLogs.length > 0 ? prevLogs.concat(pkt.logs) : pkt.logs;
    if (pkt.status === 0) {
      return new Sandbox(exp, {
        status: "pending",
        pendingCalls: JSON.parse(pkt.payload),
        value: undefined,
        error: undefined,
        logs,
        snapshot: pkt.snapshot,
      });
    }
    if (pkt.status === 1) {
      return new Sandbox(exp, {
        status: "ok",
        pendingCalls: [],
        value: parseJsonOrUndefined(pkt.payload),
        error: undefined,
        logs,
        snapshot: new Uint8Array(0),
      });
    }
    return new Sandbox(exp, {
      status: pkt.status === 2 ? "rejected" : "error",
      pendingCalls: [],
      value: undefined,
      error: pkt.payload,
      logs,
      snapshot: new Uint8Array(0),
    });
  }

  /**
   * Start an async confined JS program with optional globals, async namespaces, and global async functions.
   */
  static async start(code, options = {}) {
    const exp = await init(options.wasm);
    const spec = {
      globals: options.globals ?? {},
      namespaces: options.namespaces ?? {},
      asyncFns: options.asyncFns ?? [],
    };
    const specBytes = encoder.encode(JSON.stringify(spec));
    const srcBytes = encoder.encode(code);
    const sAlloc = allocBytes(exp, specBytes);
    const cAlloc = allocBytes(exp, srcBytes);
    const maxSteps = options.maxSteps ?? 10_000_000;
    const maxMemKb = options.maxMemoryBytes ? Math.ceil(options.maxMemoryBytes / 1024) : 32768;
    try {
      const pkt = callWithGrowingOutBuf(exp, (outPtr, outCap) =>
        exp.bjs_sandbox_start(sAlloc.ptr, sAlloc.len, cAlloc.ptr, cAlloc.len, maxSteps >>> 0, maxMemKb >>> 0, outPtr, outCap)
      );
      return Sandbox._fromPacket(exp, pkt);
    } finally {
      exp.blood_free(sAlloc.ptr, sAlloc.allocLen);
      exp.blood_free(cAlloc.ptr, cAlloc.allocLen);
    }
  }

  /**
   * Restore a suspended sandbox from verified `BJSS` v1 bytes (e.g. loaded from disk, KV, or another process).
   */
  static async fromBytes(bytes, options = {}) {
    const exp = await init(options.wasm);
    const snap = bytes instanceof Uint8Array ? bytes.slice() : new Uint8Array(bytes);
    return new Sandbox(exp, {
      status: "pending",
      pendingCalls: [],
      value: undefined,
      error: undefined,
      logs: [],
      snapshot: snap,
    });
  }

  get status() { return this._status; }
  get done() { return this._status !== "pending"; }
  get ok() { return this._status === "ok"; }
  get value() { return this._value; }
  get error() { return this._error; }
  get logs() { return this._logs; }
  get pendingCalls() { return this._pendingCalls; }

  /**
   * Return the verified `BJSS` v1 binary snapshot of this suspended sandbox.
   */
  toBytes() {
    return this._snapshot.slice();
  }

  /**
   * Apply host-call resolutions `[{ promiseId, ok: true, value } | { promiseId, ok: false, error }]`
   * and advance the VM until it settles or suspends on the next batch of host calls.
   */
  step(resolutions = []) {
    if (this._snapshot.length === 0) {
      throw new Error("bloodjs: cannot step a sandbox without a suspended snapshot");
    }
    const exp = this._exp;
    const resBytes = encoder.encode(JSON.stringify(resolutions));
    const snapAlloc = allocBytes(exp, this._snapshot);
    const resAlloc = allocBytes(exp, resBytes);
    try {
      const pkt = callWithGrowingOutBuf(exp, (outPtr, outCap) =>
        exp.bjs_sandbox_step(snapAlloc.ptr, snapAlloc.len, resAlloc.ptr, resAlloc.len, outPtr, outCap)
      );
      return Sandbox._fromPacket(exp, pkt, this._logs);
    } finally {
      exp.blood_free(snapAlloc.ptr, snapAlloc.allocLen);
      exp.blood_free(resAlloc.ptr, resAlloc.allocLen);
    }
  }
}

/**
 * High-level confined JS runtime that automatically dispatches concurrent `Promise.all`
 * batches of host function calls and returns `{ ok, value | error, logs }`.
 */
export class Runtime {
  constructor(options = {}) {
    this._options = options;
  }

  static make(options = {}) {
    return new Runtime(options);
  }

  _buildSpec() {
    const rawGlobals = typeof this._options.globals === "function"
      ? this._options.globals()
      : (this._options.globals ?? {});
    const dataGlobals = {};
    const namespaces = {};
    const asyncFns = [];
    const dispatch = new Map();
    let nextId = 1;

    for (const [k, v] of Object.entries(rawGlobals)) {
      if (typeof v === "function") {
        const id = nextId++;
        asyncFns.push([k, id]);
        dispatch.set(id, v);
      } else if (v && typeof v === "object" && !Array.isArray(v)) {
        const fnEntries = Object.entries(v).filter(([, fv]) => typeof fv === "function");
        if (fnEntries.length > 0 && fnEntries.length === Object.keys(v).length) {
          const pairs = [];
          for (const [prop, fn] of fnEntries) {
            const id = nextId++;
            pairs.push([prop, id]);
            dispatch.set(id, fn);
          }
          namespaces[k] = pairs;
        } else {
          dataGlobals[k] = v;
        }
      } else {
        dataGlobals[k] = v;
      }
    }
    return { spec: { globals: dataGlobals, namespaces, asyncFns }, dispatch };
  }

  /**
   * Execute an async JS script against the configured host functions.
   * Concurrent calls inside `Promise.all(...)` are dispatched in parallel automatically.
   */
  async execute(code, overrides = {}) {
    const { spec, dispatch } = this._buildSpec();
    let sb = await Sandbox.start(code, {
      ...this._options,
      ...overrides,
      globals: spec.globals,
      namespaces: spec.namespaces,
      asyncFns: spec.asyncFns,
    });

    while (!sb.done) {
      const calls = sb.pendingCalls;
      if (calls.length === 0) break;
      const resolutions = await Promise.all(
        calls.map(async (call) => {
          const fn = dispatch.get(call.fnId);
          if (!fn) {
            return { promiseId: call.promiseId, ok: false, error: `unknown host function '${call.fnName}'` };
          }
          try {
            const val = await fn(...call.args);
            return { promiseId: call.promiseId, ok: true, value: val === undefined ? null : val };
          } catch (err) {
            return {
              promiseId: call.promiseId,
              ok: false,
              error: err instanceof Error ? err.message : String(err),
            };
          }
        })
      );
      sb = sb.step(resolutions);
    }

    if (sb.ok) {
      return { ok: true, value: sb.value, logs: sb.logs };
    }
    return { ok: false, error: sb.error ?? "sandbox did not settle", logs: sb.logs };
  }
}

export function createRuntime(options = {}) {
  return Runtime.make(options);
}

export default { init, evalSync, Sandbox, Runtime, createRuntime };
