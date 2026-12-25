// BloodJS — Zero-JIT, confined, resumable JavaScript sandbox compiled from Blood to WebAssembly.
// Works across Node 20+, Bun, Deno, Cloudflare Workers, and browsers with zero dependencies.

const encoder = new TextEncoder();
const decoder = new TextDecoder();

let cachedEngine = null;
let cachedModule = null;
let initPromise = null;
const enginesByModule = new WeakMap(); // for callers that pass their own WebAssembly.Module
let workerThreadsPromise = null;

async function defaultLoadWasmBytes() {
  const wasmUrl = new URL("./bloodjs.wasm", import.meta.url);
  if (typeof process !== "undefined" && process.versions && (process.versions.node || process.versions.bun)) {
    // Not a literal, so that browser bundlers leave it alone.
    const fsModule = "node:fs/promises";
    const { readFile } = await import(/* @vite-ignore */ /* webpackIgnore: true */ fsModule);
    return await readFile(wasmUrl);
  }
  const resp = await fetch(wasmUrl);
  if (!resp.ok) {
    throw new Error(`bloodjs: failed to fetch bloodjs.wasm (${resp.status})`);
  }
  return await resp.arrayBuffer();
}

async function resolveWasmModule(wasmSource) {
  if (wasmSource instanceof WebAssembly.Module) {
    return wasmSource;
  }
  if (wasmSource) {
    return await WebAssembly.compile(wasmSource);
  }
  if (cachedModule) return cachedModule;
  const bytes = await defaultLoadWasmBytes();
  cachedModule = await WebAssembly.compile(bytes);
  return cachedModule;
}

/**
 * A Wasm instance that can be replaced. Programs keep no state in it between calls, so after a trap
 * (stack exhaustion, for example) a fresh instance serves the next caller.
 */
class Engine {
  constructor(module, instance) {
    this.module = module;
    this._attach(instance);
  }

  _attach(instance) {
    this.exports = instance.exports;
    if (typeof this.exports.__wasm_call_ctors === "function") {
      this.exports.__wasm_call_ctors();
    }
  }

  /** The exports of a working instance. */
  live() {
    if (!this.exports) this._attach(new WebAssembly.Instance(this.module, {}));
    return this.exports;
  }

  /** Run `fn(exports)`. If it fails, replace the instance and return a failed packet. */
  run(fn) {
    const exports = this.live();
    try {
      return fn(exports);
    } catch (err) {
      this.exports = null; // its memory may be half-updated
      return crashPacket(err.message);
    }
  }
}

/**
 * Initialize (or return the cached) BloodJS WebAssembly instance.
 * Pass a `WebAssembly.Module` or `BufferSource` in environments without filesystem/relative fetch
 * (e.g. Cloudflare Workers `import wasm from "bloodjs/bloodjs.wasm"`).
 */
export async function init(wasmSource) {
  return (await loadEngine(wasmSource)).live();
}

async function loadEngine(wasmSource) {
  if (!wasmSource) {
    if (cachedEngine) return cachedEngine;
    if (initPromise) return initPromise;
  }
  const load = async () => {
    const mod = await resolveWasmModule(wasmSource);
    if (wasmSource && enginesByModule.has(mod)) return enginesByModule.get(mod);
    const engine = new Engine(mod, await WebAssembly.instantiate(mod, {}));
    if (wasmSource) enginesByModule.set(mod, engine);
    if (!wasmSource) cachedEngine = engine;
    return engine;
  };
  if (wasmSource) return load();
  initPromise = load().catch((err) => {
    initPromise = null; // let the next call try again
    throw err;
  });
  return initPromise;
}

// Limits cross into Wasm as u32, where 0 means "use the default". Clamp instead of wrapping around.
function toU32Limit(n) {
  n = Number(n);
  if (!(n >= 1)) return 1; // also NaN
  return n >= 0xffffffff ? 0xffffffff : n >>> 0;
}

function limitsOf(options) {
  const maxMemoryBytes = Number(options.maxMemoryBytes ?? 32 * 1024 * 1024);
  return {
    maxSteps: toU32Limit(options.maxSteps ?? 10_000_000),
    maxMemKb: toU32Limit(Math.ceil(maxMemoryBytes / 1024)),
  };
}

/** `overrides` on top of `base`. An override without a value keeps the one in `base`. */
function mergeOptions(base, overrides) {
  const merged = { ...base };
  for (const [k, v] of Object.entries(overrides ?? {})) {
    if (v !== undefined && v !== null) merged[k] = v;
  }
  return merged;
}

/** Name and message of anything a host function can throw, as strings. Never throws itself. */
function describeError(err) {
  try {
    if (!(err instanceof Error)) return { errorName: "Error", error: String(err) };
    return { errorName: err.name ? String(err.name) : "Error", error: String(err.message) };
  } catch {
    return { errorName: "Error", error: "a value that has no text form was thrown" };
  }
}

