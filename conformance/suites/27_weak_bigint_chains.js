export default {
  id: "27_weak_bigint_chains",
  title: "Weak Collections, Long BigInts & Long Prototype Chains",
  spec: "ECMA-262 §7.1.14, §10.1.7, §14.7.5.9, §21.2.3, §24.3, §24.4",
  tests: [
    {
      name: "weak_map_methods",
      code: "const w = new WeakMap(), k = {}, f = () => 1;\nreturn [w.set(k, 1) === w, w.get(k), w.has(k), w.set(k, 2).get(k), w.has(f), w.get(f) === undefined, w.delete(k), w.delete(k), w.has(k), new WeakMap([[k, 3], [f, 4]]).get(f), new WeakMap(null).has(k)];",
    },
    {
      name: "weak_set_methods",
      code: "const s = new WeakSet(), k = [], f = () => 1;\nreturn [s.add(k) === s, s.add(k).has(k), s.has(f), s.delete(k), s.delete(k), s.has(k), new WeakSet([k, f]).has(f)];",
    },
    {
      name: "weak_keys_of_every_kind",
      code: "const keys = [{}, [], () => 1, class {}, new Map(), new Set(), new WeakMap(), new Date(0), /a/, new Uint8Array(2), new ArrayBuffer(2), Promise.resolve(1), new Error('x'), Array, Math.max, Symbol('a'), Symbol.iterator];\nconst w = new WeakMap(), s = new WeakSet();\nkeys.forEach((k, i) => { w.set(k, i); s.add(k); });\nreturn [keys.map(k => w.get(k)), keys.every(k => s.has(k))];",
    },
    {
      name: "weak_keys_that_are_refused",
      code: "const w = new WeakMap(), s = new WeakSet();\nconst t = f => { try { return f(); } catch (e) { return e.name + ': ' + e.message; } };\nconst bad = [1, 'a', true, null, undefined, NaN, 5n, Symbol.for('x')];\nreturn [bad.map(k => t(() => w.set(k, 1))), bad.map(k => t(() => s.add(k))), bad.map(k => [w.has(k), w.get(k) === undefined, w.delete(k), s.has(k), s.delete(k)]), t(() => new WeakMap([[1, 2]])), t(() => new WeakSet([1])), t(() => WeakMap()), t(() => new WeakMap([1]))];",
    },
    {
      name: "weak_tables_cannot_be_listed",
      code: "const w = new WeakMap([[{}, 1]]), s = new WeakSet([{}]);\nconst t = f => { try { return f(); } catch (e) { return e.name; } };\nreturn [['size', 'forEach', 'keys', 'values', 'entries', 'clear', Symbol.iterator].map(k => [k in w, w[k] === undefined, k in s, s[k] === undefined]), ['get', 'set', 'has', 'delete', 'add'].map(k => [k in w, k in s]), t(() => [...w]), t(() => { for (const x of s); }), t(() => new Map(w)), t(() => w.clear()), Object.keys(w), JSON.stringify([w, s])];",
    },
    {
      name: "weak_types",
      code: "const w = new WeakMap(), s = new WeakSet();\nreturn [Object.prototype.toString.call(w), String(s), typeof w, w instanceof WeakMap, w instanceof Map, w instanceof Object, s instanceof WeakSet, s instanceof Set, w.constructor === WeakMap, s.constructor.name, WeakMap.length, WeakSet.name, WeakMap.prototype === Map.prototype, WeakMap.prototype.get.call(w, {}) === undefined, typeof WeakSet.prototype.add];",
    },
    {
      name: "weak_entries_stay_while_their_keys_do",
      code: "const w = new WeakMap(), s = new WeakSet(), kept = [];\nfor (let i = 0; i < 30000; i++) { const k = { i }; w.set(k, { k, t: 'v' + i }); s.add(k); if (i % 300 === 0) kept.push(k); }\nreturn [kept.length, kept.every(k => w.get(k).k === k && w.get(k).t === 'v' + k.i && s.has(k))];",
    },
    {
      name: "weak_values_reached_through_other_weak_tables",
      code: "const a = new WeakMap(), b = new WeakMap(), head = {};\nlet k = head;\nfor (let i = 0; i < 20000; i++) { const n = { i }; (i % 2 ? a : b).set(k, n); k = n; }\nk = null;\nlet n = 0;\nfor (let x = head; x; x = a.get(x) || b.get(x)) n++;\nreturn n;",
    },
    {
      name: "bigint_texts_of_every_radix",
      code: "const t = f => { try { return String(f()); } catch (e) { return e.name; } };\nconst xs = [0n, 7n, -255n, 2n ** 64n, -(2n ** 95n), 3n ** 200n, (1n << 160n) - 1n];\nreturn [xs.map(x => [2, 3, 8, 10, 16, 32, 36].map(r => x.toString(r))), ['', ' ', '-0', '+7', '0x', '0xg', '-0x1', '0b102', '0b11', '0O17', '0XfF', '00012', '0x000', ' 12\\n', '1_0', '1n', '1.0', '+', '1e3'].map(s => [t(() => BigInt(s)), 5n > s, 0n == s, s < 1n])];",
    },
    {
      name: "bigint_long_values_compare_and_index",
      code: "const a = (1n << 5000n) - 1n, b = (1n << 5000n) - 2n, s = String(a), h = '0x' + a.toString(16);\nconst o = { [a]: 1 };\nreturn [a > b, a == b, a === b + 1n, a > s, a == s, a == h, b < h, s > b, -a < b, [b, a].indexOf(a), [b].includes(b), new Set([a, b + 1n]).size, new Map([[a, 1]]).get(b + 1n), o[s], o[b + 1n], a in o, `${a}` === s, a + '' === s, [a, b].sort()[0] === b, BigInt(h) === a, BigInt(s) === a, a > 1e300, a < Infinity, Number(a), String(2n ** 100000n).length];",
    },
    {
      name: "long_prototype_chains",
      code: "class A {}\nlet o = new A();\nfor (let i = 0; i < 300; i++) o = Object.create(o);\nObject.getPrototypeOf(o).x = 1;\nconst keys = [];\nfor (const k in o) keys.push(k);\nlet cyclic;\ntry { Object.setPrototypeOf(Object.getPrototypeOf(o), o); } catch (e) { cyclic = e.name; }\nreturn [o instanceof A, o instanceof Error, A.prototype.isPrototypeOf(o), ({}).isPrototypeOf(o), o.x, 'x' in o, o.y === undefined, keys, cyclic, Object.prototype.toString.call(o)];",
    },
    {
      name: "for_in_lists_inherited_names_once",
      code: "const p = { a: 1, b: 2, c: 3 }, o = Object.create(p, { d: { value: 1, enumerable: true } });\no.a = 5; o[2] = 1; o[1] = 1; p[1] = 1; p[0] = 1;\nconst keys = [];\nfor (const k in o) keys.push(k);\nreturn keys;",
    },
    {
      name: "weak_prototypes_and_receivers",
      code: "const t = f => { try { return f(); } catch (e) { return e.name; } };\nconst w = new WeakMap(), s = new WeakSet(), k = {};\nreturn [WeakMap, WeakSet].map(c => Object.getOwnPropertyNames(c.prototype).sort()).concat([w[Symbol.toStringTag], s[Symbol.toStringTag], Object.getPrototypeOf(w) === WeakMap.prototype, WeakSet.prototype.constructor === WeakSet, w.get === WeakMap.prototype.get, w.get === new Map().get, 'get' in w, 'size' in w, 'clear' in s, t(() => Map.prototype.get.call(w, k)), t(() => WeakMap.prototype.get.call(new Map(), k)), t(() => WeakSet.prototype.has.call(w, k)), t(() => WeakMap.prototype.set.call(s, k, 1)), t(() => Set.prototype.add.call(s, k)), WeakMap.prototype.set.call(w, k, 4) === w, w.get(k)]);",
    },
    {
      name: "prototypes_of_built_in_types",
      code: "return [[Map, Set, WeakMap, WeakSet, Promise, Symbol, BigInt, Date].map(c => Object.prototype.toString.call(c.prototype)), String(Map.prototype), String(WeakSet.prototype), [[Date, new Date()], [Promise, Promise.resolve()], [WeakMap, new WeakMap()], [Map, new Map()], [Map, new WeakMap()], [Boolean, true], [Array, []], [Object, new WeakSet()], [Date, {}]].map(([c, v]) => c.prototype.isPrototypeOf(v))];",
    },
  ],
};
