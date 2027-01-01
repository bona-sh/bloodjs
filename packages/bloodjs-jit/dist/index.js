// BloodJS ARM64 + NEON JIT — native bindings for Bun (`bun:ffi` in-process) and Node (native CLI).
// Zero native compilation on install; prebuilt platform packages installed via optionalDependencies.

import { Buffer } from "node:buffer";
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

const encoder = new TextEncoder();
const decoder = new TextDecoder();

const PLATFORM_PACKAGES = {
  "darwin-arm64": "bloodjs-jit-darwin-arm64",
  "linux-x64": "bloodjs-jit-linux-x64",
};

let cachedPaths = undefined;
let cachedFfi = undefined;

/**
 * Locate the prebuilt native binary, shared library (`libbloodjs_jit.dylib`), and C11 header
 * for the current platform, or return `null` on unsupported platforms.
 */
export async function resolveNativePaths() {
  if (cachedPaths !== undefined) return cachedPaths;
  const key = `${process.platform}-${process.arch}`;
  const pkgName = PLATFORM_PACKAGES[key];
  if (!pkgName) {
    cachedPaths = null;
    return null;
  }

  // 1. The package next to this one: node_modules or this repository. Checked first because Bun would
  //    otherwise auto-install the published version when run from a checkout.
  try {
    const siblingUrl = new URL(`../../${pkgName}/index.js`, import.meta.url);
    if (existsSync(fileURLToPath(siblingUrl))) {
      const mod = await import(siblingUrl.href);
      const info = mod.default ?? mod;
      if (info && info.binPath && existsSync(info.binPath)) {
        cachedPaths = {
          platform: key,
          binPath: info.binPath,
          dylibPath: info.dylibPath,
          headerPath: info.headerPath,
        };
        return cachedPaths;
      }
    }
  } catch {}

  // 2. Anywhere else the platform package resolves from
  try {
    const mod = await import(pkgName);
    const info = mod.default ?? mod;
    if (info && info.binPath && existsSync(info.binPath)) {
      cachedPaths = {
        platform: key,
        binPath: info.binPath,
        dylibPath: info.dylibPath,
        headerPath: info.headerPath,
      };
      return cachedPaths;
    }
  } catch {}

  cachedPaths = null;
  return null;
}

/**
 * Returns true if the native ARM64 + NEON JIT package is installed and available on this host.
 */
export async function isJitAvailable() {
  return (await resolveNativePaths()) !== null;
}

async function getBunFfi() {
  if (cachedFfi !== undefined) return cachedFfi;
  if (typeof globalThis.Bun === "undefined") {
    cachedFfi = null;
    return null;
  }
  const native = await resolveNativePaths();
  if (!native || !native.dylibPath || !existsSync(native.dylibPath)) {
    cachedFfi = null;
    return null;
  }
  try {
    const { dlopen, FFIType } = await import("bun:ffi");
    const lib = dlopen(native.dylibPath, {
      blood_thread_enter: { args: [], returns: FFIType.i32 },
      bjs_jit_eval_fn_json: {
        args: [FFIType.ptr, FFIType.u64, FFIType.ptr, FFIType.u64, FFIType.f64, FFIType.ptr, FFIType.u64],
        returns: FFIType.i32,
      },
      bjs_jit_run_kernel: {
        args: [FFIType.ptr, FFIType.u64, FFIType.u32, FFIType.u32, FFIType.f64, FFIType.ptr, FFIType.u64],
        returns: FFIType.i32,
      },
      bjs_jit_eval_json: {
        args: [FFIType.ptr, FFIType.u64, FFIType.u32, FFIType.u32, FFIType.ptr, FFIType.u64],
        returns: FFIType.i32,
      },
    });
    lib.symbols.blood_thread_enter();
    cachedFfi = lib.symbols;
    return cachedFfi;
  } catch {
    cachedFfi = null;
    return null;
  }
}

// Limits are passed as u32, where 0 means "use the default". Clamp instead of wrapping around.
function toU32Limit(n) {
  n = Number(n);
  if (n < 1) return 1;
  return n >= 0xffffffff ? 0xffffffff : n >>> 0;
}