function runtimeError({ errorName, error: errorMessage }) {
  return { errorKind: "runtime", errorName, errorMessage, error: `${errorName}: ${errorMessage}` };
}

/** Call `fn` after `ms`, which may be longer than setTimeout allows. Returns a function that cancels it. */
function startTimer(ms, fn, unref = false) {
  const longest = 0x7fffffff;
  let timer;
  const arm = (left) => {
    timer = setTimeout(() => (left > longest ? arm(left - longest) : fn()), Math.min(left, longest));
    if (unref && typeof timer.unref === "function") timer.unref();
  };
  arm(ms);
  return () => clearTimeout(timer);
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

// What a script logged, and the errors of the promises that it rejected and nobody handled.
const noOutput = () => ({ logs: [], logEntries: [], unhandledRejections: [] });

function joinOutput(a, b) {
  return Object.fromEntries(Object.keys(a).map((k) => [k, a[k].length > 0 ? a[k].concat(b[k]) : b[k]]));
}

/** `output` as part of a result, which has `unhandledRejections` only if there are any. */
function outputFields({ logs, logEntries, unhandledRejections }) {
  return { logs, logEntries, ...(unhandledRejections.length > 0 ? { unhandledRejections } : {}) };
}

function normalizeLogEntries(parsed) {
  if (!Array.isArray(parsed)) return { logs: [], logEntries: [] };
  const logs = [];
  const logEntries = [];
  for (const item of parsed) {
    if (item && typeof item === "object" && typeof item.text === "string") {
      const level = typeof item.level === "string" ? item.level : "log";
      logEntries.push({ level, text: item.text });
      logs.push(item.text);
    } else {
      const text = String(item);
      logEntries.push({ level: "log", text });
      logs.push(text);
    }
  }
  return { logs, logEntries };
}

function decodePendingCallsList(rawList) {
  if (!Array.isArray(rawList)) return [];
  return rawList.map((c) => {
    const rawArgs = Array.isArray(c.args) ? c.args : [];
    const argTypes = Array.isArray(c.argTypes) ? c.argTypes : null;
    const args = argTypes
      ? rawArgs.map((a, idx) => (argTypes[idx] === "undefined" ? undefined : a))
      : rawArgs;
    return {
      opId: c.opId,
      fnId: c.fnId,
      fnName: c.fnName,
      promiseId: c.promiseId,
      sync: Boolean(c.sync),
      args,
    };
  });
}

// The calls a script made and did not wait for before it finished. `handled` says that it does something
// with the outcome of the call, such as `.catch()`.
function decodeLastCalls(rawList) {
  return decodePendingCallsList(rawList).map((call, i) => ({ call, handled: rawList[i].handled === true }));
}

function decodeOkPayload(raw) {
  if (raw === "" || raw === "undefined") {
    return { value: undefined, exited: false, lastCalls: [] };
  }
  const parsed = JSON.parse(raw);
  if (parsed && typeof parsed === "object" && !Array.isArray(parsed) && typeof parsed.valueType === "string") {
    const lastCalls = decodeLastCalls(parsed.calls);
    const exited = Boolean(parsed.exited);
    if (parsed.valueType === "undefined" || parsed.hasValue === false) {
      return { value: undefined, exited, lastCalls };
    }
    return { value: parsed.value, exited, lastCalls };
  }
  return { value: parsed, exited: false, lastCalls: [] };
}

function classifyPlainError(raw) {
  const msg = String(raw ?? "sandbox error");
  if (msg.startsWith("SyntaxError") || msg.startsWith("CompileError")) {
    return { errorKind: "syntax", errorName: "SyntaxError", errorMessage: msg, error: msg, lastCalls: [] };
  }
  if (msg.startsWith("MemoryLimitExceeded")) {
    return { errorKind: "memory", errorName: "MemoryLimitError", errorMessage: msg, error: msg, lastCalls: [] };
  }
  if (msg.startsWith("TimeoutExceeded")) {
    return { errorKind: "timeout", errorName: "TimeoutError", errorMessage: msg, error: msg, lastCalls: [] };
  }
  if (msg.startsWith("StepBudgetExceeded")) {
    return { errorKind: "step_limit", errorName: "StepLimitError", errorMessage: msg, error: msg, lastCalls: [] };
  }
  if (msg.startsWith("StalledError")) {
    return { errorKind: "stalled", errorName: "StalledError", errorMessage: msg, error: msg, lastCalls: [] };
  }
  return { errorKind: "runtime", errorName: "Error", errorMessage: msg, error: msg, lastCalls: [] };
}

function decodeErrorPayload(raw) {
  if (typeof raw === "string" && raw.startsWith("{")) {
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object" && typeof parsed.error === "string") {
        return {
          errorKind: parsed.errorKind ?? "runtime",
          errorName: parsed.errorName ?? "Error",
          errorMessage: parsed.errorMessage ?? parsed.error,
          error: parsed.error,
          lastCalls: decodeLastCalls(parsed.calls),
        };
      }
    } catch {}
  }
  return classifyPlainError(raw);
}

