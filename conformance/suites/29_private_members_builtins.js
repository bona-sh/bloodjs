export default {
  id: "29_private_members_builtins",
  title: "Private Members, Built-in Prototypes & Class Details",
  spec: "ECMA-262 §7.3.21, §7.3.28-32, §10.1.11, §13.10.2, §15.7, §23.1.2, §23.2.3.36, §24.2.4",
  tests: [
    {
      name: "private_members_belong_to_the_object_itself",
      code: "const t = f => { try { return f(); } catch (e) { return e.name; } };\nclass A { #x = 1; static #c = 7; #m() { return 7; } static has(o) { return #x in o; } static hasM(o) { return #m in o; } static get(o) { return o.#x; } static set(o, v) { o.#x = v; } static get c() { return this.#c; } g() { return this.#m(); } static hc(o) { return #c in o; } static inc(o) { return o.#x++ + (o.#x += 5); } }\nclass B extends A {}\nconst a = new A(), d = Object.create(a);\nreturn [A.has(a), A.has(d), A.hasM(a), A.hasM(d), A.hasM(new B()), A.hc(A), A.hc(B), t(() => A.get(d)), t(() => A.set(d, 5)), t(() => B.c), t(() => A.prototype.g()), A.c, a.g(), new B().g(), A.inc(a), t(() => A.get(null)), t(() => A.set(undefined, 1)), t(() => A.get([])), t(() => A.has(5)), Reflect.ownKeys(a), Object.keys({ ...a })];",
    },
    {
      name: "private_names_are_new_for_each_class",
      code: "const t = f => { try { return f(); } catch (e) { return e.name; } };\nconst make = () => class { #z = 1; #p() { return this.#z; } static #s = 3; static r(o) { return o.#z; } static w(o, v) { o.#z = v; } static h(o) { return #z in o; } static p(o) { return o.#p(); } static ps(o) { return o.#p(...[]); } static s(o) { return o.#s; } static hs(o) { return #s in o; } static up(o) { return ++o.#z; } static or(o) { return o.#z ||= 4; } static opt(o) { return o?.#z; } static po(o) { return o?.#p(); } static de(o) { [o.#z] = [8]; return o.#z; } get v() { return this.#z; } };\nconst X = make(), Y = make();\nconst all = o => ['r', 'h', 'p', 'ps', 'up', 'or', 'opt', 'po', 'de'].map(k => t(() => X[k](o)));\nreturn [all(new X()), all(new Y()), all(null), all(5), X.s(X), X.hs(X), X.hs(Y), t(() => X.s(Y)), t(() => X.w(new Y(), 1)), new X().v];",
    },
    {
      name: "private_names_of_classes_made_in_loops",
      code: "const t = f => { try { return f(); } catch (e) { return e.name; } };\nconst out = [];\nfor (let i = 0; i < 3; i++) out.push(class { #v = i; static g(o) { return o.#v; } });\nconst nest = () => { class O { #m = 3; in() { return class { #k = 1; t(o) { return o.#m + this.#k; } }; } } const o = new O(); return new (o.in())().t(o); };\nreturn [t(() => out[1].g(new out[1]())), t(() => out[1].g(new out[2]())), nest()];",
    },
    {
      name: "private_methods_and_accessors_refuse_writes",
      code: "const t = f => { try { return f(); } catch (e) { return e.name + ': ' + e.message; } };\nclass C { #m() {} get #r() { return 1; } set #w(v) { this.k = v; } get #b() { return this.k; } set #b(v) { this.k = v * 2; } static #sm() { return 1; } a() { this.#m = 1; } b() { this.#r = 1; } c() { return this.#w; } d() { this.#w = 4; return this.k; } e() { this.#b = 4; this.#b += 1; return this.#b; } static f() { this.#sm = 1; } static g() { return this.#sm(); } h() { return this.#m.name; } i() { this.#m += 1; } j() { return this.#r++; } }\nconst c = new C();\nreturn [...'abcdehij'].map(k => t(() => c[k]())).concat([t(() => C.f()), t(() => C.g())]);",
    },
    {
      name: "private_fields_of_other_objects",
      code: "const t = f => { try { return f(); } catch (e) { return e.name; } };\nclass Base { constructor(o) { return o; } }\nclass S extends Base { #q = 1; static q(o) { return o.#q; } }\nclass M extends Base { #q() { return 2; } static q(o) { return o.#q(); } }\nclass F { #a = 1; #z() { return this.#a; } constructor() { Object.freeze(this); } inc() { this.#a++; return this.#z(); } }\nconst o = {}, list = [1], f = () => 1;\nnew S(o); new M(o); new S(list); new S(f);\nreturn [S.q(o), M.q(o), t(() => new S(o)), t(() => new M(o)), Object.keys(o), JSON.stringify({ ...o }), S.q(list), S.q(f), new F().inc()];",
    },
    {
      name: "private_method_is_looked_up_before_the_arguments",
      code: "const log = [];\nclass O { #m() { return 1; } t(o) { return o.#m(log.push('arg')); } *#g() { yield 1; yield 2; } all() { return [...this.#g()]; } #f = () => this; ok() { return this.#f() === this; } }\ntry { new O().t({}); } catch (e) { log.push(e.name); }\nreturn [log, new O().t(new O()), log, new O().all(), new O().ok()];",
    },
    {
      name: "key_order_after_defineProperty_shows_a_class_member",
      code: "class K { m() {} get k() { return 1; } g() {} static a() {} static b() {} static c() {} }\nObject.defineProperty(K.prototype, 'k', { enumerable: true });\nObject.defineProperty(K, 'c', { enumerable: true });\nObject.defineProperty(K, 'a', { enumerable: true });\nconst l = [];\nfor (const k in new K()) l.push(k);\nObject.defineProperty(K.prototype, 'k', { enumerable: false });\nreturn [Object.getOwnPropertyNames(K.prototype), Object.keys(K.prototype), l, Object.keys(K), Object.getOwnPropertyNames(K), ['m', 'g', 'constructor'].map(k => Object.getOwnPropertyDescriptor(K.prototype, k).enumerable), Object.getOwnPropertyDescriptor(K, 'b').enumerable];",
    },
    {
      name: "a_second_super_runs_for_another_object",
      code: "const seen = [];\nclass A { constructor(x) { this.x = x; seen.push(this); } }\nclass D extends A { constructor() { super(1); try { super(2); } catch (e) { this.e = e.name; } } }\nclass E extends A { constructor() { const f = () => super(3); f(); try { f(); } catch (e) { this.e = e.name; } } }\nclass F extends Error { constructor() { super('a'); try { super('b'); } catch (e) { this.e = e.name; } } }\nconst d = new D(), e = new E(), f = new F();\nreturn [d.x, d.e, e.x, e.e, f.message, f.e, seen.length, seen[0] === d, seen[1] === d, seen[1].x, seen[1] instanceof D, seen[2] === e];",
    },
    {
      name: "extends_a_function_whose_prototype_is_null_or_no_object",
      code: "const t = f => { try { return f(); } catch (e) { return e.name + ': ' + e.message; } };\nfunction F() { this.q = 1; }\nF.prototype = null;\nconst C = class extends F {};\nconst first = [Object.getPrototypeOf(C.prototype), Object.getPrototypeOf(C) === F, typeof C.prototype.toString, new C().q, typeof new C().toString];\nreturn [first, [5, undefined, 'x', true].map(p => { F.prototype = p; return t(() => class extends F {}); }), t(() => { class N extends null { static x = 1; } return [N.x, Object.getPrototypeOf(N.prototype)]; }), t(() => { class N extends null { constructor() {} } return new N(); }).split(':')[0]];",
    },
    {
      name: "instanceof_a_function_without_prototype",
      code: "const t = f => { try { return f(); } catch (e) { return e.name + ': ' + e.message; } };\nconst left = [[], new Map(), {}, () => 1, 5, 'a', null, new Date(), new Uint8Array(1), Promise.resolve(), /a/];\nconst right = [() => 1, Math.max, { f() {} }.f, async () => 1, JSON.parse, [].push, Array.isArray, function* () {}, function () {}.bind(null), Object, Boolean];\nreturn left.map(l => right.map(r => t(() => l instanceof r)));",
    },
    {
      name: "var_in_static_blocks_is_local_to_the_block",
      code: "const o = [];\nclass H { static a = o.push(1); static { var v = 1; o.push(v); } static b = o.push(3); static { var v; o.push(typeof v); } static { for (var i = 0; i < 2; i++); o.push(i); } static { o.push(typeof i, this === H); } }\nreturn [o, H.a, H.b];",
    },
    {
      name: "objects_that_inherit_from_built_in_prototypes",
      code: "const t = f => { try { return f(); } catch (e) { return e.name; } };\nconst types = { Date, Promise, WeakMap, WeakSet, Map, Set, RegExp, Array, Error, TypeError, Object, Number, String, Boolean, ArrayBuffer, DataView };\nconst out = Object.keys(types).map(n => { const c = types[n], o = Object.create(c.prototype); return [n, Object.getPrototypeOf(o) === c.prototype, o instanceof c, c.prototype.isPrototypeOf(o), o.constructor === c, o instanceof Object, Object.keys(o), o instanceof (c === Map ? Set : Map)]; });\nconst has = (c, k) => { const o = Object.create(c.prototype); return [typeof o[k], k in o, 'nope' in o, t(() => o[k]())]; };\nreturn [out, has(Date, 'getTime'), has(Map, 'get'), has(Set, 'add'), has(WeakMap, 'has'), has(Date, 'toISOString'), Object.prototype.toString.call(Object.create(Map.prototype)), Object.setPrototypeOf({}, Date.prototype) instanceof Date, { __proto__: Date.prototype } instanceof Date, Object.create(new Date(5)) instanceof Date];",
    },
    {
      name: "a_function_that_inherits_from_a_built_in_one",
      code: "function P() {}\nP.prototype = Object.create(Promise.prototype, { constructor: { value: P, writable: true, configurable: true } });\nP.prototype.x = () => 1;\nconst p = new P();\nfunction L() {}\nL.prototype = Object.create(Array.prototype);\nconst l = new L();\nl[0] = 4; l[1] = 5; l.length = 2;\nreturn [p instanceof P, p instanceof Promise, p.x(), p.constructor === P, l instanceof L, l instanceof Array, Array.isArray(l), l.map(x => x * 2), l.join('-'), typeof l.push];",
    },
    {
      name: "built_in_methods_are_not_confused_with_missing_ones",
      code: "function F() {}\nclass N { #p() {} }\nconst list = [new F(), Object.create(Date.prototype), new N(), Object.create(Number.prototype)];\nconst out = [];\nfor (let i = 0; i < 3; i++) for (const x of list) out.push(typeof x.getTime, 'getTime' in x, typeof x.toFixed, 'toFixed' in x);\nreturn out;",
    },
    {
      name: "toString_of_plain_objects_is_the_one_of_the_prototype",
      code: "return [({}).toString === Object.prototype.toString, new Map().toString === Object.prototype.toString, Promise.resolve().toString === Object.prototype.toString, new (class {})().toString === Object.prototype.toString, [].toString === Object.prototype.toString, ({}).toString.name, ({}).toString.length, Object.create(null).toString === undefined, String({}), `${new Map()}`, String([{}]), String(new (class { get [Symbol.toStringTag]() { return 'Q'; } })()), ({}).toString.call([]), ({}).toString.call(null)];",
    },
    {
      name: "additions_to_Object_prototype_reach_everything",
      code: "Object.prototype.zz = 1;\nObject.prototype.ff = function () { return this === null; };\nconst names = v => { const l = []; for (const k in v) l.push(k); return l; };\nconst values = [{}, [], () => 1, class {}, Math.max, new Map(), new Set(), new WeakMap(), Promise.resolve(), 'a', 5, true, Symbol('a'), 5n, /a/, new Date(), new Uint8Array(1), new Error('a'), new (class {})(), Object.create({ q: 1 }), Map.prototype, JSON];\ntry {\n  return [values.map(v => v.zz), values.map(v => v.ff()), values.map(v => /object|function/.test(typeof v) && 'zz' in v), values.map(names), Object.create(null).zz === undefined, names(Object.create(null)), names(null), names({ zz: 2 }), names(Object.defineProperty({}, 'zz', { value: 1 })), names(Object.prototype), Object.keys(Object.prototype), Object.keys({}), JSON.stringify({ a: 1 }), Reflect.has([], 'zz'), Object.prototype.propertyIsEnumerable('zz'), ({}).propertyIsEnumerable('zz')];\n} finally { delete Object.prototype.zz; delete Object.prototype.ff; }",
    },
    {
      name: "additions_to_other_built_in_prototypes_are_listed",
      code: "Array.prototype.last = function () { return this[this.length - 1]; };\nMap.prototype.q = 1;\nString.prototype.up = function () { return this + '!'; };\nconst names = v => { const l = []; for (const k in v) l.push(k); return l; };\nconst before = [names([1]), names({}), names(new Map()), names('a'), names(new Uint8Array(1)), [3, 4].last(), 'a'.up(), Object.keys(Array.prototype), names(Object.create(Array.prototype)), Object.getOwnPropertyDescriptor(Array.prototype, 'toSorted').enumerable];\ndelete Array.prototype.last; delete Map.prototype.q; delete String.prototype.up;\nreturn [before, names([1]), names('a'), typeof [].last];",
    },
    {
      name: "a_name_added_to_Object_prototype_later",
      code: "const seen = [];\nfor (let i = 0; i < 4; i++) { const o = {}; seen.push(o.late === undefined, [].late === undefined, 'late' in o); if (i === 1) Object.prototype.late = 7; if (i === 2) delete Object.prototype.late; }\nreturn seen;",
    },
    {
      name: "set_methods_check_the_receiver_and_the_other_set",
      code: "const t = f => { try { const r = f(); return r instanceof Set ? [...r] : r; } catch (e) { return e.name; } };\nconst methods = ['union', 'intersection', 'difference', 'symmetricDifference', 'isSubsetOf', 'isSupersetOf', 'isDisjointFrom'];\nconst others = [new Set([2, 3, 9]), new Set([1]), new Set([1, 2, 3, 4, 5, 6]), new Map([[3, 1], [1, 2]]), new Set(), [1, 2], new WeakSet(), null, 5, { has() {}, keys() {} }, { size: -2, has() {}, keys() {} }, { size: 1, keys() {} }, { size: 1, has() {} }, { size: 1, has() {}, keys() { return 1; } }, { size: Infinity, has: x => x % 2, keys: () => [7, 1][Symbol.iterator]() }, { size: '2', has: x => x === 1, keys() { return new Set([1, 8]).keys(); } }];\nconst receivers = [[1], new Map(), {}, Object.create(Set.prototype), undefined];\nreturn methods.map(m => [others.map(o => t(() => new Set([1, 2, 3, 3])[m](o))), receivers.map(r => t(() => Set.prototype[m].call(r, new Set())))]);",
    },
    {
      name: "set_methods_read_the_other_set_in_order",
      code: "const l = [];\nconst o = { get size() { l.push('size'); return { valueOf() { l.push('num'); return 1; } }; }, get has() { l.push('has'); return x => { l.push('h' + x); return true; }; }, get keys() { l.push('keys'); return () => { l.push('call'); let i = 0; return { get next() { l.push('next'); return () => ({ done: i > 2, value: i++ }); }, return() { l.push('ret'); return {}; } }; }; } };\nfor (const m of ['union', 'intersection', 'difference', 'symmetricDifference', 'isSubsetOf', 'isSupersetOf', 'isDisjointFrom']) { l.push(m); new Set([5, 6])[m](o); }\nnew Set([5]).isSupersetOf({ size: 1, has: () => true, keys: () => { let i = 5; return { next: () => ({ done: false, value: i++ }), return() { l.push('closed'); return {}; } }; } });\nreturn l;",
    },
    {
      name: "typed_array_with_checks_the_index",
      code: "const t = f => { try { return [...f()]; } catch (e) { return e.name + ': ' + e.message; } };\nconst a = new Uint8Array([1, 2, 3]);\nreturn [[0, -1, 1.7, -0.5, '2', NaN, undefined, 3, -4, Infinity, -Infinity].map(i => t(() => a.with(i, 300))), [...a], [1, 2].with(0.5, 9), [1, 2].with(-1, 9)];",
    },
    {
      name: "array_from_reads_and_maps_one_element_at_a_time",
      code: "const l = [];\nconst s = { get length() { l.push('len'); return 2; }, get 0() { l.push('g0'); return 5; }, get 1() { l.push('g1'); return 6; } };\nconst r = Array.from(s, (v, i) => { l.push('m' + i); return v * 2; });\nconst shrinks = [1, 2, 3, 4, 5], grows = [1, 2], late = { length: 2, 0: 'a' };\nreturn [l, r, Array.from(shrinks, () => { shrinks.pop(); return 1; }), Array.from(grows, x => { if (grows.length < 5) grows.push(x); return x; }), Array.from(late, (v, i) => { if (i === 0) late[1] = 'late'; return v; }), Array.from('héy', c => c + c), Array.from({ length: 3 }, (_, i) => i * i), Array.from(new Map([[1, 2]]), ([a, b]) => a + b), Array.from({ length: -1 }, x => x), Array.from([1, 2], function (x) { return x + this.k; }, { k: 5 }), [...Uint8Array.from([1, 2], function (x) { return x + this.k; }, { k: 5 })]];",
    },
    {
      name: "array_from_and_of_build_with_their_receiver",
      code: "const t = f => { try { return f(); } catch (e) { return e.name; } };\nfunction C(n) { this.n = n; this.a = arguments.length; }\nconst from = Array.from, of = Array.of;\nlet closed = 0;\nconst endless = { [Symbol.iterator]() { return { next() { return { value: 1, done: false }; }, return() { closed++; return {}; } }; } };\nclass Shut { constructor() { Object.preventExtensions(this); } }\nclass S { set length(v) { this.l = v; } }\nreturn [of.call(C, 1, 2), from.call(C, [1, 2]), from.call(C, { length: 1, 0: 4 }, x => x + 1), from.call(C, new Set([7])), from.call(C, []) instanceof C, from([1]), of(1), from.call({}, [2]), from.call(() => 1, [3]), from.call(Math.max, [3]), of.call(null, 4), Array.isArray(from.call(Array, [1])), from.call(S, [1]), t(() => of.call(Shut, 1)), t(() => from.call(Shut, endless)), closed, t(() => from([1], 5)), t(() => from(null))];",
    },
    {
      name: "object_methods_taken_to_a_typed_array",
      code: "const t = f => { try { return f(); } catch (e) { return e.name; } };\nconst a = new Int8Array(2);\nreturn ['toString', 'valueOf', 'hasOwnProperty', 'propertyIsEnumerable', 'isPrototypeOf'].map(m => t(() => ({})[m].call(a, 0) === a || ({})[m].call(a, 0))).concat(t(() => Map.prototype.get.call(a, 0)), t(() => ''.trim.call(a)), t(() => (5).toFixed.call(a, 1)));",
    },
    {
      name: "for_in_while_names_go_and_come_back",
      code: "const walk = (o, f) => { const l = []; for (const k in o) { l.push(k); f(o, k); } return l; };\nconst make = () => ({ a: 1, b: 2, c: 3, d: 4 });\nconst up = Object.create({ b: 5, z: 6 }, { a: { value: 1, enumerable: true, configurable: true }, b: { value: 2, enumerable: true, configurable: true } });\nreturn [walk(make(), (o, k) => { if (k === 'a') delete o.b; }), walk(make(), (o, k) => { if (k === 'b') { delete o.a; } }), walk(make(), (o, k) => { if (k === 'a') { delete o.b; o.b = 9; } }), walk(make(), (o, k) => { if (k === 'a') { delete o.c; o.e = 1; } }), walk(make(), o => { for (const k in o) delete o[k]; }), walk(make(), (o, k) => { o[k + k] = 1; }), walk(up, (o, k) => { delete o.b; }), walk(make(), (o, k) => { if (k === 'a') Object.defineProperty(o, 'b', { get() { return 1; } }); })];",
    },
  ],
};
