export interface NativePaths {
  platform: string;
  binPath: string;
  dylibPath: string;
  headerPath: string;
}

export interface KernelOptions {
  /** Integer from 0 to 4294967295; 0 means 1. Default 1. */
  entities?: number;
  /** Integer from 0 to 4294967295; 0 means 1. Default 1. */
  frames?: number;
  /** Seconds per frame. Default 1/60, also used for `NaN` and `Infinity`. */
  dt?: number;
}

export interface NativeEvalOptions {
  maxSteps?: number;
  maxMemoryBytes?: number;
}

export type JitFnResult =
  | {
      ok: true;
      value: unknown;
      /** False when the VM ran the function because machine code could not give the exact JS result. */
      usedJit: boolean;
      fallbackReason?: string;
      compileUs: number;
      runUs: number;
      backend: "bun:ffi" | "native-cli";
    }
  | { ok: false; error: string };

export type JitKernelResult =
  | { ok: true; score: number; compileUs: number; perFrameUs: number; totalUs: number; usedJit: boolean; /** Only with the "native-cli" backend. */ fallbackReason?: string; backend: "bun:ffi" | "native-cli" }
  | { ok: false; error: string };

export type NativeEvalResult<T = unknown> =
  | { ok: true; value: T; backend: "bun:ffi" | "native-cli" }
  | { ok: false; error: string };

export interface JitBenchmarkRow {
  name: string;
  p50Us: number;
  compileUs: number;
  hmrUs: number;
  active: boolean;
}

export function resolveNativePaths(): Promise<NativePaths | null>;
export function isJitAvailable(): Promise<boolean>;
export function compileAndRunFn(code: string, fnName: string, arg0: number): Promise<JitFnResult>;
export function runKernel(code: string, options?: KernelOptions): Promise<JitKernelResult>;
/** The value arrives as JSON: `NaN` and `Infinity` become `null`. */
export function evalNative<T = unknown>(code: string, options?: NativeEvalOptions): Promise<NativeEvalResult<T>>;
export function runBenchmarks(): Promise<JitBenchmarkRow[]>;

declare const _default: {
  resolveNativePaths: typeof resolveNativePaths;
  isJitAvailable: typeof isJitAvailable;
  compileAndRunFn: typeof compileAndRunFn;
  runKernel: typeof runKernel;
  evalNative: typeof evalNative;
  runBenchmarks: typeof runBenchmarks;
};

export default _default;
