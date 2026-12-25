// Functions that inherit from other functions, promises and built-in values with a `then` of their own, conversions
// that own properties change, and what Object.prototype adds to them.
const T = (name, code) => ({ name, strict: true, code });

// Runs `code` with `rec(name, promise)`, which notes how the promise ends, and returns the notes in order.
const A = (name, code) => ({ name, strict: true, async: true, code: `
  const out = [], rec = (n, p) => p.then((v) => out.push([n, v]), (e) => out.push([n, 'rejected', e && e.name || e]));
  ${code}
  for (let i = 0; i < 40; i++) await null;
  return out;` });

export default {
  id: "39_prototypes_and_thenables",
  title: "Prototypes of Functions, Thenables and Conversions",
  spec: "ECMA-262 §7.1.1, §10.1.2, §22.2.6, §23.1.3.36, §27.2.1.3, HTML §2.7",
  tests: [
    T("function_prototype_through_proto", `
      const fnProto = Object.getPrototypeOf(() => 1);
      function A() {} function B() {} A.x = 1; A.hi = function () { return [this === B, this.x]; };
      B.__proto__ = A; const before = [B.x, B.hi(), Object.getPrototypeOf(B) === A, 'x' in B, B.hasOwnProperty('x'), A.isPrototypeOf(B), fnProto.isPrototypeOf(B), B.call === fnProto.call];
      A.y = 2; B.x = 5; const mid = [B.y, B.x, A.x, delete B.x, B.x];
      B.__proto__ = fnProto; return [before, mid, B.x, B.hi, Object.getPrototypeOf(B) === fnProto];`),
    T("function_inheritance_of_compiled_classes", `
      const extend = (d, b) => { Object.setPrototypeOf ? Object.setPrototypeOf(d, b) : d.__proto__ = b; function T() { this.constructor = d; } d.prototype = (T.prototype = b.prototype, new T()); };
      function Base(n) { this.n = n; } Base.make = function (n) { return new this(n); }; Base.prototype.get = function () { return this.n; };
      function Sub(n) { Base.call(this, n + 1); } extend(Sub, Base); function Leaf(n) { Sub.call(this, n * 2); } extend(Leaf, Sub);
      const l = Leaf.make(4); return [l.get(), l instanceof Leaf, l instanceof Sub, l instanceof Base, Leaf.make === Base.make, Object.getPrototypeOf(Leaf) === Sub, l.constructor === Leaf];`),
    T("functions_that_inherit_from_errors_and_built_ins", `
      function Oops(m) { const e = new Error(m); Object.setPrototypeOf(e, Oops.prototype); return e; } Oops.__proto__ = Error; Oops.prototype = Object.create(Error.prototype);
      function Num() {} Object.setPrototypeOf(Num, Number); class MyErr extends RangeError {}
      return [Object.getPrototypeOf(Oops) === Error, new Oops('m') instanceof Error, Num.isInteger(4), Num.MAX_SAFE_INTEGER === Number.MAX_SAFE_INTEGER, 'isInteger' in Num, Num.hasOwnProperty('isInteger'),
        Object.getPrototypeOf(MyErr) === RangeError, Error.isPrototypeOf(Oops), RangeError.isPrototypeOf(MyErr), Map.isPrototypeOf(MyErr)];`),
    T("arrow_functions_methods_and_classes_change_their_prototype", `
      const base = Object.assign(() => 0, { tag: 'b' }), arrow = () => 1, o = { m() { return 2; } }; class C { static s() { return super.tag; } }
      for (const f of [arrow, o.m, C]) Object.setPrototypeOf(f, base);
      return [arrow.tag, o.m.tag, C.tag, C.s(), arrow(), o.m(), new C() instanceof C, [arrow, o.m, C].map((f) => Object.getPrototypeOf(f) === base)];`),
    T("a_chain_of_functions_has_no_cycle", `
      function A() {} function B() {} function C() {} B.__proto__ = A; C.__proto__ = B; const err = (f) => { try { f(); return 'ok'; } catch (e) { return e.name; } };
      return [err(() => { A.__proto__ = C; }), err(() => { A.__proto__ = A; }), Reflect.setPrototypeOf(A, C), Reflect.setPrototypeOf(C, A), Object.getPrototypeOf(C) === A];`),
    T("closed_functions_keep_their_prototype", `
      const fnProto = Object.getPrototypeOf(() => 1);
      const base = () => 0, err = (f) => { try { f(); return 'ok'; } catch (e) { return e.name; } }, out = [];
      for (const close of [Object.preventExtensions, Object.seal, Object.freeze]) { const f = close(() => 1); out.push(err(() => { f.__proto__ = base; }), Reflect.setPrototypeOf(f, base), err(() => Object.setPrototypeOf(f, fnProto))); }
      return out;`),
    T("inherited_statics_read_in_loops", `
      function A() {} function B() {} B.__proto__ = A; A.k = 1; const seen = [];
      for (let i = 0; i < 40; i++) { if (i === 10) A.k = 2; if (i === 20) B.k = 3; if (i === 30) { delete B.k; A.k = 4; } if (i % 5 === 0) seen.push(B.k); }
      const names = []; for (const n in B) names.push(n); return [seen, names, Object.keys(B)];`),
    T("inherited_statics_with_accessors_and_symbols", `
      const s = Symbol('s'); class A { static get me() { return this.nick; } static set me(v) { this.nick = v; } static [s]() { return 's' + this.nick; } } A.nick = 'a';
      function B() {} Object.setPrototypeOf(B, A); const first = B.me; B.me = 'b'; return [first, B.me, A.me, B[s](), Object.keys(B), Object.getOwnPropertySymbols(B).length];`),

    A("built_in_values_with_a_then", `
      const then = (r) => r('t'), put = (v) => { v.then = then; return v; };
      const make = { map: () => new Map(), set: () => new Set(), weakMap: () => new WeakMap(), weakSet: () => new WeakSet(), typed: () => new Uint8Array(1), regex: () => /x/, array: () => [1], fn: () => () => 1, buffer: () => new ArrayBuffer(1), view: () => new DataView(new ArrayBuffer(1)), date: () => new Date(0), error: () => new Error('e') };
      for (const k in make) {
        out.push([k, await put(make[k]())]);
        out.push([await Promise.resolve(put(make[k]())), await Promise.all([put(make[k]())]), await Promise.race([put(make[k]())]), await Promise.any([put(make[k]())]), (await Promise.allSettled([put(make[k]())]))[0].value]);
        out.push([await new Promise((r) => r(put(make[k]()))), await Promise.resolve().then(() => put(make[k]())), await (async () => put(make[k]()))()]);
      }`),
    A("classes_and_arguments_with_a_then", `
      class C { static then(r) { r('class'); } } class D extends C {} function f() { arguments.then = (r) => r('args'); return arguments; }
      out.push(await C, await D, await f(1), await Promise.resolve(C) === 'class'); const g = () => 1; g.then = 5; out.push(await g === g);`),
    A("then_getters_and_errors", `
      const m = new Map(); let n = 0; Object.defineProperty(m, 'then', { get() { n++; return (r) => r(n); } }); out.push(await m, n);
      const bad = []; Object.defineProperty(bad, 'then', { get() { throw new RangeError('g'); } }); rec('getter', Promise.resolve(bad)); rec('all', Promise.all([bad]));
      const thrower = () => 1; thrower.then = () => { throw new TypeError('t'); }; rec('thrower', Promise.resolve(thrower)); const none = new Set(); none.then = 3; out.push(await none === none);`),
    A("a_then_on_a_built_in_prototype", `
      Map.prototype.then = function (r) { delete Map.prototype.then; r(this.size); }; try { out.push(await new Map([[1, 2]])); } finally { delete Map.prototype.then; }
      Array.prototype.then = function (r) { delete Array.prototype.then; r('list'); }; try { out.push(await [1]); } finally { delete Array.prototype.then; } out.push(await [1]);`),
    A("promises_with_their_own_then_in_race_and_any", `
      const slow = Promise.resolve(1); slow.then = function (a, b) { setTimeout0(() => Promise.prototype.then.call(this, a, b)); return this; };
      function setTimeout0(f) { Promise.resolve().then(() => 0).then(() => 0).then(f); }
      rec('race', Promise.race([slow, Promise.resolve(2)])); rec('any', Promise.any([slow, Promise.resolve(2)])); rec('all', Promise.all([slow, 5])); rec('settled', Promise.allSettled([slow, Promise.reject(3)]).then((l) => l.map((x) => x.status + (x.value || x.reason))));`),
    A("promises_with_their_own_then_that_answers_at_once", `
      const p = Promise.resolve(1), log = []; p.then = function (a, b) { log.push(typeof a, typeof b, arguments.length); a('own'); a('twice'); };
      rec('race', Promise.race([p, Promise.resolve(2)])); rec('any', Promise.any([Promise.reject(0), p])); rec('all', Promise.all([1, p, p])); rec('await', (async () => await p)()); rec('settled', Promise.allSettled([p]).then((l) => l[0].value)); out.push(log);`),
    A("promises_with_their_own_then_that_rejects_or_throws", `
      const no = Promise.resolve(1); no.then = (a, b) => b(new RangeError('n')); const bad = Promise.resolve(1); bad.then = () => { throw new TypeError('b'); };
      rec('all', Promise.all([no, 1])); rec('any', Promise.any([no]).catch((e) => [e.name, e.errors.map((x) => x.name)])); rec('race', Promise.race([bad])); rec('settled', Promise.allSettled([no, 4]).then((l) => l.map((x) => x.status))); rec('allbad', Promise.all([bad]));`),

    T("array_text_uses_an_own_join", `
      const a = [1, 2]; a.join = function () { return 'J' + this.length; }; const b = [1]; b.join = 5; const c = [3]; c.join = () => ({}); const u = new Uint8Array([1, 2]); u.join = () => 'U';
      const err = (f) => { try { return f(); } catch (e) { return e.name; } };
      return [String(a), a + '', \`\${a}\`, a.toString(), Array.prototype.toString.call(a), String([a, 7]), String(b), b.toString(), err(() => String(c)), typeof c.toString(), String(u), u.toString(), ({ [a]: 1 }).J2];`),
    T("array_to_string_does_not_call_an_own_to_string", `
      const a = [1, [2, 3]]; a.toString = () => 'S'; return [Array.prototype.toString.call(a), String(a), a.toString(), String([a])];`),
    T("dates_use_an_own_to_iso_string_for_json", `
      const d = new Date(0); d.toISOString = () => 'iso'; const bad = new Date(NaN); let called = 0; bad.toISOString = () => { called++; };
      const err = (f) => { try { return f(); } catch (e) { return e.name; } }, toJSON = Date.prototype.toJSON;
      return [JSON.stringify({ d }), d.toJSON(), JSON.stringify(bad), called, JSON.stringify(new Date(5)), toJSON.call({ toISOString() { return this.k; }, k: 3 }), toJSON.call({ valueOf: () => Infinity }), err(() => toJSON.call({})), err(() => toJSON.call(null)), err(() => toJSON.call({ toISOString: 4 }))];`),
    T("regex_text_uses_own_source_and_flags", `
      const r = /x/g; Object.defineProperty(r, 'source', { value: 'y' }); const f = /x/; Object.defineProperty(f, 'flags', { value: 'zz' }); const n = /q/i; n.note = 1;
      return [String(r), r.toString(), String(f), f + '', String(n), r.test('x')];`),
    T("a_frozen_regex_keeps_its_last_index", `
      const err = (f) => { try { return f(); } catch (e) { return e.name; } }, g = Object.freeze(/a/g), y = Object.freeze(/a/y), p = Object.freeze(/a/);
      return [err(() => g.test('a')), err(() => g.exec('b')), err(() => y.test('a')), p.test('a'), 'aa'.replace(p, 'b'), err(() => 'a'.replace(g, 'b')), err(() => 'a'.match(g)), err(() => { g.lastIndex = 1; }), g.lastIndex, Object.isFrozen(g), [...'aa'.matchAll(g)].length];`),
    T("a_sealed_regex_still_moves_its_last_index", `
      const g = Object.seal(/a/g); g.test('aa'); const first = g.lastIndex; g.lastIndex = 0; return [first, g.lastIndex, g.test('a')];`),
    T("object_prototype_conversions", `
      const out = [];
      Object.prototype[Symbol.toPrimitive] = function (hint) { return hint; };
      try { out.push(+{}, \`\${{}}\`, {} + '', String([1]), String(() => 1), [2] * 1, new Date(0) + '' === new Date(0).toString(), Object.create(null)[Symbol.toPrimitive]); } finally { delete Object.prototype[Symbol.toPrimitive]; }
      out.push(String({}), String([1]));
      Object.prototype[Symbol.toStringTag] = 'P'; const tag = (v) => Object.prototype.toString.call(v);
      try { out.push(String({}), tag([]), tag(() => 1), tag(1), tag(null), tag(undefined), tag(new Map()), tag(new Date(0)), tag(/x/), String([1, 2]), tag(Object.create(null))); } finally { delete Object.prototype[Symbol.toStringTag]; }
      out.push(String({}), tag([])); return out;`),
    T("array_prototype_conversions", `
      const out = []; Array.prototype[Symbol.toPrimitive] = () => 'A'; try { out.push(String([1]), [1] + 1, String({})); } finally { delete Array.prototype[Symbol.toPrimitive]; }
      Array.prototype[Symbol.toStringTag] = 'L'; try { out.push(Object.prototype.toString.call([]), Object.prototype.toString.call({})); } finally { delete Array.prototype[Symbol.toStringTag]; } return out;`),
    T("a_read_only_name_of_object_prototype", `
      Object.defineProperty(Object.prototype, 'hiddenName', { value: 3, configurable: true });
      try { const out = [hiddenName]; try { hiddenName = 4; } catch (e) { out.push(e.name); } try { otherName = 4; } catch (e) { out.push(e.name); } return out; } finally { delete Object.prototype.hiddenName; }`),
    T("which_globals_are_enumerable", `
      const e = (k) => Object.getOwnPropertyDescriptor(globalThis, k).enumerable; globalThis.mine = 1;
      const out = ['Array', 'Object', 'Math', 'JSON', 'Map', 'Error', 'parseInt', 'NaN', 'undefined', 'globalThis', 'console', 'escape', 'queueMicrotask', 'structuredClone', 'atob', 'btoa', 'mine'].map(e);
      return [out, globalThis.propertyIsEnumerable('Array'), globalThis.propertyIsEnumerable('mine'), delete globalThis.mine];`),

    T("structured_clone_of_errors", `
      class Own extends RangeError { constructor(m) { super(m); this.extra = 1; } } const named = new Error('n'); named.name = 'TypeError'; const odd = new Error('o'); odd.name = 'Odd'; const cause = new Error('c', { cause: { a: [1] } });
      const plain = new Error(); return [new TypeError('t'), new Own('own'), named, odd, cause, plain].map((e) => { const c = structuredClone(e); return [c !== e, c.name, c.message, Object.getPrototypeOf(c) === Object.getPrototypeOf(e), c instanceof Error, c.extra, Object.keys(c), Object.hasOwn(c, 'message'), c.cause && c.cause.a, typeof c.stack]; });`),
    T("structured_clone_shares_buffers", `
      const b = new ArrayBuffer(8), u = new Uint8Array(b, 2, 3), v = new DataView(b, 1, 4), f = new Float32Array(b); u[0] = 7; const c = structuredClone({ b, u, v, f, again: u });
      c.u[1] = 9; const w = structuredClone(new DataView(new Uint8Array([1, 2, 3]).buffer, 1));
      return [c.b.byteLength, c.u.buffer === c.b, c.v.buffer === c.b, c.f.buffer === c.b, c.again === c.u, c.u.byteOffset, c.u.length, c.v.byteOffset, c.v.byteLength, c.v.getUint8(2), c.b !== b, u[1], w.getUint8(1), w.byteLength, w.buffer.byteLength];`),
    T("structured_clone_of_a_key_called_proto", `
      const o = JSON.parse('{"__proto__": {"x": 1}, "a": 2}'), c = structuredClone(o); return [Object.keys(c), c.x, Object.getPrototypeOf(c) === Object.prototype, c['__proto__'].x];`),
    T("structured_clone_refuses", `
      const err = (v) => { try { structuredClone(v); return 'ok'; } catch (e) { return typeof e.name; } }; return [() => 1, Symbol('s'), { a: Symbol.iterator }, [new WeakMap()], Promise.resolve(1), new Error('x', { cause: () => 1 })].map(err);`),
    T("group_by_converts_a_key_once", `
      let n = 0; const key = { toString() { n++; return 'k'; } }, g = Object.groupBy([1, 2, 3], () => key), s = Symbol('s'); return [n, g.k, Object.groupBy([1, 2], (x) => x > 1 ? s : 1)[s], Object.keys(Object.groupBy([1], () => '__proto__'))];`),
    T("many_objects_are_sealed_and_frozen", `
      let n = 0; for (let i = 0; i < 3000; i++) { const o = {}; o['a' + (i % 50)] = 1; o['b' + i] = 2; Object.seal(o); Object.freeze(o); n += Object.isFrozen(o) && Object.isSealed(o) ? 1 : 0; } const last = Object.freeze({ x: 1, y: 2 }); return [n, Object.isFrozen(last)];`),
    T("messages_of_errors_that_hold_themselves", `
      const e = new Error('x'); e.message = [e]; const f = new TypeError('y'); f.name = [f]; f.message = [[f], 'z']; return [String(e), String(f), String([e]), \`\${[f]}\`];`),
    T("errors_about_nested_arrays", `
      let a = ['x']; for (let i = 0; i < 24; i++) a = [a, a]; const err = (f) => { try { f(); return 'ok'; } catch (e) { return [e.name, e.message.length > 0]; } };
      return [() => Set.prototype.union.call(a), () => a(), () => new a(), () => null[a], () => Object.create(1, a), () => Object.defineProperty({}, 'x', a[0][0]), () => { for (const x of { [Symbol.iterator]: () => ({ next: () => 1 }) }); }, () => new Map([1]), () => Reflect.construct(a, [])].map(err);`),
  ],
};
