# bloodjs

Zero-JIT, confined, resumable JavaScript sandbox compiled from [Blood](https://github.com/julionav/bloodjs) to WebAssembly — with full `Promise`/`async`/`await`, concurrent `Promise.all` host fan-out, pure-Blood ReDoS-safe `RegExp`, strict step/memory budgets, and verified `BJSS` v1 binary snapshots (`toBytes` / `fromBytes`).

Runs anywhere WebAssembly runs (**Node 18+**, **Bun**, **Deno**, **Cloudflare Workers**, and **browsers**) with **zero dependencies** and **zero ambient access** (no filesystem, network, process, or timers unless explicitly provided by the host).

## Install

```bash
npm install bloodjs
```

## Quick Start

### 1. Confined Async Runtime (`Promise.all` host fan-out)

```ts
import { Runtime } from "bloodjs";

const runtime = Runtime.make({
  maxSteps: 10_000_000,
  maxMemoryBytes: 32 * 1024 * 1024,
  globals: {
    tools: {
      fetch: async (id: string) => ({ id, ok: true }),
    },
  },
});

const result = await runtime.execute(`
  const [a, b] = await Promise.all([
    tools.fetch("alpha"),
    tools.fetch("beta"),
  ]);
  return { a, b };
`);

console.log(result);
// { ok: true, value: { a: { id: "alpha", ok: true }, b: { id: "beta", ok: true } }, logs: [] }
```

### 2. Suspend to Bytes & Resume Across Processes (`BJSS` v1 Snapshots)

```ts
import { Sandbox } from "bloodjs";

// Process A: start program, suspend on host call, serialize to verified bytes
const sb1 = await Sandbox.start(
  `
    let total = 0;
    for (const n of [1, 2, 3]) total += await tools.fetch(n);
    return total;
  `,
  { namespaces: { tools: [["fetch", 1]] } }
);

const firstCall = sb1.pendingCalls[0];
const snapshotBytes = sb1.toBytes(); // Uint8Array (compact ~2.7 KB BJSS v1 binary with checksum)

// Process B (or another Cloudflare Worker / container): restore & resume
let sb2 = await Sandbox.fromBytes(snapshotBytes);
sb2 = sb2.step([{ promiseId: firstCall.promiseId, ok: true, value: 10 }]);
while (!sb2.done) {
  sb2 = sb2.step(
    sb2.pendingCalls.map((c) => ({
      promiseId: c.promiseId,
      ok: true,
      value: Number(c.args[0]) * 10,
    }))
  );
}
console.log(sb2.value); // 60
```

### 3. Synchronous Confined Eval

```ts
import { evalSync } from "bloodjs";

const res = await evalSync(`
  const { items, ...rest } = { items: [1, 2, 3], a: 10, b: 20 };
  items.reduce((s, x) => s + x, 0) + rest.a + rest.b;
`);
// { ok: true, value: 36, logs: [] }
```

### 4. Cloudflare Workers

```ts
import wasm from "bloodjs/bloodjs.wasm";
import { Runtime } from "bloodjs";

const rt = Runtime.make({ wasm, globals: { ... } });
```

## License

MIT
