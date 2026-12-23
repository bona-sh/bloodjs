<p align="center">
  <img src="https://raw.githubusercontent.com/julionav/bloodjs/main/assets/banner.png" alt="BloodJS — Confined, Resumable JavaScript (VM · AOT · JIT · Wasm)" width="100%" />
</p>

# bloodjs

**Run untrusted JavaScript. Pause it, save it, resume it anywhere.**

`bloodjs` is a confined JavaScript runtime in a single WebAssembly module. Scripts have no filesystem, network, process, or timers. They can only call the functions you provide.

- **Confined:** hard step and memory limits on every run
- **Async:** `Promise`, `async`/`await`, and concurrent host calls
- **Resumable:** save a waiting script to bytes and continue it in another process
- **Portable:** Node 18+, Bun, Deno, Cloudflare Workers, and browsers, with zero dependencies

```sh
npm install bloodjs
```

## Run a script

```ts
import { Runtime } from "bloodjs";

const runtime = Runtime.make({
  maxSteps: 10_000_000,
  maxMemoryBytes: 32 * 1024 * 1024,
  globals: {
    tools: {
      getUser: async (id: string) => ({ id, name: "Ada" }),
      getOrders: async (id: string) => [{ total: 40 }, { total: 2 }],
    },
  },
});

const result = await runtime.execute(`
  const [user, orders] = await Promise.all([
    tools.getUser("u_1"),
    tools.getOrders("u_1"),
  ]);
  return { name: user.name, total: orders.reduce((sum, o) => sum + o.total, 0) };
`);
// { ok: true, value: { name: "Ada", total: 42 }, logs: [] }
```

Script errors and exceeded limits return `{ ok: false, error, logs }`. Arguments and results cross the boundary as JSON.

## Pause and resume

```ts
import { Sandbox } from "bloodjs";

const paused = await Sandbox.start(
  `const ok = await tools.approve("deploy");
   return ok ? "shipped" : "cancelled";`,
  { namespaces: { tools: [["approve", 1]] } } // [name, your numeric id]
);

const [call] = paused.pendingCalls;
const bytes = paused.toBytes();
// Store both `bytes` and `call.promiseId`.

// Later, in another process or Worker:
const restored = await Sandbox.fromBytes(bytes);
const done = restored.step([{ promiseId: call.promiseId, ok: true, value: true }]);
done.value; // "shipped"
```

`pendingCalls` is empty after `fromBytes`, so save the call details with the snapshot. Snapshots are checksummed against corruption, not signed. Authenticate any that cross a trust boundary.

## Cloudflare Workers

```ts
import wasm from "bloodjs/bloodjs.wasm";
import { Runtime } from "bloodjs";

const runtime = Runtime.make({
  wasm,
  globals: { lookup: async (key: string) => `value for ${key}` },
});

export default {
  async fetch() {
    return Response.json(await runtime.execute(`return await lookup("a")`));
  },
};
```

## Evaluate an expression

```ts
import { evalSync } from "bloodjs";

await evalSync("[1, 2, 3].map((n) => n * 2)");
// { ok: true, value: [2, 4, 6], logs: [] }
```

The script runs synchronously, but `evalSync` returns a promise because the Wasm module loads on first use.

## Why bloodjs?

| | **BloodJS** | QuickJS | Psychoscript 0.20 | Hermes 0.13 |
|---|---:|---:|---:|---:|
| Built-in resumable snapshots | **yes** | no | yes | no |
| Snapshot round trip* | **21.7 µs / 2.7 KB** | – | 663 µs / 6.3 KB | – |
| 19 workloads, no JIT* | **1×** | 1.78× slower | 11.07× slower | 1.29× slower |
| Cold start* | **2.4 ms** | 4.1 ms | 37.7 ms | not measured |

<sub>*Native BloodJS build on macOS arm64, with Psychoscript on Bun. This package runs the same VM in WebAssembly, which is slower. [Full results](https://github.com/julionav/bloodjs/tree/main/benchmarks).</sub>

## Language support

Not supported yet: generators, `for await`, class getters/setters, private class fields, labels, `BigInt`, `Symbol`, `Proxy`, `WeakMap`, `Promise.any`, and RegExp lookaround and named groups. `eval`, `Function`, and `import()` are not available.

## Need native speed?

The [GitHub repo](https://github.com/julionav/bloodjs) also has the native CLI, an ahead-of-time SIMD compiler, and an ARM64 JIT for numeric kernels. They are not part of this npm package.

## License

MIT
