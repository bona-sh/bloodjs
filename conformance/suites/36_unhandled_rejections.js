// Which rejected promises end a program with exit code 1: those without a handler once all promise jobs have run.
// The programs of `SEEN` leave one, and those of `HANDLED` none.
const X = (name, code) => ({ name, mode: "exit_code", code: `${code}\nundefined;` });

const SEEN = {
  one_after_many_that_are_handled: "const ps = []; for (let i = 0; i < 150; i++) ps.push(Promise.reject(i)); for (let i = 0; i < 149; i++) ps[i].catch(() => {});",
  a_rejected_promise: "console.log('before'); Promise.reject(new RangeError('x')); console.log('after'); Promise.resolve().then(() => console.log('job'));",
  a_rejection_with_undefined: "Promise.reject();",
  a_handler_for_success_only: "const p = Promise.reject(1); p.then(() => {});",
  one_of_two_children: "const p = Promise.reject(1); p.catch(() => {}); p.then(() => {});",
  a_constructor_that_rejects: "new Promise((resolve, reject) => { reject(1); });",
  resolved_with_a_rejected_promise: "new Promise((resolve) => { resolve(Promise.reject(1)); });",
  an_async_function: "(async () => { throw new TypeError('t'); })();",
  an_async_function_that_waited: "(async () => { await 0; await Promise.reject(1); })();",
  an_async_generator: "async function* g() { throw 1; } g().next();",
  a_generator_told_to_throw: "async function* g() { yield 1; } g().throw(2);",
  promise_all: "Promise.all([Promise.reject(1), Promise.reject(2)]);",
  promise_any: "Promise.any([Promise.reject(1)]);",
  a_finally_callback: "Promise.resolve().finally(() => { throw 1; });",
  a_finally_that_passes_it_on: "Promise.reject(1).finally(() => {});",
  a_thenable: "Promise.resolve({ then(resolve, reject) { reject(1); } });",
  a_callback_of_then: "Promise.resolve().then(() => { throw 1; });",
  the_second_of_an_awaited_list: "(async () => { for await (const x of [Promise.reject(1), Promise.reject(2)]); })().catch(() => {});",
};
const HANDLED = {
  a_handler: "Promise.reject(1).catch(() => console.log('caught'));",
  a_handler_from_a_job: "const p = Promise.reject(1); queueMicrotask(() => p.catch(() => {}));",
  a_handler_from_a_late_job: "const p = Promise.reject(1); Promise.resolve().then(() => {}).then(() => {}).then(() => p.catch(() => {}));",
  awaited: "(async () => { try { await Promise.reject(1); } catch { console.log('caught'); } })();",
  awaited_late: "(async () => { const p = Promise.reject(1); await 0; await 0; try { await p; } catch {} })();",
  combined: "Promise.all([Promise.reject(1), Promise.reject(2)]).catch(() => {}); Promise.allSettled([Promise.reject(1), 2]); Promise.race([Promise.reject(1), Promise.reject(2)]).catch(() => {}); Promise.any([Promise.reject(1)]).catch(() => {});",
  passed_on: "Promise.resolve(Promise.reject(1)).catch(() => {}); new Promise((resolve) => { resolve(Promise.reject(1)); }).catch(() => {}); Promise.resolve().then(() => Promise.reject(1)).catch(() => {});",
  passed_on_by_finally: "Promise.reject(1).finally(() => {}).catch(() => {}); Promise.resolve().finally(() => Promise.reject(1)).catch(() => {});",
  thenables: "Promise.resolve({ then(a, b) { b(1); } }).catch(() => {}); (async () => { try { await { then(a, b) { b(1); } }; } catch {} })();",
  async_generators: "async function* g() { yield Promise.reject(1); } (async () => { try { for await (const x of g()); } catch {} })(); async function* h() { yield 1; } const i = h(); i.next(); i.return(Promise.reject(3)).catch(() => {}); h().throw(2).catch(() => {}); async function* f() { try { yield 1; } finally { await Promise.reject(9); } } (async () => { for await (const x of f()) break; })().catch(() => {});",
  very_many: "const ps = []; for (let i = 0; i < 300; i++) ps.push(Promise.reject(i), (async () => { throw i; })()); Promise.allSettled(ps).then((all) => console.log(all.length));",
};

export default {
  id: "36_unhandled_rejections",
  title: "Rejected Promises Nobody Handles",
  spec: "ECMA-262 §27.2.1.9",
  tests: [SEEN, HANDLED].flatMap((group) => Object.entries(group).map(([name, code]) => X(name, code))),
};