function failedPacket(errorKind, errorName, errorMessage, error = errorMessage) {
  return {
    status: 3,
    payload: JSON.stringify({ errorKind, errorName, errorMessage, error }),
    output: noOutput(),
    snapshot: new Uint8Array(0),
  };
}

function crashPacket(why) {
  const message = `the program crashed the engine and was stopped (${why})`;
  return failedPacket("runtime", "InternalError", message, `InternalError: ${message}`);
}

function decodePacket(bytes) {
  if (bytes.length < 13) {
    return failedPacket("runtime", "RuntimeError", "bloodjs: malformed response packet");
  }
  let pos = 0;
  const status = bytes[pos++];
  const payloadLen = readU32LE(bytes, pos);
  pos += 4;
  const payload = decoder.decode(bytes.subarray(pos, pos + payloadLen));
  pos += payloadLen;
  const outputLen = readU32LE(bytes, pos);
  pos += 4;
  const outputRaw = decoder.decode(bytes.subarray(pos, pos + outputLen));
  pos += outputLen;
  const snapLen = readU32LE(bytes, pos);
  pos += 4;
  const snapshot = snapLen > 0 ? bytes.slice(pos, pos + snapLen) : new Uint8Array(0);
  let output = noOutput();
  try {
    const parsed = JSON.parse(outputRaw);
    output = { ...normalizeLogEntries(parsed.logs), unhandledRejections: parsed.unhandled ?? [] };
  } catch {}
  return { status, payload, output, snapshot };
}

function callWithGrowingOutBuf(exp, invoke, initialCap = 131072) {
  let cap = initialCap;
  for (let attempt = 0; attempt < 5; attempt++) {
    const outPtr = exp.blood_alloc(cap, 16) >>> 0;
    if (outPtr === 0) throw new Error("bloodjs: Wasm output buffer allocation failed");
    // Nothing is freed when this throws: `Engine.run` then drops the whole instance.
    const n = invoke(outPtr, cap);
    if (n === -100) {
      const needed = readU32LE(new Uint8Array(exp.memory.buffer, outPtr, 4), 0);
      exp.blood_free(outPtr, cap);
      cap = Math.max(cap * 2, needed + 64);
      continue;
    }
    if (n < 0) {
      throw new Error(`bloodjs: Wasm export returned error code ${n}`);
    }
    const copy = new Uint8Array(exp.memory.buffer, outPtr, n).slice();
    exp.blood_free(outPtr, cap);
    return decodePacket(copy);
  }
  throw new Error("bloodjs: response exceeded maximum output buffer growth");
}

/**
 * Copy `inputs` (strings or bytes) into Wasm memory and call `invoke(exports, [ptr, len, ...], outPtr, outCap)`.
 */
function callWasm(engine, inputs, invoke) {
  const data = inputs.map((x) => (typeof x === "string" ? encoder.encode(x) : x));
  return engine.run((exp) => {
    const allocs = data.map((bytes) => allocBytes(exp, bytes));
    const args = allocs.flatMap((a) => [a.ptr, a.len]);
    const pkt = callWithGrowingOutBuf(exp, (outPtr, outCap) => invoke(exp, args, outPtr, outCap));
    for (const a of allocs) exp.blood_free(a.ptr, a.allocLen);
    return pkt;
  });
}

// The deepest array or object the engine reads as the value of a host call.
const MAX_VALUE_DEPTH = 126;

function checkDepth(json) {
  if (json.length <= 2 * MAX_VALUE_DEPTH) return;
  let depth = 0;
  let inString = false;
  for (let i = 0; i < json.length; i++) {
    const c = json.charCodeAt(i);
    if (c === 0x22) inString = !inString;
    else if (inString) {
      if (c === 0x5c) i++; // skip the escaped character
    } else if (c === 0x5b || c === 0x7b) {
      if (++depth > MAX_VALUE_DEPTH) throw new RangeError(`host value is nested more than ${MAX_VALUE_DEPTH} levels deep`);
    } else if (c === 0x5d || c === 0x7d) depth--;
  }
}

/** One host-call answer as JSON. Throws if JSON cannot hold the value. */
function encodeResolution(r) {
  if (!r.ok) {
    const answer = { promiseId: r.promiseId, ok: false, error: String(r.error ?? "host call rejected") };
    if (typeof r.errorName === "string" && r.errorName.length > 0) answer.errorName = r.errorName;
    return JSON.stringify(answer);
  }
  const value = JSON.stringify(r.value);
  if (value === undefined) {
    return JSON.stringify({ promiseId: r.promiseId, ok: true, valueType: "undefined", hasValue: false });
  }
  checkDepth(value);
  const head = JSON.stringify({ promiseId: r.promiseId, ok: true, valueType: "json", hasValue: true });
  return `${head.slice(0, -1)},"value":${value}}`;
}

