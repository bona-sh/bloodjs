// BloodJS ARM64 + NEON JIT — native bindings for Bun (`bun:ffi` in-process) and Node (native CLI).
// Zero native compilation on install; prebuilt platform packages installed via optionalDependencies.

import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

const encoder = new TextEncoder();
const decoder = new TextDecoder();

const PLATFORM_PACKAGES = {
  "darwin-arm64": "bloodjs-jit-darwin-arm64",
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

  // 1. Standard npm optionalDependency resolution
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

  // 2. Monorepo sibling fallback (for local development / testing before npm install)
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
      bjs_jit_eval_i64_fn: {
        args: [FFIType.ptr, FFIType.u64, FFIType.ptr, FFIType.u64, FFIType.i64, FFIType.ptr, FFIType.u64],
        returns: FFIType.i64,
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

/**
 * JIT-compile a numeric JS function (`function <fnName>(n) { ... }`) to ARM64 machine code
 * and execute it with `arg0`. Runs in-process via `bun:ffi` on Bun, or via native CLI on Node.
 */
export async function compileAndRunFn(code, fnName, arg0) {
  const ffi = await getBunFfi();
  if (ffi) {
    const src = encoder.encode(code);
    const name = encoder.encode(fnName);
    const okBuf = new Uint8Array(1);
    const t0 = performance.now();
    const raw = ffi.bjs_jit_eval_i64_fn(src, BigInt(src.length), name, BigInt(name.length), BigInt(Math.trunc(arg0)), okBuf, 1n);
    const totalUs = Number(((performance.now() - t0) * 1000).toFixed(2));
    if (okBuf[0] !== 1) {
      return { ok: false, error: `JIT compilation failed for function '${fnName}'` };
    }
    return { ok: true, value: Number(raw), totalUs, backend: "bun:ffi" };
  }

  const native = await resolveNativePaths();
  if (!native) {
    return { ok: false, error: `bloodjs-jit is not available on ${process.platform}-${process.arch}` };
  }
  try {
    const out = execFileSync(native.binPath, ["--eval-fn", fnName, String(Math.trunc(arg0)), "-e", code], {
      encoding: "utf8",
      stdio: ["pipe", "pipe", "pipe"],
    }).trim();
    const parsed = JSON.parse(out);
    return { ...parsed, backend: "native-cli" };
  } catch (err) {
    return { ok: false, error: String(err.stderr || err.message || err).trim() };
  }
}

/**
 * JIT-compile a numeric/ECS JS kernel module (`export const systems = [{ run(ctx) { ... } }]`)
 * to ARM64 + 4-wide NEON (with transparent VM fallback) and step it for `frames` frames.
 */
export async function runKernel(code, options = {}) {
  const entities = options.entities ?? 1;
  const frames = options.frames ?? 1;
  const dt = options.dt ?? 1 / 60;

  const ffi = await getBunFfi();
  if (ffi) {
    const src = encoder.encode(code);
    const outInfo = new Float64Array(4);
    const rc = ffi.bjs_jit_run_kernel(src, BigInt(src.length), entities >>> 0, frames >>> 0, dt, outInfo, 4n);
    if (rc !== 0) {
      return { ok: false, error: `kernel execution failed (code ${rc})` };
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
    const out = execFileSync(native.binPath, ["--kernel", String(entities), String(frames), "-e", code], {
      encoding: "utf8",
      stdio: ["pipe", "pipe", "pipe"],
    }).trim();
    const parsed = JSON.parse(out);
    return { ...parsed, backend: "native-cli" };
  } catch (err) {
    return { ok: false, error: String(err.stderr || err.message || err).trim() };
  }
}

/**
 * Evaluate general confined JS natively on the BloodJS pure-Blood VM (no Wasm overhead).
 */
export async function evalNative(code, options = {}) {
  const maxSteps = options.maxSteps ?? 10_000_000;
  const maxMemKb = options.maxMemoryBytes ? Math.ceil(options.maxMemoryBytes / 1024) : 65536;

  const ffi = await getBunFfi();
  if (ffi) {
    const src = encoder.encode(code);
    const outBuf = new Uint8Array(65536);
    const n = ffi.bjs_jit_eval_json(src, BigInt(src.length), maxSteps >>> 0, maxMemKb >>> 0, outBuf, BigInt(outBuf.length));
    if (n < 0) {
      return { ok: false, error: `native eval failed (code ${n})` };
    }
    const text = decoder.decode(outBuf.subarray(0, n));
    return { ok: true, value: text === "" ? undefined : JSON.parse(text), backend: "bun:ffi" };
  }

  const native = await resolveNativePaths();
  if (!native) {
    return { ok: false, error: `bloodjs-jit is not available on ${process.platform}-${process.arch}` };
  }
  try {
    const out = execFileSync(native.binPath, ["-e", code], {
      encoding: "utf8",
      stdio: ["pipe", "pipe", "pipe"],
    }).trim();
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
