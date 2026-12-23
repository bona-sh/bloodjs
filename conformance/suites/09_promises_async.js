export default {
  id: "09_promises_async",
  title: "Promises, Microtasks & async/await",
  spec: "ECMA-262 §27.2, §27.7",
  tests: [
    // Promise basics
    {
      name: "promise_resolve_and_flatten",
      async: true,
      code: "const a = await Promise.resolve(42); const b = await Promise.resolve(Promise.resolve('nested')); return [a, b];",
    },
    {
      name: "promise_reject_and_catch",
      async: true,
      code: "const r = await Promise.reject(new Error('fail')).catch(e => 'caught:' + e.message); return r;",
    },
    {
      name: "promise_constructor_resolve_reject_and_double_settle",
      async: true,
      code: "const p1 = new Promise((res, rej) => { res('first'); res('second'); rej('err'); }); const p2 = new Promise((res, rej) => { rej('boom'); res('ignored'); }).catch(e => 'err:' + e); return [await p1, await p2];",
    },
    {
      name: "promise_constructor_sync_throw_rejects",
      async: true,
      code: "const p = new Promise(() => { throw new TypeError('sync_boom'); }); return await p.catch(e => [e.name, e.message]);",
    },

    // Chaining: .then, .catch, .finally
    {
      name: "promise_then_chaining_values_and_promises",
      async: true,
      code: "return await Promise.resolve(2).then(x => x * 3).then(x => Promise.resolve(x + 4)).then(x => x * 10);",
    },
    {
      name: "promise_then_throw_propagates_past_then_to_catch",
      async: true,
      code: "const log = []; const r = await Promise.resolve(1).then(x => { log.push('t1'); throw new RangeError('bad'); }).then(() => { log.push('skipped'); }).catch(e => { log.push('c:' + e.name); return 99; }).then(v => { log.push('t2:' + v); return v; }); return [r, log];",
    },
    {
      name: "promise_then_two_arguments",
      async: true,
      code: "const a = await Promise.resolve(5).then(x => x + 1, () => -1); const b = await Promise.reject('no').then(() => 1, e => 'handled:' + e); return [a, b];",
    },
    {
      name: "promise_finally_preserves_fulfill_and_reject",
      async: true,
      code: "const log = []; const a = await Promise.resolve(42).finally(() => { log.push('f1'); return 999; }); const b = await Promise.reject('err1').finally(() => { log.push('f2'); }).catch(e => 'caught:' + e); return [a, b, log];",
    },
    {
      name: "promise_finally_throw_overrides_value",
      async: true,
      code: "return await Promise.resolve(1).finally(() => { throw new Error('fin_fail'); }).catch(e => e.message);",
    },

    // Combinators: all, race, allSettled
    {
      name: "promise_all_preserves_order_and_primitives",
      async: true,
      code: "const p1 = Promise.resolve().then(() => Promise.resolve('slow')); const p2 = Promise.resolve('fast'); const empty = await Promise.all([]); const res = await Promise.all([p1, 123, p2]); return [empty, res];",
    },
    {
      name: "promise_all_rejects_on_first_failure",
      async: true,
      code: "return await Promise.all([Promise.resolve(1), Promise.reject('bad'), Promise.resolve(3)]).catch(e => 'rej:' + e);",
    },
    {
      name: "promise_race_fulfill_and_reject",
      async: true,
      code: "const fast = Promise.resolve('win'); const slow = Promise.resolve().then(() => Promise.resolve('late')); const r1 = await Promise.race([slow, fast]); const r2 = await Promise.race([Promise.reject('fast_err'), slow]).catch(e => 'c:' + e); return [r1, r2];",
    },
    {
      name: "promise_allSettled_mixed_and_empty",
      async: true,
      code: "const empty = await Promise.allSettled([]); const res = await Promise.allSettled([Promise.resolve(10), Promise.reject('nope'), 20]); return [empty, res];",
    },

    // async / await
    {
      name: "async_function_returns_promise_and_rejects_on_throw",
      async: true,
      code: "async function ok() { return 7; } async function bad() { throw new TypeError('oops'); } const p = ok(); const v = await p; const err = await bad().catch(e => e.name + ':' + e.message); return [typeof p.then, v, err];",
    },
    {
      name: "await_non_promise_primitive",
      async: true,
      code: "const a = await 10; const b = await 'hi'; const c = await null; return [a, b, c];",
    },
    {
      name: "async_await_sequential_loop",
      async: true,
      code: "async function step(n) { return (await Promise.resolve(n)) * 2; } let sum = 0; for (let i = 1; i <= 5; i++) { sum += await step(i); } return sum;",
    },
    {
      name: "async_await_for_of_loop",
      async: true,
      code: "const out = []; for (const x of [1, 2, 3]) { out.push(await Promise.resolve(x * 10)); } return out;",
    },
    {
      name: "async_await_parallel_promise_all",
      async: true,
      code: "async function work(x) { const a = await Promise.resolve(x); return a * a; } const [r1, r2, r3] = await Promise.all([work(2), work(3), work(4)]); return [r1, r2, r3];",
    },
    {
      name: "async_try_catch_finally_around_await_rejection",
      async: true,
      code: "const log = []; try { log.push('try'); await Promise.reject(new Error('rejected')); log.push('after'); } catch (e) { log.push('catch:' + e.message); } finally { log.push('finally'); } return log;",
    },
    {
      name: "async_try_finally_return_value",
      async: true,
      code: "const log = []; async function f() { try { return await Promise.resolve('val'); } finally { log.push('fin'); } } return [await f(), log];",
    },
    {
      name: "async_arrow_functions_and_closures",
      async: true,
      code: "const makeAdder = (base) => async (x) => base + (await Promise.resolve(x)); const add10 = makeAdder(10); return [await add10(5), await add10(20)];",
    },
    {
      name: "async_class_method_and_this",
      async: true,
      code: "class Service { constructor(k) { this.k = k; } async fetch(x) { return this.k * (await Promise.resolve(x)); } } return await new Service(7).fetch(6);",
    },
    {
      name: "async_nested_rejection_propagation",
      async: true,
      code: "async function inner() { await Promise.resolve(); throw new RangeError('deep'); } async function mid() { return await inner(); } try { await mid(); return 'no'; } catch (e) { return [e.name, e.message]; }",
    },
    {
      name: "async_unhandled_rejected_await_bubbles_to_harness",
      async: true,
      expectThrow: true,
      code: "await Promise.reject(new TypeError('unhandled_in_fn'));",
    },

    // Microtask ordering
    {
      name: "microtask_order_sync_before_then",
      async: true,
      code: "const order = []; order.push('sync1'); const p = Promise.resolve().then(() => order.push('micro1')).then(() => order.push('micro2')); order.push('sync2'); await p; return order;",
    },
    {
      name: "microtask_order_interleaved_two_chains",
      async: true,
      code: "const order = []; const p1 = Promise.resolve().then(() => order.push('a1')).then(() => order.push('a2')); const p2 = Promise.resolve().then(() => order.push('b1')).then(() => order.push('b2')); await Promise.all([p1, p2]); return order;",
    },
    {
      name: "microtask_order_async_await_suspension",
      async: true,
      code: "const order = []; async function f() { order.push('f1'); await Promise.resolve(); order.push('f2'); } const p = f(); order.push('after_call'); await p; order.push('done'); return order;",
    },
    {
      name: "promise_multiple_subscribers_same_promise",
      async: true,
      code: "const p = Promise.resolve(10); const a = p.then(x => x + 1); const b = p.then(x => x + 2); return await Promise.all([a, b]);",
    },
  ],
};