/** JSON list of the encoded answers, which also brings the sandbox clock up to date for this step. */
function joinResolutions(answers) {
  return `[${[...answers, `{"wallMs":${Date.now()}}`].join(",")}]`;
}

function buildSpecPayload(options = {}) {
  const rawGlobals = options.globals ?? {};
  const globals = {};
  const undefinedGlobals = Array.isArray(options.undefinedGlobals) ? [...options.undefinedGlobals] : [];
  for (const [k, v] of Object.entries(rawGlobals)) {
    if (v === undefined) {
      undefinedGlobals.push(k);
    } else {
      globals[k] = v;
    }
  }
  const spec = {
    globals,
    namespaces: options.namespaces ?? {},
    asyncFns: options.asyncFns ?? [],
  };
  if (undefinedGlobals.length > 0) spec.undefinedGlobals = undefinedGlobals;
  if (options.syncFns && options.syncFns.length > 0) spec.syncFns = options.syncFns;
  if (options.syncNamespaces && Object.keys(options.syncNamespaces).length > 0) {
    spec.syncNamespaces = options.syncNamespaces;
  }
  if (options.determinism && typeof options.determinism === "object") {
    const det = {};
    if (typeof options.determinism.nowMs === "number" && Number.isFinite(options.determinism.nowMs)) {
      det.nowMs = options.determinism.nowMs;
    }
    if (typeof options.determinism.seed === "number" && Number.isFinite(options.determinism.seed)) {
      det.seed = options.determinism.seed;
    }
    if (Object.keys(det).length > 0) spec.determinism = det;
  }
  // The Wasm module has no clock or entropy of its own. Date stays put while a call runs.
  spec.wallMs = Date.now();
  if (spec.determinism?.seed === undefined) spec.entropy = randomSeed();
  if (options.exit === true || (typeof options.exit === "string" && options.exit.length > 0)) {
    spec.exit = options.exit;
  }
  return spec;
}

// Seeds the script's Math.random().
function randomSeed() {
  const words = globalThis.crypto.getRandomValues(new Uint32Array(2));
  return (words[0] & 0x1fffff) * 0x100000000 + words[1];
}

function makeAbortResult(signal) {
  const reason = signal?.reason;
  const described = describeError(reason);
  const errorName = reason instanceof Error && reason.name ? described.errorName : "AbortError";
  const errorMessage = (reason !== undefined && described.error) || "Execution aborted";
  return {
    ok: false,
    errorKind: "timeout",
    errorName,
    errorMessage,
    error: `${errorName}: ${errorMessage}`,
    logs: [],
    logEntries: [],
  };
}

function makeTimeoutResult(timeoutMs) {
  const errorMessage = `Execution timed out after ${timeoutMs}ms`;
  return {
    ok: false,
    errorKind: "timeout",
    errorName: "TimeoutError",
    errorMessage,
    error: `TimeoutError: ${errorMessage}`,
    logs: [],
    logEntries: [],
  };
}

// What the engine charges the script for a log line, besides its text.
const LOG_LINE_BYTES = 64;

function makeLogLimitResult(limit) {
  const errorMessage = `MemoryLimitExceeded: the script logged more than ${limit} bytes`;
  return {
    ok: false,
    errorKind: "memory",
    errorName: "MemoryLimitError",
    errorMessage,
    error: errorMessage,
    logs: [],
    logEntries: [],
  };
}

function makeStalledResult() {
  const errorMessage = "Script stalled awaiting unresolved promise with no pending host calls";
  return {
    ok: false,
    errorKind: "stalled",
    errorName: "StalledError",
    errorMessage,
    error: `StalledError: ${errorMessage}`,
    logs: [],
    logEntries: [],
  };
}

async function loadWorkerThreads() {
  if (workerThreadsPromise !== null) return workerThreadsPromise;
  if (typeof process === "undefined" || !process.versions || (!process.versions.node && !process.versions.bun)) {
    workerThreadsPromise = Promise.resolve(null);
    return workerThreadsPromise;
  }
  workerThreadsPromise = import("node:worker_threads").catch(() => null);
  return workerThreadsPromise;
}

function shouldUseWorker(options = {}) {
  if (options.worker === true) return true;
  if (options.worker === false) return false;
  return (typeof options.timeoutMs === "number" && options.timeoutMs > 0) || options.signal != null;
}