// Arguments are converted before a backend is chosen, so that both see the same numbers.
function toCount(name, value, max) {
  const n = Number(value);
  if (!Number.isInteger(n) || n < 0 || n > max) throw new RangeError(`${name} must be an integer from 0 to ${max}`);
  return n;
}

// Node stops a program whose output is longer than `maxBuffer`, 1 MB by default.
const CLI_OPTIONS = { encoding: "utf8", stdio: ["pipe", "pipe", "pipe"], maxBuffer: 256 * 1024 * 1024 };

function execSource(bin, args, code, flags = []) {
  // Linux with 4 KiB pages limits a single argument to 128 KiB including NUL.
  if (Buffer.byteLength(code) >= 128 * 1024 || code.includes("\0")) {
    return execFileSync(bin, [...args, "--stdin", ...flags], { ...CLI_OPTIONS, input: code });
  }
  return execFileSync(bin, [...args, "-e", code, ...flags], CLI_OPTIONS);
}

function numberArg(n) {
  return Object.is(n, -0) ? "-0" : String(n);
}

const SPECIAL_VALUES = { undefined, NaN: NaN, "-0": -0, Infinity: Infinity, "-Infinity": -Infinity };

// `special` carries the results JSON cannot.
function decodeResult(text, backend, key = "value") {
  const { special, ...parsed } = JSON.parse(text);
  if (special) parsed[key] = SPECIAL_VALUES[special];
  return { ...parsed, backend };
}

/**
 * Call the JS function `fnName(arg0)` from `code`. It runs as ARM64 machine code when that gives the exact
 * JS result (integer arithmetic within 2^53), and in the BloodJS VM otherwise; `usedJit` says which.
 * Runs in-process via `bun:ffi` on Bun, or via the native CLI on Node.
 */
export async function compileAndRunFn(code, fnName, arg0) {
  let arg;
  try {
    arg = Number(arg0);
  } catch (err) {
    return { ok: false, error: String(err) };
  }
  const ffi = await getBunFfi();
  if (ffi) {
    const src = encoder.encode(code);
    const name = encoder.encode(fnName);
    let out = new Uint8Array(65536);
    let n = ffi.bjs_jit_eval_fn_json(src, BigInt(src.length), name, BigInt(name.length), arg, out, BigInt(out.length));
    if (n === -3) {
      out = new Uint8Array(16 * 1024 * 1024);
      n = ffi.bjs_jit_eval_fn_json(src, BigInt(src.length), name, BigInt(name.length), arg, out, BigInt(out.length));
    }
    if (n < 0) {
      return { ok: false, error: n === -2 ? `'${fnName}' threw or failed to compile` : `native call failed (code ${n})` };
    }
    return decodeResult(decoder.decode(out.subarray(0, n)), "bun:ffi");
  }

  const native = await resolveNativePaths();
  if (!native) {
    return { ok: false, error: `bloodjs-jit is not available on ${process.platform}-${process.arch}` };
  }
  try {
    const out = execSource(native.binPath, ["--eval-fn", fnName, numberArg(arg)], code);
    return decodeResult(out.trim(), "native-cli");
  } catch (err) {
    return { ok: false, error: String(err.stderr || err.message || err).trim() };
  }
}

/**
 * JIT-compile a numeric/ECS JS kernel module (`export const systems = [{ run(ctx) { ... } }]`)
 * to ARM64 + NEON and step it for `frames` frames. Runs in the
 * BloodJS VM instead when it does not compile or meets a value the compiled code cannot represent.
 */
