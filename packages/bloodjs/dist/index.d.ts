export type JsonValue =
  | null
  | boolean
  | number
  | string
  | JsonValue[]
  | { [key: string]: JsonValue };

export type LogLevel = "log" | "info" | "warn" | "error" | "debug";

export interface LogEntry {
  level: LogLevel;
  text: string;
}

export type ErrorKind =
  | "syntax"
  | "memory"
  | "timeout"
  | "step_limit"
  | "stalled"
  | "runtime";

export interface DeterminismOptions {
  /** Fixed Unix epoch timestamp in ms for `Date.now()` and `new Date()`. */
  nowMs?: number;
  /** Deterministic seed for `Math.random()`. */
  seed?: number;
}

export interface InitOptions {
  /** Optional pre-loaded `WebAssembly.Module` or `BufferSource` (e.g. Cloudflare Workers). */
  wasm?: WebAssembly.Module | BufferSource;
}

export interface EvalOptions extends InitOptions {
  /** Maximum VM step budget (default: 10,000,000). */
  maxSteps?: number;
  /** Maximum VM heap limit in bytes (default: 32 MiB). In `execute()` it also limits the text the script logs. */
  maxMemoryBytes?: number;
  /** Deterministic clock (`nowMs`) and PRNG (`seed`). */
  determinism?: DeterminismOptions;
  /** Wall-clock execution timeout in milliseconds, 0 for none (runs in a Worker thread in Node/Bun). */
  timeoutMs?: number;
  /** Optional external cancellation signal (runs in a Worker thread in Node/Bun). */
  signal?: AbortSignal;
  /**
   * Force Worker-backed execution (`true`) or in-process execution (`false`).
   * Defaults to automatic (uses Worker in Node/Bun when `timeoutMs` or `signal` is set).
   */
  worker?: boolean;
  /** Enable uncatchable `exit(val)` global (`true` for `"exit"`, or a custom global name). */
  exit?: boolean | string;
  /** Optional globals to bind for `evalSync` (supports `undefined` and JSON values). */
  globals?: Record<string, JsonValue | undefined>;
}

export interface ScriptError {
  error: string;
  errorKind: ErrorKind;
  errorName: string;
  errorMessage: string;
}

interface ScriptOutput {
  logs: string[];
  logEntries: LogEntry[];
  /**
   * The errors of promises that the script rejected and that had no handler once its promise jobs had run, at
   * most 100 for each step of the script. Left out if there are none. They do not change `ok`.
   */
  unhandledRejections?: ScriptError[];
}

export type EvalResult<T = unknown> =
  | ({ ok: true; value: T; exited?: boolean } & ScriptOutput)
  | ({ ok: false } & ScriptError & ScriptOutput);

export interface PendingHostCall {
  opId: number;
  fnId: number;
  fnName: string;
  /** Names this call in `step()`. Never used twice within one sandbox. */
  promiseId: number;
  sync?: boolean;
  args: Array<JsonValue | undefined>;
}

export type HostCallResolution =
  | { promiseId: number; ok: true; value?: JsonValue | undefined }
  | { promiseId: number; ok: false; error: string; errorName?: string };

export interface SandboxStartOptions extends EvalOptions {
  globals?: Record<string, JsonValue | undefined>;
  undefinedGlobals?: string[];
  namespaces?: Record<string, Array<[string, number]>>;
  syncNamespaces?: Record<string, Array<[string, number]>>;
  asyncFns?: Array<[string, number]>;
  syncFns?: Array<[string, number]>;
}

export type HostFn = (...args: any[]) => unknown | Promise<unknown>;
export type SyncHostFn = (...args: any[]) => unknown;
export type RuntimeGlobals = Record<string, JsonValue | undefined | HostFn | Record<string, HostFn>>;
export type RuntimeSyncFns = Record<string, SyncHostFn | Record<string, SyncHostFn>>;

export interface RuntimeOptions extends Omit<EvalOptions, "globals"> {
  globals?: RuntimeGlobals | (() => RuntimeGlobals);
  syncFns?: RuntimeSyncFns | (() => RuntimeSyncFns);
}

export function init(wasmSource?: WebAssembly.Module | BufferSource): Promise<WebAssembly.Exports>;

export function evalSync<T = unknown>(code: string, options?: EvalOptions): Promise<EvalResult<T>>;

export class Sandbox {
  private constructor();
  readonly status: "pending" | "ok" | "rejected" | "error";
  readonly done: boolean;
  readonly ok: boolean;
  readonly exited: boolean;
  readonly value: unknown;
  readonly error: string | undefined;
  readonly errorKind: ErrorKind | undefined;
  readonly errorName: string | undefined;
  readonly errorMessage: string | undefined;
  readonly logs: string[];
  readonly logEntries: LogEntry[];
  /** The errors of rejected promises that nobody handled so far. See `EvalResult`. */
  readonly unhandledRejections: ScriptError[];
  readonly pendingCalls: PendingHostCall[];
  /** Calls to `syncFns` made since the last pause of a sandbox that is now done. */
  readonly syncCalls: PendingHostCall[];

  static start(code: string, options?: SandboxStartOptions): Promise<Sandbox>;
  static fromBytes(bytes: Uint8Array | ArrayBuffer, options?: InitOptions): Promise<Sandbox>;

  toBytes(): Uint8Array;
  /** Answers to unknown or already answered calls are ignored. Throws if JSON cannot hold a value. */
  step(resolutions?: HostCallResolution[]): Sandbox;
}

export class Runtime {
  constructor(options?: RuntimeOptions);
  static make(options?: RuntimeOptions): Runtime;
  /**
   * Runs `code` and resolves when it returns, without waiting for host calls it did not await.
   * An override set to `undefined` or `null` keeps the option of the Runtime.
   */
  execute<T = unknown>(code: string, overrides?: Omit<EvalOptions, "globals">): Promise<EvalResult<T>>;
}

export function createRuntime(options?: RuntimeOptions): Runtime;

declare const _default: {
  init: typeof init;
  evalSync: typeof evalSync;
  Sandbox: typeof Sandbox;
  Runtime: typeof Runtime;
  createRuntime: typeof createRuntime;
};

export default _default;
