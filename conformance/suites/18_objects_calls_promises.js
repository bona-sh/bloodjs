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
      code: "const log = []; queueMicrotask(() => { log.push(1); queueMicrotask(() => log.push(4)); }); Promise.resolve().then(() => log.push(2)); queueMicrotask((...a) => log.push(3 + a.length)); log.push(0); await null; await null; return [log, queueMicrotask(() => {}), queueMicrotask.length, queueMicrotask.name];",
    },
    { name: "queue_microtask_needs_a_function", expectThrow: true, code: "queueMicrotask(5);" },
    // Property descriptors, preventExtensions / seal / freeze, Reflect
    {
      name: "define_property_defaults_and_updates",
      code: "const o = {}; Object.defineProperty(o, 'a', { value: 1 }); const first = Object.getOwnPropertyDescriptor(o, 'a'); const p = { b: 1 }; Object.defineProperty(p, 'b', { writable: false }); const second = Object.getOwnPropertyDescriptor(p, 'b'); Object.defineProperty(p, 'b', { writable: true, enumerable: false }); p.b = 3; return [first, second, Object.getOwnPropertyDescriptor(p, 'b'), Object.keys(o), Object.keys(p), JSON.stringify(p)];",
    },
    {
      name: "read_only_and_fixed_properties_throw_in_strict_code",
      code: "'use strict'; const names = (...fs) => fs.map((f) => { try { f(); return 'ok'; } catch (e) { return e.name; } }); const o = { v: 0 }; Object.defineProperty(o, 'a', { value: 1 }); const child = Object.create(o); return [names(() => { o.a = 2; }, () => { o['a'] += 1; }, () => { delete o.a; }, () => { child.a = 2; }, () => { o.v++; }, () => Object.defineProperty(o, 'a', { value: 2 }), () => Object.defineProperty(o, 'a', { value: 1 }), () => Object.defineProperty(o, 'a', { enumerable: true }), () => Object.defineProperty(o, 'a', { get() {} }), () => Object.defineProperty(child, 'a', { value: 5 })), o.a, o.v, child.a];",
    },
    {
      name: "define_property_in_a_loop_keeps_read_only",
      code: "'use strict'; const mk = () => ({ x: 1 }); const os = [mk(), mk(), mk()]; Object.defineProperty(os[1], 'x', { writable: false }); let n = 0; for (let k = 0; k < 40; k++) for (const o of os) { try { o.x = k; } catch (e) { n++; } } class P {} Object.defineProperty(P.prototype, 'v', { value: 1 }); for (let i = 0; i < 40; i++) { try { new P().v = 1; } catch (e) { n++; } } return [n, os.map((o) => o.x)];",
    },
    {
      name: "accessors_by_descriptor",
      code: "'use strict'; const names = (...fs) => fs.map((f) => { try { f(); return 'ok'; } catch (e) { return e.name; } }); const o = { a: 1, b: 2, c: 3 }; Object.defineProperty(o, 'b', { get() { return this.a + 1; }, enumerable: true }); Object.defineProperty(o, 'w', { set(v) { this.a = v; }, configurable: true }); o.w = 5; const d = Object.getOwnPropertyDescriptor(o, 'w'); Object.defineProperty(o, 'w', { value: 7 }); return [Object.keys(o), o.b, typeof d.set, d.get, d.enumerable, Object.getOwnPropertyDescriptor(o, 'w'), names(() => { o.b = 1; }, () => Object.defineProperty({}, 'x', { get: 3 }), () => Object.defineProperty({}, 'x', { get() {}, value: 1 }), () => Object.defineProperty({}, 'x', 5), () => Object.defineProperty(5, 'x', {}))];",
    },
    {
      name: "descriptor_fields_are_read_in_order",
      code: "const log = []; const d = {}; for (const k of ['set', 'get', 'writable', 'value', 'configurable', 'enumerable']) Object.defineProperty(d, k, { get() { log.push(k); } }); try { Object.defineProperty({}, { toString() { log.push('key'); return 'k'; } }, d); } catch (e) { log.push(e.name); } return log;",
    },
    {
      name: "define_properties_and_create",
      code: "const o = Object.create({ z: 1 }, { x: { value: 1 }, y: { value: 2, enumerable: true, writable: true, configurable: true } }); Object.defineProperties(o, { g: { get() { return this.x + this.y; } }, h: { value: 4, enumerable: true } }); let e; try { Object.defineProperties(o, { ok: { value: 1 }, bad: 3 }); } catch (x) { e = x.name; } return [o.z, o.g, Object.keys(o), Object.getOwnPropertyNames(o), e, Object.getOwnPropertyDescriptors({ q: 1 }), Object.getOwnPropertyDescriptors('ab')];",
    },
    {
      name: "prevent_extensions_seal_freeze",
      code: "'use strict'; const names = (...fs) => fs.map((f) => { try { f(); return 'ok'; } catch (e) { return e.name; } }); const state = (o) => [Object.isExtensible(o), Object.isSealed(o), Object.isFrozen(o)]; const make = () => ({ a: 1, get b() { return 2; }, set b(v) {} }); const tries = (o) => names(() => { o.a = 5; }, () => { o.n = 1; }, () => { o.b = 1; }, () => { delete o.a; }, () => Object.setPrototypeOf(o, {}), () => Object.setPrototypeOf(o, Object.prototype)); return [make(), Object.preventExtensions(make()), Object.seal(make()), Object.freeze(make()), Object.preventExtensions({}), Object.seal({ a: 1 })].map((o) => [state(o), tries(o), state(o), Object.keys(o)]);",
    },
    {
      name: "sealed_with_read_only_properties_is_frozen",
      code: "const o = Object.seal({ a: 1, b: 2 }); Object.defineProperty(o, 'a', { writable: false }); const half = Object.isFrozen(o); Object.defineProperty(o, 'b', { writable: false }); return [half, Object.isFrozen(o), Object.isFrozen(1), Object.isSealed('a'), Object.isExtensible(1), Object.seal(2)];",
    },
    {
      name: "closed_arrays",
      code: "'use strict'; const names = (...fs) => fs.map((f) => { try { f(); return 'ok'; } catch (e) { return e.name; } }); const run = (close) => { const a = close([3, 1, 2]); return [names(() => { a[0] = 9; }, () => { a[3] = 1; }, () => a.push(1), () => a.unshift(1), () => a.splice(0, 1, 7), () => a.sort(), () => a.reverse(), () => { a.named = 1; }, () => a.splice(0, 2), () => a.pop(), () => { delete a[0]; }), a.length, Object.isSealed(a), Object.isFrozen(a)]; }; return [run((a) => Object.seal(a)), run((a) => Object.freeze(a)), names(() => Object.preventExtensions([1]).push(2), () => Object.preventExtensions([1]).pop(), () => { Object.preventExtensions([1])[1] = 1; })];",
    },
    {
      name: "frozen_functions_and_classes",
      code: "'use strict'; const names = (...fs) => fs.map((f) => { try { f(); return 'ok'; } catch (e) { return e.name; } }); class A { static a = 1; static #n = 1; static next() { return ++A.#n; } #p = 1; get p() { return this.#p; } inc() { this.#p++; } } Object.freeze(A); class B extends A {} const i = Object.freeze(new A()); i.inc(); return [names(() => { A.a = 2; }, () => { A.b = 2; }, () => { B.a = 2; }, () => { A.prototype = 1; }), A.next(), i.p, Object.isFrozen(A)];",
    },
    {
      name: "descriptors_of_functions_and_classes",
      code: "'use strict'; const pick = (o, k) => { const { writable, enumerable, configurable } = Object.getOwnPropertyDescriptor(o, k); return [writable, enumerable, configurable]; }; class A { static m() {} static x = 1; get y() { return 1; } z() {} } function f(a, b) {} let e; try { f.name = 'x'; } catch (x) { e = x.name; } Object.defineProperty(f, 'name', { value: 'renamed' }); return [pick(A, 'm'), pick(A, 'x'), pick(A, 'prototype'), pick(A.prototype, 'z'), pick(A.prototype, 'constructor'), Object.getOwnPropertyDescriptor(A.prototype, 'y').set, pick(f, 'length'), pick(f, 'prototype'), e, f.name, Object.getOwnPropertyNames(A), Object.getOwnPropertyNames(A.prototype)];",
    },
    {
      name: "descriptors_of_built_ins",
      code: "'use strict'; const names = (...fs) => fs.map((f) => { try { f(); return 'ok'; } catch (e) { return e.name; } }); const D = Object.getOwnPropertyDescriptor; return [D(Math, 'PI'), D(Number, 'MAX_VALUE'), D(Uint8Array, 'BYTES_PER_ELEMENT'), D('abc', 1), D('abc', 'length'), D([1], 'length'), D(/a/g, 'lastIndex'), D(5, 'a'), D(new Error('m'), 'message'), D(Array, 'isArray').enumerable, [Object, Array, Reflect, Math, JSON, Promise].map((o) => Object.keys(o).length), names(() => { Math.PI = 3; }, () => { delete Math.PI; }, () => { Array.name = 'x'; }, () => D(null, 'a'))];",
    },
    {
      name: "hidden_property_in_listings",
      code: "const o = { a: 1, b: 2, c: 3 }; Object.defineProperty(o, 'b', { enumerable: false }); const seen = []; for (const k in o) seen.push(k); const { a, ...rest } = o; const copy = { ...o }; Object.defineProperty(o, 'b', { enumerable: true }); const again = Object.keys(o).sort(); Object.defineProperty(o, 'b', { enumerable: false }); delete o.b; o.b = 4; return [seen, rest, copy, again, o, o.propertyIsEnumerable('b')];",
    },
    {
      name: "reflect_apply_and_construct",
      code: "const names = (...fs) => fs.map((f) => { try { f(); return 'ok'; } catch (e) { return e.name; } }); class A { constructor(a) { this.a = a; } } class B { get k() { return 'b'; } } const o = Reflect.construct(A, [1], B); class E2 extends Error {} const e = Reflect.construct(Error, ['m'], E2); const bound = function (a, b) { this.s = a + b; }.bind(null, 1); return [Reflect.apply(Math.max, null, [1, 3, 2]), Reflect.apply(function (x) { return [this.q, x]; }, { q: 1 }, { length: 1, 0: 'z' }), o.a, o.k, o instanceof A, o instanceof B, e.message, e instanceof E2, Reflect.construct(bound, [2]).s, Reflect.construct(Array, [1, 2, 3]), names(() => Reflect.apply(1, null, []), () => Reflect.apply(Math.max, null), () => Reflect.construct(() => 1, []), () => Reflect.construct(A, [], 1), () => Reflect.construct(A))];",
    },
    {
      name: "reflect_answers_instead_of_throwing",
      code: "const names = (...fs) => fs.map((f) => { try { f(); return 'ok'; } catch (e) { return e.name; } }); const f = Object.freeze({ a: 1 }); const g = { get x() { return this.y; }, y: 1 }; const s = { set x(v) { this.y = v; } }; const r = {}; const p = { q: 1 }; const c = {}; return [Reflect.set(f, 'a', 2), Reflect.set(f, 'b', 2), Reflect.set(f, 'a', 1), Reflect.deleteProperty(f, 'a'), Reflect.deleteProperty(f, 'zz'), Reflect.defineProperty(f, 'a', { value: 2 }), Reflect.defineProperty(f, 'a', { value: 1 }), Reflect.isExtensible(f), Reflect.preventExtensions(f), Reflect.get(g, 'x', { y: 9 }), Reflect.set(g, 'x', 1), Reflect.set(s, 'x', 4, r), r, s.y, Reflect.set({}, 'n', 1, r), r, Reflect.setPrototypeOf(c, p), c.q, Reflect.setPrototypeOf(p, c), Reflect.setPrototypeOf(f, p), Reflect.getPrototypeOf(c) === p, Reflect.has(c, 'q'), Reflect.ownKeys({ b: 1, a: 2, 1: 0, 0: 0 }), Reflect.ownKeys([1, 2]), Reflect.getOwnPropertyDescriptor(f, 'a'), names(() => Reflect.ownKeys(1), () => Reflect.get('a', 0), () => Reflect.setPrototypeOf({}, 1), () => Reflect.getPrototypeOf(1))];",
    },
    {
      name: "global_variable_attributes",
      code: "'use strict'; const names = (...fs) => fs.map((f) => { try { f(); return 'ok'; } catch (e) { return e.name; } }); Object.defineProperty(globalThis, 'fixedGlobal', { value: 1, configurable: true }); const r = names(() => { globalThis.fixedGlobal = 2; }, () => { fixedGlobal = 3; }); const d = Object.getOwnPropertyDescriptor(globalThis, 'fixedGlobal'); delete globalThis.fixedGlobal; return [r, d, typeof fixedGlobal];",
    },
    {
      name: "names_and_lengths_of_native_functions",
      code: "return [new Uint8Array(1).set, new Map().set, [].push, Math.max, isNaN, parseInt, queueMicrotask, Object.assign, JSON.stringify, Number.isInteger, String.raw, Promise.all, Promise.any, Date.UTC, Array.isArray, new DataView(new ArrayBuffer(8)).setInt8, ...['get', 'set', 'has', 'ownKeys', 'apply', 'construct', 'defineProperty', 'deleteProperty', 'getOwnPropertyDescriptor', 'getPrototypeOf', 'setPrototypeOf', 'isExtensible', 'preventExtensions'].map((k) => Reflect[k])].map((f) => [f.name, f.length]);",
    },
    {
      name: "promise_combinators_settle_in_order",
      async: true,
      code: "const log = []; const t = (n) => () => log.push(n); const p = Promise.resolve(1); let open; const later = new Promise((r) => { open = r; }); Promise.all([p, 2]).then(t('all')); Promise.race([p]).then(t('race')); Promise.allSettled([p]).then(t('settled')); Promise.any([p]).then(t('any')); Promise.all([]).then(t('empty')); Promise.all([later]).then(t('later')); Promise.all([Promise.reject(1), Promise.reject(2)]).catch((e) => log.push('rejected' + e)); Promise.all([Promise.all([p]), Promise.all([Promise.all([3])])]).then((v) => log.push(v)); p.then(() => open(3)); let q = Promise.resolve(); for (let i = 0; i < 10; i++) { q = q.then(t(i)); } await q; return log;",
    },
    {
      name: "promise_all_nested_deeply",
      async: true,
      code: "let p = Promise.resolve(7); for (let i = 0; i < 20000; i++) p = Promise.race([p]); return p;",
    },
    {
      name: "deep_recursion",
      code: "const down = (n) => n ? 1 + down(n - 1) : 0; class Link { constructor(n) { this.next = n ? new Link(n - 1) : null; } } class Field { static left = 1500; next = Field.left-- > 0 ? new Field() : null; } const count = (l) => { let n = 0; for (; l; l = l.next) n++; return n; }; const even = (n) => n === 0 ? true : odd(n - 1), odd = (n) => n === 0 ? false : even(n - 1); function viaCall(n) { return n ? viaCall.call(this, n - 1) + 1 : 0; } function viaApply(n) { return n ? viaApply.apply(this, [n - 1]) + 1 : 0; } const tried = (n) => { try { return n ? tried(n - 1) : 0; } finally { tried.n = (tried.n || 0) + 1; } }; tried(3000); return [down(7000), count(new Link(3000)), count(new Field()), even(7001), viaCall(4000), viaApply(4000), tried.n];",
    },
    {
      name: "stack_overflow_in_every_callback_of_an_array",
      code: "const ms = ['some', 'every', 'find', 'findIndex', 'findLast', 'findLastIndex', 'map', 'filter', 'forEach', 'reduce', 'reduceRight', 'flatMap', 'sort']; class A {} class B extends A { constructor(m) { super(); go(m); } } function go(m) { [2, 1, 3][m](() => { new B(m); return 1; }); } const up = (m) => { [2, 1, 3][m](() => up(m)); }; return ms.map((m) => [go, up].map((f) => { try { f(m); return 'no error'; } catch (e) { return e.name; } }));",
    },
    {
      name: "stack_overflow_is_a_range_error",
      code: "const o = { toString: () => String(o) }, v = { valueOf: () => v * 1 }, j = { toJSON: () => JSON.stringify(j) }, g = { get x() { return this.x; } }; const ways = [function f() { return f(); }, function f() { return f() + 1; }, function f() { [2, 1].sort(() => f()); }, function f() { [1].forEach(f); }, function f() { 'a'.replace(/a/, f); }, function f() { return f.bind(null)(); }, function f() { return Reflect.apply(f, null, []); }, () => String(o), () => v * 1, () => JSON.stringify(j), () => g.x, function F() { new F(); }, function f() { return new Map([[1, 1]]).forEach(f); }]; return ways.map((f) => { try { f(); return 'no error'; } catch (e) { return [e.constructor === RangeError, e.name, e.message]; } });",
    },
    {
      name: "stack_overflow_leaves_things_in_order",
      async: true,
      code: "let depth = 0, left = 0; const f = () => { depth++; try { f(); } finally { left++; } }; let name = ''; try { f(); } catch (e) { name = e.name; } const g = async () => { const h = () => h(); h(); }; const inAsync = await g().catch((e) => e.name); const later = await new Promise((r) => { const h = () => h(); h(); }).catch((e) => e.name); return [name, Math.abs(depth - left) <= 1, inAsync, later];",
    },
  ],
};
