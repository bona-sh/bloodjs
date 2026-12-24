// BloodJS — Zero-JIT, confined, resumable JavaScript sandbox compiled from Blood to WebAssembly.
// Works across Node 18+, Bun, Deno, Cloudflare Workers, and browsers with zero dependencies.

const encoder = new TextEncoder();
const decoder = new TextDecoder();

let cachedExports = null;
let cachedModule = null;
let initPromise = null;
let workerThreadsPromise = null;

async function defaultLoadWasmBytes() {
  const wasmUrl = new URL("./bloodjs.wasm", import.meta.url);
  if (typeof process !== "undefined" && process.versions && (process.versions.node || process.versions.bun)) {
    const { readFile } = await import("node:fs/promises");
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
 * Initialize (or return the cached) BloodJS WebAssembly instance.
 * Pass a `WebAssembly.Module` or `BufferSource` in environments without filesystem/relative fetch
 * (e.g. Cloudflare Workers `import wasm from "bloodjs/bloodjs.wasm"`).
 */
export async function init(wasmSource) {
  if (cachedExports && !wasmSource) return cachedExports;
  if (initPromise && !wasmSource) return initPromise;

  const load = async () => {
    let inst;
    if (wasmSource instanceof WebAssembly.Module) {
      inst = await WebAssembly.instantiate(wasmSource, {});
    } else if (wasmSource) {
      inst = (await WebAssembly.instantiate(wasmSource, {})).instance;
    } else {
      const mod = await resolveWasmModule(undefined);
      inst = await WebAssembly.instantiate(mod, {});
    }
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

function decodeOkPayload(raw) {
  if (raw === "" || raw === "undefined") {
    return { value: undefined, exited: false, syncCalls: [] };
  }
  const parsed = JSON.parse(raw);
  if (parsed && typeof parsed === "object" && !Array.isArray(parsed) && typeof parsed.valueType === "string") {
    const syncCalls = decodePendingCallsList(parsed.syncCalls);
    const exited = Boolean(parsed.exited);
    if (parsed.valueType === "undefined" || parsed.hasValue === false) {
      return { value: undefined, exited, syncCalls };
    }
    return { value: parsed.value, exited, syncCalls };
  }
  return { value: parsed, exited: false, syncCalls: [] };
}

function classifyPlainError(raw) {
  const msg = String(raw ?? "sandbox error");
  if (msg.startsWith("SyntaxError") || msg.startsWith("CompileError")) {
    return { errorKind: "syntax", errorName: "SyntaxError", errorMessage: msg, error: msg, syncCalls: [] };
  }
  if (msg.startsWith("MemoryLimitExceeded")) {
    return { errorKind: "memory", errorName: "MemoryLimitError", errorMessage: msg, error: msg, syncCalls: [] };
  }
  if (msg.startsWith("TimeoutExceeded")) {
    return { errorKind: "timeout", errorName: "TimeoutError", errorMessage: msg, error: msg, syncCalls: [] };
  }
  if (msg.startsWith("StepBudgetExceeded")) {
    return { errorKind: "step_limit", errorName: "StepLimitError", errorMessage: msg, error: msg, syncCalls: [] };
  }
  if (msg.startsWith("StalledError")) {
    return { errorKind: "stalled", errorName: "StalledError", errorMessage: msg, error: msg, syncCalls: [] };
  }
  return { errorKind: "runtime", errorName: "Error", errorMessage: msg, error: msg, syncCalls: [] };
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
          syncCalls: decodePendingCallsList(parsed.syncCalls),
        };
      }
    } catch {}
  }
  return classifyPlainError(raw);
}