class WorkerSession {
  constructor(WorkerCtor, wasmModule, { timeoutMs, signal }) {
    this._worker = new WorkerCtor(new URL("./worker.js", import.meta.url), { type: "module" });
    this._wasmModule = wasmModule;
    this._nextId = 1;
    this._pending = new Map();
    this._terminated = false;
    this._abortError = null;
    this._stopTimer = null;
    this._signal = signal ?? null;
    this._onAbort = null;
    this._firstSent = false;

    this._worker.on("message", (msg) => {
      const entry = this._pending.get(msg.id);
      if (!entry) return;
      this._pending.delete(msg.id);
      if (msg.ok) {
        entry.resolve(decodePacket(new Uint8Array(msg.packetBytes)));
      } else {
        entry.resolve(crashPacket(msg.error));
      }
    });

    this._worker.on("error", (err) => {
      this._failAll(err);
    });

    this._worker.on("exit", (code) => {
      if (!this._terminated && code !== 0) {
        this._failAll(new Error(`bloodjs worker exited unexpectedly with code ${code}`));
      }
    });

    if (typeof timeoutMs === "number" && timeoutMs > 0) {
      this._stopTimer = startTimer(timeoutMs, () => this._abortWith(makeTimeoutResult(timeoutMs)), true);
    }

    if (this._signal) {
      if (this._signal.aborted) {
        this._abortWith(makeAbortResult(this._signal));
      } else {
        this._onAbort = () => {
          this._abortWith(makeAbortResult(this._signal));
        };
        this._signal.addEventListener("abort", this._onAbort, { once: true });
      }
    }
  }

  get abortError() {
    return this._abortError;
  }

  _abortWith(errResult) {
    if (this._terminated) return;
    this._abortError = errResult;
    this.close();
    for (const entry of this._pending.values()) {
      entry.resolve({ __aborted: errResult });
    }
    this._pending.clear();
  }

  _failAll(err) {
    for (const entry of this._pending.values()) {
      entry.reject(err);
    }
    this._pending.clear();
  }

  call(payload) {
    if (this._abortError) {
      return Promise.resolve({ __aborted: this._abortError });
    }
    if (this._terminated) {
      return Promise.reject(new Error("bloodjs worker already closed"));
    }
    const id = this._nextId++;
    const msg = { ...payload, id };
    if (!this._firstSent) {
      msg.wasmModule = this._wasmModule;
      this._firstSent = true;
    }
    return new Promise((resolve, reject) => {
      this._pending.set(id, { resolve, reject });
      this._worker.postMessage(msg);
    });
  }

  close() {
    if (this._terminated) return;
    this._terminated = true;
    this._stopTimer?.();
    if (this._signal && this._onAbort) {
      this._signal.removeEventListener("abort", this._onAbort);
      this._onAbort = null;
    }
    try {
      if (typeof this._worker.unref === "function") this._worker.unref();
      const term = this._worker.terminate();
      if (term && typeof term.catch === "function") term.catch(() => {});
    } catch {}
  }
}

/** Wait for `promise`, which never rejects. Resolves to a failed result if the time runs out first, else to null. */
function waitUntil(promise, { deadlineAt, timeoutMs, signal }) {
  if (signal?.aborted) return Promise.resolve(makeAbortResult(signal));
  const remaining = deadlineAt != null ? deadlineAt - Date.now() : null;
  if (remaining !== null && remaining <= 0) return Promise.resolve(makeTimeoutResult(timeoutMs));
  if (remaining === null && !signal) return promise.then(() => null);

  return new Promise((resolve) => {
    let stopTimer = null;
    // Only the first of the outcomes below counts: a promise ignores the later ones
    const finish = (result) => {
      stopTimer?.();
      signal?.removeEventListener("abort", onAbort);
      resolve(result);
    };
    const onAbort = () => finish(makeAbortResult(signal));
    signal?.addEventListener("abort", onAbort, { once: true });
    if (remaining !== null) stopTimer = startTimer(remaining, () => finish(makeTimeoutResult(timeoutMs)));
    promise.then(() => finish(null));
  });
}

function packetToEvalResult(pkt) {
  if (pkt.status === 1) {
    const decoded = decodeOkPayload(pkt.payload);
    const res = {
      ok: true,
      value: decoded.value,
      ...outputFields(pkt.output),
    };
    if (decoded.exited) res.exited = true;
    return res;
  }
  const err = decodeErrorPayload(pkt.payload);
  return {
    ok: false,
    error: err.error,
    errorKind: err.errorKind,
    errorName: err.errorName,
    errorMessage: err.errorMessage,
    ...outputFields(pkt.output),
  };
}

/**
 * Evaluate synchronous confined JS inside BloodJS Wasm and return `{ ok, value | error, logs, logEntries, unhandledRejections }`.
 * Supports `determinism: { nowMs, seed }`, `globals`, `exit`, `timeoutMs`, `signal`, and optional Worker-backed execution.
 */