export async function runKernel(code, options = {}) {
  let entities, frames, dt;
  try {
    entities = toCount("entities", options.entities ?? 1, 1_000_000);
    frames = toCount("frames", options.frames ?? 1, 0xffffffff);
    dt = Number(options.dt ?? 1 / 60);
  } catch (err) {
    return { ok: false, error: String(err) };
  }

  const ffi = await getBunFfi();
  if (ffi) {
    const src = encoder.encode(code);
    const outInfo = new Float64Array(4);
    const rc = ffi.bjs_jit_run_kernel(src, BigInt(src.length), entities, frames, dt, outInfo, 4n);
    if (rc !== 0) {
      return { ok: false, error: rc === -2 ? "kernel threw or failed to load" : `kernel execution failed (code ${rc})` };
    }
    const totalUs = Number(outInfo[3].toFixed(2));
    return {
      ok: true,
      score: outInfo[0],
      compileUs: Number(outInfo[1].toFixed(2)),
      usedJit: outInfo[2] === 1.0,
      totalUs,
      perFrameUs: Number((totalUs / Math.max(1, frames)).toFixed(2)),
      backend: "bun:ffi",
    };
  }

  const native = await resolveNativePaths();
  if (!native) {
    return { ok: false, error: `bloodjs-jit is not available on ${process.platform}-${process.arch}` };
  }
  try {
    const out = execSource(native.binPath, ["--kernel", String(entities), String(frames)], code, ["--dt", numberArg(dt)]).trim();
    return decodeResult(out, "native-cli", "score");
  } catch (err) {
    return { ok: false, error: String(err.stderr || err.message || err).trim() };
  }
}

/**
 * Evaluate general confined JS natively on the BloodJS pure-Blood VM (no Wasm overhead).
 * The value arrives as JSON, so `NaN` and `Infinity` become `null`; `undefined` stays `undefined`.
 */
export async function evalNative(code, options = {}) {
  const maxSteps = toU32Limit(options.maxSteps ?? 10_000_000);
  const maxMemKb = toU32Limit(Math.ceil((options.maxMemoryBytes ?? 67_108_864) / 1024));

  const ffi = await getBunFfi();
  if (ffi) {
    const src = encoder.encode(code);
    let outBuf = new Uint8Array(65536);
    let n = ffi.bjs_jit_eval_json(src, BigInt(src.length), maxSteps, maxMemKb, outBuf, BigInt(outBuf.length));
    if (n === -3) {
      outBuf = new Uint8Array(16 * 1024 * 1024);
      n = ffi.bjs_jit_eval_json(src, BigInt(src.length), maxSteps, maxMemKb, outBuf, BigInt(outBuf.length));
    }
    if (n < 0) {
      const message = n === -2 ? decoder.decode(outBuf.subarray(0, outBuf.indexOf(0))) : "";
      return { ok: false, error: message || `native eval failed (code ${n})` };
    }
    const text = decoder.decode(outBuf.subarray(0, n));
    return { ok: true, value: text === "" ? undefined : JSON.parse(text), backend: "bun:ffi" };
  }

  const native = await resolveNativePaths();
  if (!native) {
    return { ok: false, error: `bloodjs-jit is not available on ${process.platform}-${process.arch}` };
  }
  try {
    const out = execSource(native.binPath, [], code, ["--max-steps", String(maxSteps), "--max-mem-kb", String(maxMemKb)]).trim();
    return { ok: true, value: out === "" ? undefined : JSON.parse(out), backend: "native-cli" };
  } catch (err) {
    return { ok: false, error: String(err.stderr || err.message || err).trim() };
  }
}

/**
 * Run all 17 built-in ARM64 + NEON JIT & HMR benchmarks and return structured rows.
 */
export async function runBenchmarks() {
  const native = await resolveNativePaths();
  if (!native) {
    throw new Error(`bloodjs-jit is not available on ${process.platform}-${process.arch}`);
  }
  const out = execFileSync(native.binPath, [], { encoding: "utf8" });
  const rows = [];
  for (const line of out.split("\n")) {
    const m = line.match(/^JIT_ROW\s+(\S+)\s+([0-9.]+)\s+([0-9.]+)\s+([0-9.]+)\s+(true|false)/);
    if (m) {
      rows.push({
        name: m[1],
        p50Us: Number(m[2]),
        compileUs: Number(m[3]),
        hmrUs: Number(m[4]),
        active: m[5] === "true",
      });
    }
  }
  return rows;
}

export default {
  resolveNativePaths,
  isJitAvailable,
  compileAndRunFn,
  runKernel,
  evalNative,
  runBenchmarks,
};