function decodePacket(bytes) {
  if (bytes.length < 13) {
    return {
      status: 3,
      payload: JSON.stringify({
        errorKind: "runtime",
        errorName: "RuntimeError",
        errorMessage: "bloodjs: malformed response packet",
        error: "bloodjs: malformed response packet",
      }),
      logs: [],
      logEntries: [],
      snapshot: new Uint8Array(0),
    };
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
  let logEntries = [];
  try {
    const parsedLogs = JSON.parse(logsRaw);
    ({ logs, logEntries } = normalizeLogEntries(parsedLogs));
  } catch {}
  return { status, payload, logs, logEntries, snapshot };
}

function callWithGrowingOutBuf(exp, invoke, initialCap = 131072) {
  let cap = initialCap;
  for (let attempt = 0; attempt < 5; attempt++) {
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

function encodeResolutions(resolutions) {
  if (!Array.isArray(resolutions) || resolutions.length === 0) return "[]";
  const wire = resolutions.map((r) => {
    if (r.ok) {
      if (r.value === undefined || !Object.prototype.hasOwnProperty.call(r, "value")) {
        return { promiseId: r.promiseId, ok: true, valueType: "undefined", hasValue: false };
      }
      return { promiseId: r.promiseId, ok: true, valueType: "json", hasValue: true, value: r.value };
    }
    const errObj = {
      promiseId: r.promiseId,
      ok: false,
      error: r.error ?? "host call rejected",
    };
    if (typeof r.errorName === "string" && r.errorName.length > 0) {
      errObj.errorName = r.errorName;
    }
    return errObj;
  });
  return JSON.stringify(wire);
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
  if (options.exit === true || (typeof options.exit === "string" && options.exit.length > 0)) {
    spec.exit = options.exit;
  }
  return spec;
}

function hasNonEmptySpec(options = {}) {
  if (!options) return false;
  if (options.globals && Object.keys(options.globals).length > 0) return true;
  if (options.undefinedGlobals && options.undefinedGlobals.length > 0) return true;
  if (options.determinism && (options.determinism.nowMs != null || options.determinism.seed != null)) return true;
  if (options.exit === true || (typeof options.exit === "string" && options.exit.length > 0)) return true;
  if (options.syncFns && options.syncFns.length > 0) return true;
  if (options.syncNamespaces && Object.keys(options.syncNamespaces).length > 0) return true;
  return false;
}

function makeAbortResult(signal, logs = [], logEntries = []) {
  const reason = signal?.reason;
  const errorName = reason instanceof Error && reason.name ? reason.name : "AbortError";
  const errorMessage =
    reason instanceof Error
      ? reason.message || "Execution aborted"
      : reason !== undefined
      ? String(reason)
      : "Execution aborted";
  return {
    ok: false,
    errorKind: "timeout",
    errorName,
    errorMessage,
    error: `${errorName}: ${errorMessage}`,
    logs,
    logEntries,
  };
}

function makeTimeoutResult(timeoutMs, logs = [], logEntries = []) {
  const errorMessage = `Execution timed out after ${timeoutMs}ms`;
  return {
    ok: false,
    errorKind: "timeout",
    errorName: "TimeoutError",
    errorMessage,
    error: `TimeoutError: ${errorMessage}`,
    logs,
    logEntries,
  };
}

function makeStalledResult(logs = [], logEntries = []) {
  const errorMessage = "Script stalled awaiting unresolved promise with no pending host calls";
  return {
    ok: false,
    errorKind: "stalled",
    errorName: "StalledError",
    errorMessage,
    error: `StalledError: ${errorMessage}`,
    logs,
    logEntries,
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
    this._timer = null;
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
        entry.reject(new Error(msg.error ?? "bloodjs worker error"));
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
      this._timer = setTimeout(() => {
        this._abortWith(makeTimeoutResult(timeoutMs));
      }, timeoutMs);
      if (typeof this._timer.unref === "function") this._timer.unref();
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
    if (this._timer !== null) {
      clearTimeout(this._timer);
      this._timer = null;
    }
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

function raceWithDeadline(promise, { deadlineAt, timeoutMs, signal }) {
  if (signal?.aborted) {
    return Promise.resolve({ __aborted: makeAbortResult(signal) });
  }
  const remaining = deadlineAt != null ? Math.max(0, deadlineAt - Date.now()) : null;
  if (remaining === 0 && timeoutMs != null && timeoutMs > 0) {
    return Promise.resolve({ __aborted: makeTimeoutResult(timeoutMs) });
  }
  if (remaining == null && !signal) {
    return promise.then((value) => ({ __value: value }));
  }

  return new Promise((resolve, reject) => {
    let settled = false;
    let timer = null;
    const onAbort = () => {
      if (settled) return;
      settled = true;
      if (timer !== null) clearTimeout(timer);
      resolve({ __aborted: makeAbortResult(signal) });
    };
    if (signal) {
      signal.addEventListener("abort", onAbort, { once: true });
    }
    if (remaining != null) {
      timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        if (signal) signal.removeEventListener("abort", onAbort);
        resolve({ __aborted: makeTimeoutResult(timeoutMs) });
      }, remaining);
      if (typeof timer.unref === "function") timer.unref();
    }
    promise.then(
      (value) => {
        if (settled) return;
        settled = true;
        if (timer !== null) clearTimeout(timer);
        if (signal) signal.removeEventListener("abort", onAbort);
        resolve({ __value: value });
      },
      (err) => {
        if (settled) return;
        settled = true;
        if (timer !== null) clearTimeout(timer);
        if (signal) signal.removeEventListener("abort", onAbort);
        reject(err);
      }
    );
  });
}

function packetToEvalResult(pkt) {
  if (pkt.status === 1) {
    const decoded = decodeOkPayload(pkt.payload);
    const res = {
      ok: true,
      value: decoded.value,
      logs: pkt.logs,
      logEntries: pkt.logEntries,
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
    logs: pkt.logs,
    logEntries: pkt.logEntries,
  };
}

/**
 * Evaluate synchronous confined JS inside BloodJS Wasm and return `{ ok, value | error, logs, logEntries }`.
 * Supports `determinism: { nowMs, seed }`, `globals`, `exit`, `timeoutMs`, `signal`, and optional Worker-backed execution.
 */
export async function evalSync(code, options = {}) {
  if (options.signal?.aborted) {
    return makeAbortResult(options.signal);
  }
  const maxSteps = options.maxSteps ?? 10_000_000;
  const maxMemKb = options.maxMemoryBytes ? Math.ceil(options.maxMemoryBytes / 1024) : 32768;
  const specJson = hasNonEmptySpec(options) ? JSON.stringify(buildSpecPayload(options)) : "";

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
          maxSteps: maxSteps >>> 0,
          maxMemKb: maxMemKb >>> 0,
        });
        if (res && res.__aborted) return res.__aborted;
        return packetToEvalResult(res);
      } finally {
        session.close();
      }
    }
  }

  const exp = await init(options.wasm);
  if (options.signal?.aborted) {
    return makeAbortResult(options.signal);
  }
  const srcBytes = encoder.encode(code);
  const src = allocBytes(exp, srcBytes);
  const useSpec = specJson.length > 0 && typeof exp.bjs_eval_json_with_spec === "function";
  const specAlloc = useSpec ? allocBytes(exp, encoder.encode(specJson)) : null;
  try {
    const pkt = callWithGrowingOutBuf(exp, (outPtr, outCap) =>
      useSpec
        ? exp.bjs_eval_json_with_spec(
            specAlloc.ptr,
            specAlloc.len,
            src.ptr,
            src.len,
            maxSteps >>> 0,
            maxMemKb >>> 0,
            outPtr,
            outCap
          )
        : exp.bjs_eval_json(src.ptr, src.len, maxSteps >>> 0, maxMemKb >>> 0, outPtr, outCap)
    );
    return packetToEvalResult(pkt);
  } finally {
    if (specAlloc) exp.blood_free(specAlloc.ptr, specAlloc.allocLen);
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
    this._syncCalls = state.syncCalls ?? [];
    this._value = state.value;
    this._exited = Boolean(state.exited);
    this._error = state.error;
    this._errorKind = state.errorKind;
    this._errorName = state.errorName;
    this._errorMessage = state.errorMessage;
    this._logs = state.logs;
    this._logEntries = state.logEntries;
    this._snapshot = state.snapshot;
  }

  static _fromPacket(exp, pkt, prevLogs = [], prevLogEntries = []) {
    const logs = prevLogs.length > 0 ? prevLogs.concat(pkt.logs) : pkt.logs;
    const logEntries = prevLogEntries.length > 0 ? prevLogEntries.concat(pkt.logEntries) : pkt.logEntries;
    if (pkt.status === 0) {
      let rawCalls = [];
      try {
        rawCalls = JSON.parse(pkt.payload);
      } catch {}
      const pendingCalls = decodePendingCallsList(rawCalls);
      return new Sandbox(exp, {
        status: "pending",
        pendingCalls,
        syncCalls: [],
        value: undefined,
        exited: false,
        error: undefined,
        errorKind: undefined,
        errorName: undefined,
        errorMessage: undefined,
        logs,
        logEntries,
        snapshot: pkt.snapshot,
      });
    }
    if (pkt.status === 1) {
      const decoded = decodeOkPayload(pkt.payload);
      return new Sandbox(exp, {
        status: "ok",
        pendingCalls: [],
        syncCalls: decoded.syncCalls,
        value: decoded.value,
        exited: decoded.exited,
        error: undefined,
        errorKind: undefined,
        errorName: undefined,
        errorMessage: undefined,
        logs,
        logEntries,
        snapshot: new Uint8Array(0),
      });
    }
    const err = decodeErrorPayload(pkt.payload);
    return new Sandbox(exp, {
      status: pkt.status === 2 ? "rejected" : "error",
      pendingCalls: [],
      syncCalls: err.syncCalls,
      value: undefined,
      exited: false,
      error: err.error,
      errorKind: err.errorKind,
      errorName: err.errorName,
      errorMessage: err.errorMessage,
      logs,
      logEntries,
      snapshot: new Uint8Array(0),
    });
  }

  /**
   * Start an async confined JS program with optional globals, async/sync namespaces,
   * global async/sync functions, determinism, and uncatchable `exit(val)`.
   */
  static async start(code, options = {}) {
    const exp = await init(options.wasm);
    const spec = buildSpecPayload(options);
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
      syncCalls: [],
      value: undefined,
      exited: false,
      error: undefined,
      errorKind: undefined,
      errorName: undefined,
      errorMessage: undefined,
      logs: [],
      logEntries: [],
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
  get logs() { return this._logs; }
  get logEntries() { return this._logEntries; }
  get pendingCalls() { return this._pendingCalls; }
  get syncCalls() { return this._syncCalls; }

  /**
   * Return the verified `BJSS` v1 binary snapshot of this suspended sandbox.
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
    const exp = this._exp;
    const resBytes = encoder.encode(encodeResolutions(resolutions));
    const snapAlloc = allocBytes(exp, this._snapshot);
    const resAlloc = allocBytes(exp, resBytes);
    try {
      const pkt = callWithGrowingOutBuf(exp, (outPtr, outCap) =>
        exp.bjs_sandbox_step(snapAlloc.ptr, snapAlloc.len, resAlloc.ptr, resAlloc.len, outPtr, outCap)
      );
      return Sandbox._fromPacket(exp, pkt, this._logs, this._logEntries);
    } finally {
      exp.blood_free(snapAlloc.ptr, snapAlloc.allocLen);
      exp.blood_free(resAlloc.ptr, resAlloc.allocLen);
    }
  }
}

/**
 * High-level confined JS runtime that automatically dispatches concurrent `Promise.all`
 * batches of async host calls, invokes synchronous `syncFns` in exact order, enforces
 * wall-clock `timeoutMs` / `AbortSignal` (non-blocking via Worker thread in Node/Bun),
 * and returns `{ ok, value | error, errorKind, errorName, errorMessage, logs, logEntries }`.
 */
export class Runtime {
  constructor(options = {}) {
    this._options = options;
  }

  static make(options = {}) {
    return new Runtime(options);
  }

  _buildSpec(overrides = {}) {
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
    const dispatch = new Map();
    const syncDispatch = new Map();
    let exitOption = overrides.exit !== undefined ? overrides.exit : this._options.exit;
    let exitHook = null;
    let nextId = 1;

    for (const [k, v] of Object.entries(rawGlobals)) {
      if (v === undefined) {
        undefinedGlobals.push(k);
      } else if (typeof v === "function") {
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

    for (const [k, v] of Object.entries(rawSyncFns)) {
      if (typeof v === "function") {
        if (k === "exit" && exitOption !== false) {
          exitOption = exitOption || true;
          exitHook = v;
          continue;
        }
        const id = nextId++;
        syncFns.push([k, id]);
        syncDispatch.set(id, v);
      } else if (v && typeof v === "object" && !Array.isArray(v)) {
        const pairs = [];
        for (const [prop, fn] of Object.entries(v)) {
          if (typeof fn !== "function") continue;
          const id = nextId++;
          pairs.push([prop, id]);
          syncDispatch.set(id, fn);
        }
        if (pairs.length > 0) {
          syncNamespaces[k] = pairs;
        }
      }
    }

    const determinism = {
      ...(this._options.determinism ?? {}),
      ...(overrides.determinism ?? {}),
    };

    return {
      spec: {
        globals: dataGlobals,
        undefinedGlobals,
        namespaces,
        syncNamespaces,
        asyncFns,
        syncFns,
        determinism: Object.keys(determinism).length > 0 ? determinism : undefined,
        exit: exitOption,
      },
      dispatch,
      syncDispatch,
      exitHook,
    };
  }

  _flushSyncCalls(syncCalls, syncDispatch) {
    if (!syncCalls || syncCalls.length === 0) return null;
    for (const call of syncCalls) {
      const fn = syncDispatch.get(call.fnId);
      if (!fn) {
        return {
          errorKind: "runtime",
          errorName: "ReferenceError",
          errorMessage: `unknown sync host function '${call.fnName}'`,
          error: `ReferenceError: unknown sync host function '${call.fnName}'`,
        };
      }
      try {
        fn(...call.args);
      } catch (err) {
        const errorName = err instanceof Error && err.name ? err.name : "Error";
        const errorMessage = err instanceof Error ? err.message : String(err);
        return {
          errorKind: "runtime",
          errorName,
          errorMessage,
          error: `${errorName}: ${errorMessage}`,
        };
      }
    }
    return null;
  }

  _resolveTurnCalls(calls, dispatch, syncDispatch) {
    const promises = calls.map((call) => {
      if (call.sync || syncDispatch.has(call.fnId)) {
        const fn = syncDispatch.get(call.fnId);
        if (!fn) {
          return Promise.resolve({
            promiseId: call.promiseId,
            ok: false,
            errorName: "ReferenceError",
            error: `unknown sync host function '${call.fnName}'`,
          });
        }
        try {
          const val = fn(...call.args);
          if (val && typeof val.then === "function") {
            return Promise.resolve(val).then(
              (resolved) => ({ promiseId: call.promiseId, ok: true, value: resolved }),
              (err) => ({
                promiseId: call.promiseId,
                ok: false,
                errorName: err instanceof Error && err.name ? err.name : "Error",
                error: err instanceof Error ? err.message : String(err),
              })
            );
          }
          return Promise.resolve({ promiseId: call.promiseId, ok: true, value: val });
        } catch (err) {
          return Promise.resolve({
            promiseId: call.promiseId,
            ok: false,
            errorName: err instanceof Error && err.name ? err.name : "Error",
            error: err instanceof Error ? err.message : String(err),
          });
        }
      }

      const fn = dispatch.get(call.fnId);
      if (!fn) {
        return Promise.resolve({
          promiseId: call.promiseId,
          ok: false,
          errorName: "ReferenceError",
          error: `unknown host function '${call.fnName}'`,
        });
      }
      return Promise.resolve()
        .then(() => fn(...call.args))
        .then(
          (val) => ({ promiseId: call.promiseId, ok: true, value: val }),
          (err) => ({
            promiseId: call.promiseId,
            ok: false,
            errorName: err instanceof Error && err.name ? err.name : "Error",
            error: err instanceof Error ? err.message : String(err),
          })
        );
    });
    return Promise.all(promises);
  }

  _finalizeSandboxResult(sb, syncDispatch, exitHook) {
    const syncErr = this._flushSyncCalls(sb.syncCalls, syncDispatch);
    if (syncErr) {
      return {
        ok: false,
        ...syncErr,
        logs: sb.logs,
        logEntries: sb.logEntries,
      };
    }
    if (sb.ok) {
      if (sb.exited && exitHook) {
        try {
          exitHook(sb.value);
        } catch (err) {
          const errorName = err instanceof Error && err.name ? err.name : "Error";
          const errorMessage = err instanceof Error ? err.message : String(err);
          return {
            ok: false,
            errorKind: "runtime",
            errorName,
            errorMessage,
            error: `${errorName}: ${errorMessage}`,
            logs: sb.logs,
            logEntries: sb.logEntries,
          };
        }
      }
      const out = {
        ok: true,
        value: sb.value,
        logs: sb.logs,
        logEntries: sb.logEntries,
      };
      if (sb.exited) out.exited = true;
      return out;
    }
    if (!sb.done && sb.pendingCalls.length === 0) {
      return makeStalledResult(sb.logs, sb.logEntries);
    }
    return {
      ok: false,
      error: sb.error ?? "sandbox did not settle",
      errorKind: sb.errorKind ?? "runtime",
      errorName: sb.errorName ?? "Error",
      errorMessage: sb.errorMessage ?? sb.error ?? "sandbox did not settle",
      logs: sb.logs,
      logEntries: sb.logEntries,
    };
  }

  /**
   * Execute an async JS script against the configured host functions.
   * Concurrent calls inside `Promise.all(...)` are dispatched in parallel automatically.
   */
  async execute(code, overrides = {}) {
    const merged = { ...this._options, ...overrides };
    const timeoutMs = merged.timeoutMs;
    const signal = merged.signal;

    if (signal?.aborted) {
      return makeAbortResult(signal);
    }

    const { spec, dispatch, syncDispatch, exitHook } = this._buildSpec(overrides);
    const maxSteps = merged.maxSteps ?? 10_000_000;
    const maxMemKb = merged.maxMemoryBytes ? Math.ceil(merged.maxMemoryBytes / 1024) : 32768;
    const deadlineAt = typeof timeoutMs === "number" && timeoutMs > 0 ? Date.now() + timeoutMs : null;

    if (shouldUseWorker(merged)) {
      const wt = await loadWorkerThreads();
      if (wt && wt.Worker) {
        const mod = await resolveWasmModule(merged.wasm);
        const session = new WorkerSession(wt.Worker, mod, { timeoutMs, signal });
        let allLogs = [];
        let allLogEntries = [];
        try {
          const specJson = JSON.stringify(buildSpecPayload(spec));
          const startRes = await session.call({
            op: "start",
            specJson,
            code,
            maxSteps: maxSteps >>> 0,
            maxMemKb: maxMemKb >>> 0,
          });
          if (startRes && startRes.__aborted) {
            return { ...startRes.__aborted, logs: allLogs, logEntries: allLogEntries };
          }
          let sb = Sandbox._fromPacket(null, startRes);
          allLogs = sb.logs;
          allLogEntries = sb.logEntries;

          while (!sb.done) {
            const calls = sb.pendingCalls;
            if (calls.length === 0) break;
            const hostRace = await raceWithDeadline(
              this._resolveTurnCalls(calls, dispatch, syncDispatch),
              { deadlineAt, timeoutMs, signal }
            );
            if (hostRace.__aborted) {
              return { ...hostRace.__aborted, logs: allLogs, logEntries: allLogEntries };
            }
            const stepRes = await session.call({
              op: "step",
              snapshot: sb.toBytes(),
              resolutionsJson: encodeResolutions(hostRace.__value),
            });
            if (stepRes && stepRes.__aborted) {
              return { ...stepRes.__aborted, logs: allLogs, logEntries: allLogEntries };
            }
            sb = Sandbox._fromPacket(null, stepRes, sb.logs, sb.logEntries);
            allLogs = sb.logs;
            allLogEntries = sb.logEntries;
          }

          return this._finalizeSandboxResult(sb, syncDispatch, exitHook);
        } finally {
          session.close();
        }
      }
    }

    let sb = await Sandbox.start(code, {
      ...merged,
      globals: spec.globals,
      undefinedGlobals: spec.undefinedGlobals,
      namespaces: spec.namespaces,
      syncNamespaces: spec.syncNamespaces,
      asyncFns: spec.asyncFns,
      syncFns: spec.syncFns,
      determinism: spec.determinism,
      exit: spec.exit,
    });

    while (!sb.done) {
      if (signal?.aborted) {
        return makeAbortResult(signal, sb.logs, sb.logEntries);
      }
      if (deadlineAt != null && Date.now() >= deadlineAt) {
        return makeTimeoutResult(timeoutMs, sb.logs, sb.logEntries);
      }
      const calls = sb.pendingCalls;
      if (calls.length === 0) break;
      const hostRace = await raceWithDeadline(
        this._resolveTurnCalls(calls, dispatch, syncDispatch),
        { deadlineAt, timeoutMs, signal }
      );
      if (hostRace.__aborted) {
        return { ...hostRace.__aborted, logs: sb.logs, logEntries: sb.logEntries };
      }
      sb = sb.step(hostRace.__value);
    }

    return this._finalizeSandboxResult(sb, syncDispatch, exitHook);
  }
}

export function createRuntime(options = {}) {
  return Runtime.make(options);
}

export default { init, evalSync, Sandbox, Runtime, createRuntime };