export async function evalSync(code, options = {}) {
  if (options.signal?.aborted) {
    return makeAbortResult(options.signal);
  }
  const { maxSteps, maxMemKb } = limitsOf(options);
  const specJson = JSON.stringify(buildSpecPayload(options));

  if (shouldUseWorker(options)) {
    const wt = await loadWorkerThreads();
    if (wt && wt.Worker) {
      const mod = await resolveWasmModule(options.wasm);
      const session = new WorkerSession(wt.Worker, mod, {
        timeoutMs: options.timeoutMs,
        signal: options.signal,
      });
      try {
        const res = await session.call({
          op: "eval",
          specJson,
          code,
          maxSteps,
          maxMemKb,
        });
        if (res && res.__aborted) return res.__aborted;
        return packetToEvalResult(res);
      } finally {
        session.close();
      }
    }
  }

  const engine = await loadEngine(options.wasm);
  if (options.signal?.aborted) {
    return makeAbortResult(options.signal);
  }
  const pkt = callWasm(engine, specJson.length > 0 ? [specJson, code] : [code], (exp, args, outPtr, outCap) =>
    specJson.length > 0
      ? exp.bjs_eval_json_with_spec(...args, maxSteps, maxMemKb, outPtr, outCap)
      : exp.bjs_eval_json(...args, maxSteps, maxMemKb, outPtr, outCap)
  );
  return packetToEvalResult(pkt);
}

function startPacket(engine, spec, code, { maxSteps, maxMemKb }) {
  return callWasm(engine, [JSON.stringify(spec), code], (exp, args, outPtr, outCap) =>
    exp.bjs_sandbox_start(...args, maxSteps, maxMemKb, outPtr, outCap)
  );
}

function stepPacket(engine, snapshot, resolutionsJson) {
  return callWasm(engine, [snapshot, resolutionsJson], (exp, args, outPtr, outCap) =>
    exp.bjs_sandbox_step(...args, outPtr, outCap)
  );
}

/**
 * Low-level resumable BloodJS sandbox with verified `BJSS` binary snapshots (`toBytes` / `fromBytes`).
 */
export class Sandbox {
  constructor(engine, state) {
    this._engine = engine;
    this._status = state.status;
    this._pendingCalls = state.pendingCalls;
    this._lastCalls = state.lastCalls ?? [];
    this._syncCalls = this._lastCalls.map((c) => c.call).filter((call) => call.sync);
    this._value = state.value;
    this._exited = Boolean(state.exited);
    this._error = state.error;
    this._errorKind = state.errorKind;
    this._errorName = state.errorName;
    this._errorMessage = state.errorMessage;
    this._output = state.output;
    this._snapshot = state.snapshot;
  }

  static _fromPacket(engine, pkt, before = noOutput()) {
    const output = joinOutput(before, pkt.output);
    if (pkt.status === 0) {
      let rawCalls = [];
      try {
        rawCalls = JSON.parse(pkt.payload);
      } catch {}
      const pendingCalls = decodePendingCallsList(rawCalls);
      return new Sandbox(engine, {
        status: "pending",
        pendingCalls,
        value: undefined,
        exited: false,
        error: undefined,
        errorKind: undefined,
        errorName: undefined,
        errorMessage: undefined,
        output,
        snapshot: pkt.snapshot,
      });
    }
    if (pkt.status === 1) {
      const decoded = decodeOkPayload(pkt.payload);
      return new Sandbox(engine, {
        status: "ok",
        pendingCalls: [],
        lastCalls: decoded.lastCalls,
        value: decoded.value,
        exited: decoded.exited,
        error: undefined,
        errorKind: undefined,
        errorName: undefined,
        errorMessage: undefined,
        output,
        snapshot: new Uint8Array(0),
      });
    }
    const err = decodeErrorPayload(pkt.payload);
    return new Sandbox(engine, {
      status: pkt.status === 2 ? "rejected" : "error",
      pendingCalls: [],
      lastCalls: err.lastCalls,
      value: undefined,
      exited: false,
      error: err.error,
      errorKind: err.errorKind,
      errorName: err.errorName,
      errorMessage: err.errorMessage,
      output,
      snapshot: new Uint8Array(0),
    });
  }

  /**
   * Start an async confined JS program with optional globals, async/sync namespaces,
   * global async/sync functions, determinism, and uncatchable `exit(val)`.
   */
  static async start(code, options = {}) {
    const engine = await loadEngine(options.wasm);
    return Sandbox._fromPacket(engine, startPacket(engine, buildSpecPayload(options), code, limitsOf(options)));
  }

  /**
   * Restore a suspended sandbox from verified `BJSS` bytes (e.g. loaded from disk, KV, or another process).
   */
  static async fromBytes(bytes, options = {}) {
    const engine = await loadEngine(options.wasm);
    const snap = bytes instanceof Uint8Array ? bytes.slice() : new Uint8Array(bytes);
    return new Sandbox(engine, {
      status: "pending",
      pendingCalls: [],
      value: undefined,
      exited: false,
      error: undefined,
      errorKind: undefined,
      errorName: undefined,
      errorMessage: undefined,
      output: noOutput(),
      snapshot: snap,
    });
  }

