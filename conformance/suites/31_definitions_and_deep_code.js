export default {
  id: "31_definitions_and_deep_code",
  title: "Defining Properties & Long and Deep Code",
  spec: "ECMA-262 §10.1.6, §13.3, §13.14, §14.6, §20.1.2, §20.1.3, §21.4.4",
  tests: [
    {
      name: "own_property_questions_without_a_prototype",
      code: "const d = Object.create(null); d.a = 1; Object.defineProperty(d, 'h', { value: 2 });\nconst c = Object.create(d), P = Object.prototype, out = [];\nfor (const f of ['hasOwnProperty', 'propertyIsEnumerable', 'isPrototypeOf', 'valueOf', 'toLocaleString']) {\n  try { out.push(f, d[f]('a')); } catch (e) { out.push(e.name, e.message); }\n}\nreturn [P.hasOwnProperty.call(d, 'a'), P.hasOwnProperty.call(d, 'b'), P.hasOwnProperty.call(d, 'h'), P.propertyIsEnumerable.call(d, 'a'), P.propertyIsEnumerable.call(d, 'h'),\n  P.isPrototypeOf.call(d, c), P.isPrototypeOf.call(c, d), P.valueOf.call(d) === d, Object.hasOwn(d, 'a'), P.hasOwnProperty.apply(c, ['a']), out];",
    },
    {
      name: "own_methods_named_like_inherited_ones",
      code: "const d = Object.create(null); d.hasOwnProperty = k => 'mine ' + k; d.valueOf = () => 7;\nconst o = { hasOwnProperty: k => 'own ' + k, isPrototypeOf: 5 };\nlet e1; try { o.isPrototypeOf(d); } catch (e) { e1 = e.name; }\nreturn [d.hasOwnProperty('x'), d + 1, o.hasOwnProperty('y'), Object.prototype.hasOwnProperty.call(o, 'y'), e1];",
    },
    {
      name: "many_getters_on_one_object",
      code: "const o = {}; let n = 0;\nfor (let i = 0; i < 900; i++) Object.defineProperty(o, 'k' + i, { get: () => { n++; return i; }, enumerable: i % 3 !== 0, configurable: i % 2 === 0 });\nlet sum = 0; for (const k in o) sum += o[k];\nconst keys = Object.keys(o), d = Object.getOwnPropertyDescriptor(o, 'k899');\nlet e1; try { Object.defineProperty(o, 'k899', { value: 1 }); } catch (e) { e1 = e.message; }\nObject.defineProperty(o, 'k898', { value: 'v' }); delete o.k0;\nreturn [sum, n, keys.length, keys[0], keys[599], typeof d.get, d.set, d.enumerable, d.configurable, e1, o.k898, Object.getOwnPropertyDescriptor(o, 'k898'), 'k0' in o, Object.getOwnPropertyNames(o).length, o.k500];",
    },
    {
      name: "many_defined_values_and_what_becomes_of_them",
      code: "'use strict';\nconst o = {};\nfor (let i = 0; i < 700; i++) Object.defineProperty(o, 'k' + i, { value: i, writable: i % 2 === 0, enumerable: i % 3 === 0, configurable: true });\nconst out = [];\nfor (const k of ['k0', 'k1', 'k699', 'k698']) { try { o[k] = 'new'; } catch (e) { out.push(e.name); } }\nObject.defineProperty(o, 'k3', { enumerable: false }); Object.defineProperty(o, 'k4', { enumerable: true }); Object.defineProperty(o, 'k5', { writable: true }); o.k5 = 'five';\nObject.defineProperty(o, 'k6', { get() { return 'got'; } });\nfor (let i = 100; i < 200; i++) delete o['k' + i];\no.last = 1; o.k150 = 'back';\nconst copy = { ...o }, { k9, ...rest } = o;\nreturn [out, Object.keys(o).length, Object.keys(o).slice(0, 5), Object.keys(o).slice(-2), o.k0, o.k1, o.k5, o.k6, Object.getOwnPropertyDescriptor(o, 'k6').set, Object.getOwnPropertyDescriptor(o, 'k3'), Object.keys(copy).length, k9, Object.keys(rest).length, JSON.stringify(o).length];",
    },
    {
      name: "second_definitions_of_one_property",
      code: "const show = (o, k) => { const d = Object.getOwnPropertyDescriptor(o, k); return d && Object.keys(d).map(x => x + ':' + typeof d[x] + (typeof d[x] === 'boolean' ? d[x] : '')).join(); };\nconst o = { a: 1, z: 0 }, out = [];\nfor (const d of [{ get() { return 1; } }, { set(v) {} }, { value: 3 }, { writable: false }, { enumerable: false }, { value: 4 }, { get: undefined }, { configurable: false }, { configurable: true }, { get() {} }, {}]) {\n  try { Object.defineProperty(o, 'a', d); out.push(show(o, 'a')); } catch (e) { out.push(e.message); }\n}\nreturn [out, Object.keys(o), Object.getOwnPropertyNames(o)];",
    },
    {
      name: "defined_properties_of_other_kinds_of_objects",
      code: "const f = function () {}, a = [1, 2], s = Symbol('s'), m = class {}, i = { valueOf: () => 1 };\nObject.defineProperty(f, 'x', { value: 1 }); a.y = 'y'; m.z = 2; Object.defineProperty(i, s, { value: 2, enumerable: true });\nObject.defineProperty(i, 'valueOf', { value: () => 41 });\nObject.defineProperties(i, { p: { value: 1, enumerable: true }, q: { get() { return this.p + 1; } } });\nreturn [f.x, Object.keys(f), a.y, Object.keys(a), m.z, Object.getOwnPropertySymbols(i).length, i + 1, Object.keys(i), i.q];",
    },
    {
      name: "rest_of_an_object",
      code: "let reads = 0;\nconst s = Symbol('s'), src = { a: 1, b: 2, get c() { reads++; return 3; }, 7: 'seven', [s]: 's', ['__proto__']: 'p' };\nObject.defineProperty(src, 'h', { value: 1 });\nconst out = [], k = 'b';\nfor (let i = 0; i < 3; i++) { const { a, [k]: x, 7: y, ...r } = src; out.push(a, x, y, Object.keys(r), r.c, r[s], 'h' in r, Object.getPrototypeOf(r) === Object.prototype, Object.getOwnPropertyDescriptor(r, 'c').get); }\nfor (const v of [null, undefined]) { try { const { ...r } = v; } catch (e) { out.push(e.name); } }\nconst { length, ...t } = 'abc', { ...n } = 5, { 1: one, ...l } = [1, 2, 3], { ...d } = Object.create({ inherited: 1 }, { own: { value: 1, enumerable: true } });\nreturn [out, reads, length, t, n, one, l, d];",
    },
    {
      name: "frozen_objects_in_a_loop",
      code: "'use strict';\nconst out = [], mk = i => ({ i, in: { x: 1 } });\nfor (let i = 0; i < 4; i++) {\n  const o = i === 3 ? [1, { a: 1 }] : mk(i), r = Object.freeze(o);\n  try { o.i = 5; } catch (e) { out.push(e.name); } try { o.n = 5; } catch (e) { out.push(e.name); } try { delete o[0]; delete o.i; } catch (e) { out.push(e.name); }\n  if (o.in) o.in.x = 2;\n  out.push(r === o, Object.isFrozen(o), Object.isFrozen(mk(1)), Object.isFrozen({}), Object.isSealed(o), Object.isExtensible(o), Object.isFrozen(5), Object.freeze('s'), Object.freeze(null), JSON.stringify(o));\n}\nconst e = Object.freeze({}), g = Object.preventExtensions({}), ac = Object.freeze({ get a() { return 1; }, set a(v) { out.push('set', v); } }); ac.a = 9;\nreturn [out, Object.isFrozen(e), Object.isFrozen(g), Object.isFrozen(ac), Object.isFrozen(Object.freeze(function () {}))];",
    },
    {
      name: "dates_as_texts_and_parts",
      code: "const out = [];\nfor (const t of [0, -1, 951782400000, 1700000000123, 253402300800000, -62167219200001, -62198755200000, 8.64e15, -8.64e15, NaN]) {\n  const d = new Date(t); let iso; try { iso = d.toISOString(); } catch (e) { iso = e.name; }\n  out.push(iso, d.toJSON(), d.getTime(), d.valueOf(), d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), d.getUTCDay(), d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds(), d.getUTCMilliseconds());\n}\nconst d = new Date(5); d.setTime(86400000); d.setUTCHours(1, 2, 3, 4); d.getTime2 = () => 1;\nlet e1; try { d.getNothing(); } catch (e) { e1 = e.message; }\nreturn [out, d.toISOString(), d - new Date(0), JSON.stringify({ d }), Object.keys(d), d.getTime2(), e1];",
    },
    {
      name: "classes_made_again_and_again",
      code: "'use strict';\nconst out = [];\nfor (let i = 0; i < 3; i++) {\n  class A { static n = i; #p = i; get v() { return this.#p; } set v(x) { this.#p = x; } m() { return super.toString === Object.prototype.toString; } static s() { return this.n; } ['c' + i]() { return i; } }\n  class B extends A { get v() { return super.v + 100; } static s() { return super.s() + 10; } }\n  const b = new B(); let bv; try { b.v = 5; } catch (e) { bv = e.name; }\n  out.push(b.v, bv, A.s(), B.s(), b.m(), b['c' + i](), Object.getOwnPropertyNames(A.prototype), Object.getOwnPropertyNames(B).sort(), Object.keys(A), Object.keys(b), Object.getOwnPropertyDescriptor(A.prototype, 'v').enumerable, Object.getOwnPropertyDescriptor(A, 'n').enumerable);\n}\nclass C { static x() { return 'method'; } static x = 'field'; get y() { return 1; } y() { return 'last'; } z() {} get z() { return 'getter'; } }\nreturn [out, C.x, new C().y(), new C().z];",
    },
  ],
};
