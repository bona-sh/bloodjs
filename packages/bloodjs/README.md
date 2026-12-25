<p align="center">
  <img src="https://raw.githubusercontent.com/julionav/bloodjs/main/assets/banner.png" alt="BloodJS — Confined, Resumable JavaScript (VM · AOT · JIT · Wasm)" width="100%" />
</p>

# bloodjs

**Run untrusted JavaScript. Pause it, save it, resume it anywhere.**

`bloodjs` is a confined JavaScript runtime in a single WebAssembly module. Scripts have no filesystem, network, process, or timers. They can only call the functions you provide.

- **Confined:** hard step and memory limits on every run
- **Async:** `Promise`, `async`/`await`, and concurrent host calls
- **Resumable:** save a waiting script to bytes (about 6 KB for a small one) and continue it in another process
- **Portable:** Node 20+, Bun, Deno, Cloudflare Workers, and browsers, with zero dependencies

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

If the script leaves rejected promises that nobody handles, the result also has their errors in `unhandledRejections` (at most 100 for each step). This does not change `ok`.

Script errors and exceeded limits return `{ ok: false, error, logs }`. Arguments and results cross the boundary as JSON, so a `Date` arrives as an ISO string and a `Map` or `Set` as `{}`. A result that can't be turned into JSON, such as a circular object, is an error. When a host function returns such a value, or one nested more than 126 levels deep, its promise rejects inside the script.

Host calls run at the same time, and the script goes on as soon as one of them finishes. `execute()` resolves when the script returns. Calls the script did not wait for are still made, but `execute()` does not wait for them, ignores how they end, and does not run script code that waits for them. The exception is an error thrown by a function in `syncFns`: if it was among the last calls and the script does not handle it, the run fails with that error.

## Limits

- **`maxSteps`** counts jumps back, calls, and exceptions, one step for about 128 simple instructions without any of these, and built-in work (string, array, JSON, BigInt, and RegExp operations) roughly by how much data it touches. It bounds the work, not the time.
- **`timeoutMs`** sets a time limit by running the script in a Worker. A script written to be slow can run for more than ten seconds within the default 10 million steps, so set this when time matters. On Bun, your call returns on time, but the Worker keeps running until it reaches `maxSteps`, so keep `maxSteps` finite.
- **`maxMemoryBytes`** limits the script's own data and its compiled code, and the text it logs in one `execute()`. It does not count the syntax tree that exists while a script is compiled, so limit the length of untrusted source. The Wasm memory behind it can grow to 3–4 times that. About 300,000 short keys with numbers fit in one object at the default 32 MB. Use a `Map` for large dictionaries that you delete from: it is much faster there.

Options passed to `execute()` replace those of the `Runtime`. One set to `undefined` or `null` keeps the `Runtime`'s value; `timeoutMs: 0` means no time limit.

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

`pendingCalls` is empty after `fromBytes`, so save the call details with the snapshot. `step()` ignores answers to calls it does not know or that were answered before, and throws if JSON cannot hold a value. Snapshots are checksummed against corruption, not signed. Authenticate any that cross a trust boundary. A snapshot may not load in a different version of `bloodjs`, so finish or discard paused scripts before you upgrade.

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

## Give it to an AI agent

Models are good at writing code, so give your agent one tool that runs it. One script can call many of your functions, filter what they return, and hand back only the answer. The rest never reaches the model's context.

```ts
// `runtime` is a Runtime with the functions the agent may use, as above
async function runCode({ code }: { code: string }) {
  const r = await runtime.execute(code);
  return JSON.stringify(r.ok ? { value: r.value, logs: r.logs } : { error: r.error, logs: r.logs });
}
```

- **Errors go back to the model**, which can fix its script: `ReferenceError: fetch is not defined`, `SyntaxError (1:11): unexpected token in expression`.
- **A script that needs a person's approval** can be saved while it waits: see [Pause and resume](#pause-and-resume).
- **Tell the model** to write plain JavaScript, not TypeScript, without `import`, `fetch`, or `setTimeout`.
- **Check the arguments of your functions** as you would for a request from outside, because a script can call them with anything.

## Evaluate an expression

```ts
import { evalSync } from "bloodjs";

await evalSync("[1, 2, 3].map((n) => n * 2)");
// { ok: true, value: [2, 4, 6], logs: [] }
```

The script runs synchronously, but `evalSync` returns a promise because the Wasm module loads on first use.

## Clock and randomness

`Date.now()` and `Math.random()` work in scripts. The clock is set each time the script starts or resumes, so it stands still while the script runs. To make runs repeatable, pass `determinism: { nowMs, seed }`.

## Performance

A fresh sandbox that makes one async host call takes about **0.20 ms on Node** and 0.17 ms on Bun, on a rented Linux x86-64 machine. The same test with QuickJS-WASI takes 0.58 ms and 0.54 ms.

This is an interpreter, so long-running computation is much slower than in V8. [Full results and scripts](https://github.com/julionav/bloodjs/tree/main/benchmarks).

## Language support

The commonly used parts of strict-mode ES5.1 and ES2015–ES2020, including classes, `async`/`await`, destructuring, `Map`, `Set`, and RegExp lookaround and named groups.

The main things not supported are `new.target`, `Proxy`, `Intl`, `WeakRef`, wrapper objects, and classes that extend a built-in such as `Array`. `eval`, `import()`, and making functions from text with `Function` are left out for safety. Using any of these gives an error. Plain calls can nest 10,000 deep, calls through built-in functions less. The [main README](https://github.com/julionav/bloodjs#language-support) has a longer list and the differences from Node.

## Need native speed?

The [GitHub repo](https://github.com/julionav/bloodjs) also has the native CLI, an ahead-of-time SIMD compiler, and a JIT for numeric kernels. They are not part of this npm package.

## License

MIT