  get status() { return this._status; }
  get done() { return this._status !== "pending"; }
  get ok() { return this._status === "ok"; }
  get exited() { return this._exited; }
  get value() { return this._value; }
  get error() { return this._error; }
  get errorKind() { return this._errorKind; }
  get errorName() { return this._errorName; }
  get errorMessage() { return this._errorMessage; }
  get logs() { return this._output.logs; }
  get logEntries() { return this._output.logEntries; }
  get unhandledRejections() { return this._output.unhandledRejections; }
  get pendingCalls() { return this._pendingCalls; }
  get syncCalls() { return this._syncCalls; }

  /**
   * Return the verified `BJSS` binary snapshot of this suspended sandbox.
   */
  toBytes() {
    return this._snapshot.slice();
  }

  /**
   * Apply host-call resolutions `[{ promiseId, ok: true, value } | { promiseId, ok: false, error, errorName }]`
   * and advance the VM until it settles or suspends on the next batch of host calls.
   */
  step(resolutions = []) {
    if (this._snapshot.length === 0) {
      throw new Error("bloodjs: cannot step a sandbox without a suspended snapshot");
    }
    const answers = (Array.isArray(resolutions) ? resolutions : []).map(encodeResolution);
    const pkt = stepPacket(this._engine, this._snapshot, joinResolutions(answers));
    return Sandbox._fromPacket(this._engine, pkt, this._output);
  }
}

function callHost(call, fns) {
  const fn = fns.get(call.fnId);
  if (!fn) throw new ReferenceError(`unknown host function '${call.fnName}'`);
  return fn(...call.args);
}

/** Make a host call right away and return its encoded answer once it finishes. Never rejects. */
async function answerCall(call, fns) {
  const { promiseId } = call;
  try {
    return encodeResolution({ promiseId, ok: true, value: await callHost(call, fns) });
  } catch (err) {
    return encodeResolution({ promiseId, ok: false, ...describeError(err) });
  }
}

/** Keep the failure of a host call nobody waits for from becoming an unhandled rejection. */
async function ignoreRejection(result) {
  try {
    await result;
  } catch {}
}

/**
 * High-level confined JS runtime that automatically dispatches concurrent `Promise.all`
 * batches of async host calls, invokes synchronous `syncFns` in exact order, enforces
 * wall-clock `timeoutMs` / `AbortSignal` (non-blocking via Worker thread in Node/Bun),
 * and returns `{ ok, value | error, errorKind, errorName, errorMessage, logs, logEntries, unhandledRejections }`.
 */
export class Runtime {
  constructor(options = {}) {
    this._options = options;
  }

  static make(options = {}) {
    return new Runtime(options);
  }

  _buildSpec(options) {
    const rawGlobals = typeof this._options.globals === "function"
      ? this._options.globals()
      : (this._options.globals ?? {});
    const rawSyncFns = typeof this._options.syncFns === "function"
      ? this._options.syncFns()
      : (this._options.syncFns ?? {});

    const dataGlobals = {};
    const undefinedGlobals = [];
    const namespaces = {};
    const syncNamespaces = {};
    const asyncFns = [];
    const syncFns = [];
    const fns = new Map();
    let exitOption = options.exit;
    let exitHook = null;
    let nextId = 1;

    for (const [k, v] of Object.entries(rawGlobals)) {
      if (v === undefined) {
        undefinedGlobals.push(k);
      } else if (typeof v === "function") {
        const id = nextId++;
        asyncFns.push([k, id]);
        fns.set(id, v);
      } else if (v && typeof v === "object" && !Array.isArray(v)) {
        const fnEntries = Object.entries(v).filter(([, fv]) => typeof fv === "function");
        if (fnEntries.length > 0 && fnEntries.length === Object.keys(v).length) {
          const pairs = [];
          for (const [prop, fn] of fnEntries) {
            const id = nextId++;
            pairs.push([prop, id]);
            fns.set(id, fn);
          }
          namespaces[k] = pairs;
        } else {
          dataGlobals[k] = v;
        }
      } else {
        dataGlobals[k] = v;
      }
    }

    for (const [k, v] of Object.entries(rawSyncFns)) {
      if (typeof v === "function") {
        if (k === "exit" && exitOption !== false) {
          exitOption = exitOption || true;
          exitHook = v;
          continue;
        }
        const id = nextId++;
        syncFns.push([k, id]);
        fns.set(id, v);
      } else if (v && typeof v === "object" && !Array.isArray(v)) {
        const pairs = [];
        for (const [prop, fn] of Object.entries(v)) {
          if (typeof fn !== "function") continue;
          const id = nextId++;
          pairs.push([prop, id]);
          fns.set(id, fn);
        }
        if (pairs.length > 0) {
          syncNamespaces[k] = pairs;
        }
      }
    }

    return {
      spec: buildSpecPayload({
        globals: dataGlobals,
        undefinedGlobals,
        namespaces,
        syncNamespaces,
        asyncFns,
        syncFns,
        determinism: options.determinism,
        exit: exitOption,
      }),
      fns,
      exitHook,
    };
  }

