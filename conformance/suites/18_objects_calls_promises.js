export default {
  id: "18_objects_calls_promises",
  title: "Property Descriptors, Reflect, Call Depth & Promise.any",
  spec: "ECMA-262 §10.1, §20.1, §20.5, §27.2, §28.1; HTML §8.7",
  tests: [
    // Promise.any, AggregateError, EvalError, queueMicrotask
    {
      name: "promise_any_first_fulfilled_wins",
      async: true,
      code: "const later = (v, bad) => new Promise((res, rej) => { Promise.resolve().then(() => bad ? rej(v) : res(v)); }); return [await Promise.any([Promise.reject(1), later(2), 3]), await Promise.any([later(1, true), later(2)]), await Promise.any(new Set([Promise.reject(0), 'x']))];",
    },
    {
      name: "promise_any_all_rejected",
      async: true,
      code: "const p = Promise.any([Promise.reject(1), Promise.reject(new TypeError('t'))]); try { await p; return 'no'; } catch (e) { return [e.name, e.message, e instanceof AggregateError, e instanceof Error, e.errors.length, e.errors[0], e.errors[1].message, Object.keys(e), String(e)]; }",
    },
    {
      name: "promise_any_empty_and_not_iterable",
      async: true,
      code: "const out = []; try { await Promise.any([]); } catch (e) { out.push(e.name, e.errors); } try { await Promise.any(5); } catch (e) { out.push(e.name); } return out;",
    },
    {
      name: "promise_any_order_among_other_jobs",
      async: true,
      code: "const log = []; const a = Promise.any([Promise.reject(1)]).catch((e) => log.push('any' + e.errors)); const b = Promise.resolve().then(() => log.push('x')).then(() => log.push('y')).then(() => log.push('z')); await a; await b; return log.sort();",
    },
    {
      name: "aggregate_error_constructor",
      code: "const e = new AggregateError(new Set([1, 'b']), 'msg', { cause: 7 }); const f = AggregateError([]); class Many extends AggregateError {} const g = new Many([3], 'sub'); return [e.errors, e.message, e.cause, e.name, String(e), Object.keys(e), f.errors, f.message, 'message' in f, f instanceof AggregateError, g.errors, g.message, g instanceof AggregateError, AggregateError.length, AggregateError.name, Object.getPrototypeOf(AggregateError.prototype) === Error.prototype];",
    },
    { name: "aggregate_error_needs_an_iterable", expectThrow: true, code: "return new AggregateError(undefined, 'm');" },
    {
      name: "eval_error",
      code: "const e = new EvalError('m'); return [e.name, e.message, e instanceof EvalError, e instanceof Error, e instanceof TypeError, String(e), EvalError.name, EvalError.length, EvalError.prototype.name];",
    },
    {
      name: "queue_microtask_order",
      async: true,
      code: "const log = []; queueMicrotask(() => { log.push(1); queueMicrotask(() => log.push(4)); }); Promise.resolve().then(() => log.push(2)); queueMicrotask((...a) => log.push(3 + a.length)); log.push(0); await null; await null; return [log, queueMicrotask(() => {}), queueMicrotask.length];",
    },
    { name: "queue_microtask_needs_a_function", expectThrow: true, code: "queueMicrotask(5);" },
  ],
};
