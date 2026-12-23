export type JsonValue =
  | null
  | boolean
  | number
  | string
  | JsonValue[]
  | { [key: string]: JsonValue };

export interface InitOptions {
  /** Optional pre-loaded `WebAssembly.Module` or `BufferSource` (e.g. Cloudflare Workers). */
  wasm?: WebAssembly.Module | BufferSource;
}

export interface EvalOptions extends InitOptions {
  /** Maximum VM step budget (default: 10,000,000). */
  maxSteps?: number;
  /** Maximum VM heap limit in bytes (default: 32 MiB). */
  maxMemoryBytes?: number;
}

export type EvalResult<T = unknown> =
  | { ok: true; value: T; logs: string[] }
  | { ok: false; error: string; logs: string[] };

export interface PendingHostCall {
  opId: number;
  fnId: number;
  fnName: string;
  promiseId: number;
  args: JsonValue[];
}

export type HostCallResolution =
  | { promiseId: number; ok: true; value?: JsonValue }
  | { promiseId: number; ok: false; error: string };

export interface SandboxStartOptions extends EvalOptions {
  globals?: Record<string, JsonValue>;
  namespaces?: Record<string, Array<[string, number]>>;
  asyncFns?: Array<[string, number]>;
}

export type HostFn = (...args: any[]) => unknown | Promise<unknown>;
export type RuntimeGlobals = Record<string, JsonValue | HostFn | Record<string, HostFn>>;

export interface RuntimeOptions extends EvalOptions {
  globals?: RuntimeGlobals | (() => RuntimeGlobals);
}

export function init(wasmSource?: WebAssembly.Module | BufferSource): Promise<WebAssembly.Exports>;

export function evalSync<T = unknown>(code: string, options?: EvalOptions): Promise<EvalResult<T>>;

export class Sandbox {
  readonly status: "pending" | "ok" | "rejected" | "error";
  readonly done: boolean;
  readonly ok: boolean;
  readonly value: unknown;
  readonly error: string | undefined;
  readonly logs: string[];
  readonly pendingCalls: PendingHostCall[];

  static start(code: string, options?: SandboxStartOptions): Promise<Sandbox>;
  static fromBytes(bytes: Uint8Array | ArrayBuffer, options?: InitOptions): Promise<Sandbox>;

  toBytes(): Uint8Array;
  step(resolutions?: HostCallResolution[]): Sandbox;
}

export class Runtime {
  static make(options?: RuntimeOptions): Runtime;
  execute<T = unknown>(code: string, overrides?: EvalOptions): Promise<EvalResult<T>>;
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