  /** Make the last calls of a finished script and turn its outcome into the result of `execute`. */
  _finish(sb, { fns, exitHook }) {
    let failure = null;
    for (const { call, handled } of sb._lastCalls) {
      try {
        ignoreRejection(callHost(call, fns));
      } catch (err) {
        if (call.sync && !handled) failure ??= runtimeError(describeError(err));
      }
    }
    if (!failure && sb.ok && sb.exited && exitHook) {
      try {
        ignoreRejection(exitHook(sb.value));
      } catch (err) {
        failure = runtimeError(describeError(err));
      }
    }
    if (sb.ok && !failure) {
      const out = {
        ok: true,
        value: sb.value,
        ...outputFields(sb._output),
      };
      if (sb.exited) out.exited = true;
      return out;
    }
    return {
      ok: false,
      error: sb.error,
      errorKind: sb.errorKind,
      errorName: sb.errorName,
      errorMessage: sb.errorMessage,
      ...failure,
      ...outputFields(sb._output),
    };
  }

  /**
   * Execute an async JS script against the configured host functions.
   * Host calls run concurrently, and the script goes on as soon as one of them finishes. The result does not
   * wait for calls the script itself does not wait for.
   */
  async execute(code, overrides = {}) {
    const options = mergeOptions(this._options, overrides);
    options.determinism = mergeOptions(this._options.determinism, overrides?.determinism);
    const { timeoutMs, signal } = options;

    if (signal?.aborted) {
      return makeAbortResult(signal);
    }

    const deadlineAt = typeof timeoutMs === "number" && timeoutMs > 0 ? Date.now() + timeoutMs : null;
    const wt = shouldUseWorker(options) ? await loadWorkerThreads() : null;
    const limits = limitsOf(options);

    if (wt && wt.Worker) {
      const mod = await resolveWasmModule(options.wasm);
      const session = new WorkerSession(wt.Worker, mod, { timeoutMs, signal });
      try {
        const host = this._buildSpec(options);
        return await this._drive(
          host,
          { deadlineAt, timeoutMs, signal, maxLogBytes: limits.maxMemKb * 1024 },
          session.call({ op: "start", specJson: JSON.stringify(host.spec), code, ...limits }),
          (snapshot, resolutionsJson) => session.call({ op: "step", snapshot, resolutionsJson })
        );
      } finally {
        session.close();
      }
    }

    const engine = await loadEngine(options.wasm);
    const host = this._buildSpec(options);
    return await this._drive(
      host,
      { deadlineAt, timeoutMs, signal, maxLogBytes: limits.maxMemKb * 1024 },
      startPacket(engine, host.spec, code, limits),
      (snapshot, resolutionsJson) => stepPacket(engine, snapshot, resolutionsJson)
    );
  }

  /**
   * Answer the host calls of a started script until it finishes. `packet` and the packets `step` returns may
   * be promises.
   */
  async _drive(host, { deadlineAt, timeoutMs, signal, maxLogBytes }, packet, step) {
    let output = noOutput();
    let logBytes = 0;
    let running = 0;
    let answers = []; // of the calls that finished since the last step, first to finish first
    let wake = null;
    const onAnswer = (answer) => {
      running--;
      answers.push(answer);
      wake?.();
    };

    for (;;) {
      const pkt = await packet;
      if (pkt.__aborted) return { ...pkt.__aborted, ...outputFields(output) };
      const sb = Sandbox._fromPacket(null, pkt, output);
      output = sb._output;
      if (sb.done) return this._finish(sb, host);
      // Logs stay with the host, where the memory limit of the script does not see them
      for (const text of [...pkt.output.logs, ...pkt.output.unhandledRejections.map((e) => e.error)]) logBytes += text.length + LOG_LINE_BYTES;
      if (logBytes > maxLogBytes) return { ...makeLogLimitResult(maxLogBytes), ...outputFields(output) };

      for (const call of sb.pendingCalls) {
        running++;
        answerCall(call, host.fns).then(onAnswer);
      }
      if (running === 0 && answers.length === 0) return { ...makeStalledResult(), ...outputFields(output) };

      const answered = answers.length > 0 ? Promise.resolve() : new Promise((resolve) => { wake = resolve; });
      const stopped = await waitUntil(answered, { deadlineAt, timeoutMs, signal });
      if (stopped) return { ...stopped, ...outputFields(output) };
      const ready = answers;
      answers = [];
      packet = step(sb._snapshot, joinResolutions(ready));
    }
  }
}

export function createRuntime(options = {}) {
  return Runtime.make(options);
}

export default { init, evalSync, Sandbox, Runtime, createRuntime };
