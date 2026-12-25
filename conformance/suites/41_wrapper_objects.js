// Objects made by `new String(x)`, `new Number(x)`, `new Boolean(x)` and `Object(x)`: what every operator, property
// function and built-in makes of them. And the methods of the prototypes of primitives.
const T = (name, code) => ({ name, strict: true, code });

const MAKE = `const N = (x) => new Number(x), S = (x) => new String(x), B = (x) => new Boolean(x), O = Object;
  const err = (f) => { try { return f(); } catch (e) { return [e.name, e.message]; } }, kind = (f) => { try { return f(); } catch (e) { return e.name; } };\n`;
const W = (name, code) => T(name, MAKE + code);

// Functions of two values that run hot with plain ones first, so that the fast paths meet the wrappers
const HOT = {
  arithmetic: "a + b;a - b;a * b;a / b;a % b;a ** b;a * b + a;(a + b) * a;a + 1 + b;-a;+a;~a",
  comparison: "a < b;a <= b;a > b;a >= b;a == b;a === b;a != b;a !== b;a === 0 ? 1 : a > 0 ? 2 : 3",
  bits: "a | b;a & b;a ^ b;a << b;a >> b;a >>> b;a | 0",
  logic: "typeof (a && b);typeof (a || b);typeof (a ?? b);!a;a ? 't' : 'f';[1, 2].filter(() => a).length",
  elements: "[10, 11, 12, 13, 14, 15][a];new Int32Array([5, 6, 7, 8, 9])[a];'abcdefgh'[a];({ 3: 'x', true: 'y', q: 'z' })[a];[1, 2, 3, 4, 5].at(a);'abcdefgh'.charCodeAt(a);'abcdefgh'.slice(b, a);'abcdefgh'.substring(a, b);'ab'.repeat(b);'ab'.padEnd(a, b)",
  numbers: "Math.max(a, b);Math.min(a, b);Math.floor(a);Math.sqrt(a);Math.abs(a);Math.imul(a, b);Number(a);isNaN(a);parseInt(a, 10);parseFloat(a);(2.345).toFixed(b);Number.isInteger(a)",
  texts: "`${a}|${b}`;String(a);'x'.concat(a, b);'a3b3'.indexOf(a);'a3b3'.split(a).length;'a3b3'.replace(a, b);[a, b].join();[a, b, 2].sort().join();JSON.stringify([a, { b }])",
};
const PAIRS = "[N(3), 2], [3, N(2)], [N(3), N(2)], [S('3'), 2], [3, S('2')], [S('3'), S('2')], [B(true), 2], [B(false), B(true)], [O(3n), 2n], [O(3n), 2], [O(Symbol.iterator), 1], [N(NaN), N(0)], [N(-0), 1], [S(''), S('')], [S('q'), 1]";

export default {
  id: "41_wrapper_objects",
  title: "Wrapper Objects",
  spec: "ECMA-262 §7.1.1, §7.1.18, §10.4.3, §20.3, §20.4, §21.1, §21.2, §22.1, §B.2.2",
  tests: [
    ...Object.entries(HOT).map(([name, list]) => W(`hot_${name}`, `
      const fs = [${list.split(";").map((x) => `(a, b) => ${x}`).join(", ")}], out = [];
      const show = (f, a, b) => { try { const r = f(a, b); return typeof r + ':' + (Object.is(r, -0) ? '-0' : String(r)); } catch (e) { return e.name; } };
      for (const f of fs) { for (let i = 0; i < 200; i++) show(f, 3, 2); out.push([${PAIRS}].map(([a, b]) => show(f, a, b)).join(' ')); }
      return out;`)),
    W("types", `
      const all = [S('a'), N(1), B(false), O(1n), O(Symbol.iterator)];
      return [all.map((w) => typeof w), all.map((w) => Object.prototype.toString.call(w)), all.map((w) => typeof w.valueOf()), all.map((w) => w ? 1 : 0), all.map((w) => w === w.valueOf() || w === O(w.valueOf())), all.map((w) => O(w) === w),
        all.map((w) => w.constructor.name), all.map((w, i) => w instanceof [String, Number, Boolean, BigInt, Symbol][i]), all.map((w) => w instanceof Object), all.map((w) => Object.getPrototypeOf(w) === w.constructor.prototype), Array.isArray(S('a'))];`),
    W("constructors", `
      return [[S().length, N(), B(), S(undefined), S(null), N(null), N('0x1f'), N(5n), B('0'), S([1, [2]]), new String().length, new Number() + 0, new Boolean() + 0].map(String), typeof String(S('q')), typeof Number(N(1)), typeof Boolean(B(false)), Boolean(B(false)), err(() => String(O(Symbol('q')))),
        err(() => new String(Symbol('q'))), err(() => new Number(Symbol('q'))), err(() => new Symbol()), err(() => new BigInt(1)), err(() => new Number({ valueOf() { throw new RangeError('no'); } }))];`),
    W("object_of_anything", `const f = () => 1, a = [1]; return [O(f) === f, O(a) === a, typeof O(null), typeof O(undefined), typeof new Object(1), new Object('ab').length, Object('ab')[1], new Object(a) === a, O(true) + 1];`),
    W("loose_equality", `
      const s = Symbol('s'), n = N(1), o = { valueOf() { return s; } };
      return [n == n, n == N(1), n == 1, 1 == n, S('a') == 'a', B(true) == '1', O(1n) == 1, 1n == O(1n), O(s) == s, s == O(s), O(Symbol('s')) == s, o == s, s != o, s == {}, s == 's', O(s) == null, kind(() => s == { valueOf() { throw new TypeError(); } }), [N(1)].includes(1), [n].indexOf(n), Object.is(n, 1)];`),
    W("switch_and_maps", `
      const f = (x) => { switch (x) { case 3: return 'three'; case '3': return 'text'; case true: return 'yes'; default: return 'none'; } }, n = N(3), m = new Map([[3, 'm'], [n, 'w']]);
      return [f(n), f(3), f(S('3')), f(B(true)), m.get(3), m.get(n), m.get(N(3)), new Set([n, N(3), 3]).size, new WeakSet([n]).has(n), Object.keys(Object.groupBy([1, 2], (x) => N(x)))];`),
    W("increments_and_loops", `
      let n = N(4), out = [n++, typeof n, n], s = S('5'), t = s; t += 1; out.push(typeof t, t, --s); let sum = 0; for (let i = 0; i < N(5); i++) sum += i; for (let i = N(2); i < 9; i += 2) sum += i; let c = 0; while (c < N(3)) c++; const o = { n: N(1) }; o.n++; o.n += N(2); return [...out, sum, c, o.n, typeof o.n];`),
    W("own_valueof_and_toprimitive", `
      const n = N(1); n.valueOf = () => 42; const s = S('a'); s.toString = () => 'own'; const p = N(1); p[Symbol.toPrimitive] = (hint) => hint; const q = O(Symbol('q')); return [n + 1, String(n), \`\${s}\`, s + '', s.length, +p, \`\${p}\`, p + '', JSON.stringify([n, s]), Number(n), kind(() => +q), kind(() => q + ''), q.toString()];`),
    W("text_elements", `
      const s = S('h\\u{1F600}y'); return [s.length, s[0], s[3], s['3'], s[4], s[-1], s['00'], s[1.5], s.at(-1), [...s], 0 in s, '3' in s, 4 in s, 'length' in s, Object.hasOwn(s, 0), Object.hasOwn(s, 9), s.hasOwnProperty('length'), s.propertyIsEnumerable(0), s.propertyIsEnumerable('length'), Object.prototype.hasOwnProperty.call('ab', 1)];`),
    W("text_keys", `
      const s = S('ab'); s.x = 1; s[7] = 'seven'; s[Symbol.for('q')] = 2; const seen = []; for (const k in s) seen.push(k); const from = Object.create(s); from.y = 1; const chain = []; for (const k in from) chain.push(k);
      return [Object.keys(s), Object.values(s), Object.entries(s), Object.getOwnPropertyNames(s), Reflect.ownKeys(s).length, seen, chain, { ...s }, Object.assign({}, s), Object.assign([], 'xy'), from[1], from.length, 1 in from, kind(() => { from[1] = 'q'; }), Object.keys(O(12)), Object.getOwnPropertyNames(O('')), (({ 0: a, length, ...rest }) => [a, length, rest])(s)];`),
    W("text_descriptors", `
      const s = S('ab'), d = Object.getOwnPropertyDescriptor; return [d(s, 0), d(s, '1'), d(s, 2), d(s, 'length'), d('ab', 0), Object.getOwnPropertyDescriptors(S('a')), d(N(1), 'length'), d(O(1n), 0)];`),
    W("text_is_read_only", `
      const s = S('ab'); return [() => { s[0] = 'x'; }, () => { s.length = 5; }, () => delete s[0], () => delete s.length, () => { s[2] = 'c'; return s[2]; }, () => delete s[2], () => Reflect.set(s, 0, 'x'), () => Reflect.deleteProperty(s, 1), () => Reflect.defineProperty(s, 0, { value: 'x' }), () => Reflect.defineProperty(s, 0, { value: 'a' }), () => Reflect.defineProperty(s, 0, { value: 'a', writable: false, enumerable: true, configurable: false }), () => Object.defineProperty(s, 'length', { value: 2 }) === s, () => Object.defineProperty(s, 1, { enumerable: false }), () => Object.assign(s, 'q'), () => String(s)].map(kind);`),
    W("levels", `
      const s = S('ab'), n = N(1); n.a = 1; Object.freeze(n); const c = Object.preventExtensions(S('ab')), e = Object.seal(S('')); return [Object.isFrozen(s), Object.isFrozen(c), Object.isFrozen(e), Object.isFrozen(Object.freeze(s)), kind(() => { n.a = 2; }), kind(() => { n.b = 2; }), kind(() => { s.x = 1; }), n + 1, s[1], Object.isExtensible(N(1)), Object.isSealed(n)];`),
    W("own_properties", `
      const n = N(5); n.x = { y: 1 }; Object.defineProperty(n, 'g', { get() { return this + 1; }, configurable: true }); n.m = function () { return [typeof this, this === n]; }; const out = [n.x.y, n.g, n.m(), Object.keys(n), JSON.stringify({ n }), delete n.x, n.x, delete n.g, n + 0]; n.toFixed = 7; return [...out, n.toFixed, kind(() => n.toFixed(1)), N(5).toFixed(1)];`),
    W("text_methods", `
      const s = S(' aBc '); return [s.trim(), s.toUpperCase(), s.charAt(1), s.charCodeAt(1), s.codePointAt(1), s.indexOf(S('B')), s.includes(S('Bc')), s.startsWith(S(' a')), s.split(S('B')), s.slice(N(1), N(3)), s.replace(S('a'), S('$&x')), s.replaceAll('B', S('-')), s.concat(S('q'), N(1)), s.padStart(N(8), S('*')), s.localeCompare(S(' aBc ')), s.normalize(S('NFC')), s.repeat(N(2)), S('b,a').split(',', N(1)), s.toString() === s.valueOf(), S('x').at(N(0))];`),
    W("regular_expressions", `
      const s = S('a1b22'); return [/\\d+/g.test(s), /(\\d)+/.exec(s), s.match(/\\d+/g), [...s.matchAll(/\\d/g)].map((m) => m[0]), s.search(/b/), s.replace(/\\d/g, (m) => S(m + m)), s.split(/\\d/), new RegExp(S('b.')).source, new RegExp('B', S('i')).test(s), 'a1'.match(S('1')).index, 'abc'.search(S('c'))];`),
    W("number_and_other_methods", `
      return [N(255).toString(16), N(255).toString(N(2)), N(1.255).toFixed(N(1)), N(1.5).toExponential(), N(1234.5).toPrecision(2), N(1234.5).toLocaleString(), B(true).toString(), O(255n).toString(16), O(5n).toLocaleString(), O(Symbol('d')).description, O(Symbol('d')).toString(), N(7).valueOf(), typeof O(5n).valueOf(), O(Symbol.iterator)[Symbol.toPrimitive]() === Symbol.iterator];`),
    W("borrowed_methods", `
      const P = [String, Number, Boolean, Symbol, BigInt].map((C) => C.prototype), of = [S('a'), N(1), B(true), O(Symbol.iterator), O(1n)];
      return [P.map((p) => of.map((w) => { try { return typeof p.valueOf.call(w); } catch (e) { return e.message; } })), P.map((p) => of.map((w) => kind(() => String(p.toString.call(w))))), err(() => Number.prototype.toFixed.call(S('1'), 1)), String.prototype.trim.call(N(5)), String.prototype.at.call(O(12n), 1), err(() => String.prototype.trim.call(O(Symbol('x')))), err(() => Boolean.prototype.toString.call({})), err(() => Symbol.prototype[Symbol.toPrimitive].call(1))];`),
    W("prototypes_are_wrappers", `
      return [String.prototype.length, String.prototype + '|', Number.prototype + 1, Boolean.prototype.valueOf(), Number.prototype.toFixed(2), [String, Number, Boolean, Symbol, BigInt].map((C) => Object.prototype.toString.call(C.prototype)), err(() => Symbol.prototype.valueOf()), err(() => BigInt.prototype.toString()), err(() => Symbol.prototype.description), String.prototype == '', Number.prototype == 0, JSON.stringify([String.prototype, Number.prototype, Boolean.prototype]), 'length' in String.prototype, Object.keys(String.prototype)];`),
    W("extended_prototypes", `
      String.prototype.me = function () { return [typeof this, this.length]; }; Number.prototype.twice = function () { return this * 2; }; Object.defineProperty(String.prototype, 'arrow', { value: () => typeof this, configurable: true });
      try { return [S('ab').me(), 'ab'.me(), N(4).twice(), (4).twice(), String.prototype.me.call(S('q')), S('ab').hasOwnProperty('me')]; } finally { delete String.prototype.me; delete Number.prototype.twice; delete String.prototype.arrow; }`),
    W("json", `
      const s = S('a'), n = N(1); s.extra = 1; n.toJSON = () => 'json';
      return [JSON.stringify([s, N(2), B(false), O(Symbol('q')), N(NaN)]), JSON.stringify(n), JSON.stringify(S('top')), JSON.stringify({ a: { b: 1 } }, null, N(1)), JSON.stringify({ a: 1 }, null, S('--')), JSON.stringify({ a: 1, b: 2, 3: 3 }, [S('a'), N(3)]), err(() => JSON.stringify(O(1n))), JSON.stringify({ a: 1 }, (k, v) => k ? N(v + 1) : v), JSON.parse(S('[1]')), JSON.stringify({ s: S('\\n"') })];`),
    W("scripts_that_run_while_values_convert", `
      const churn = () => { const a = []; for (let i = 0; i < 40; i++) a.push('x' + i, { i }); }, L = (x) => { const s = S(x); s.toString = () => { churn(); return x + '!'; }; return s; };
      const list = [L('a'), L('b'), 'a!', L('c')]; list[0].toString = () => { list.length = 0; churn(); return 'a!'; }; const o = { 'a!': 1, 'b!': 2, 'c!': 3 };
      return [JSON.stringify(o, [L('a'), L('b'), 'a!']), JSON.stringify(o, list), JSON.stringify({ a: { b: 1 } }, null, L('-')), JSON.stringify([L('v'), { x: L('w') }], (k, v) => { churn(); return v; }), JSON.stringify(Object.assign(5, { get a() { churn(); return 'A' + 1; } }, { get b() { churn(); return ['b' + 2]; } })),
        [L('a'), L('b')].join(L('+')), 'a!b!'.replace(L('a'), L('z')), 'a!b!'.split(L('a')), 'a'.anchor(L('n')), 'abcabc'.indexOf({ toString() { return 'b' + 'c'; } }, { valueOf() { churn(); return 2; } }), structuredClone([L('q'), O('c' + 1)]).join()];`),
    W("structured_clone", `
      const s = S('ab'); s.x = 1; const twice = { a: s, b: s, n: N(-0), t: B(true), g: O(5n) }, c = structuredClone(twice);
      return [typeof c.a, c.a === c.b, c.a === s, c.a + '', c.a.x, c.a.length, Object.is(c.n.valueOf(), -0), c.t.valueOf(), typeof c.g.valueOf(), c.n instanceof Number, kind(() => structuredClone(O(Symbol('q')))) !== undefined, structuredClone(S('q')) === structuredClone(S('q'))];`),
    W("collections_of_characters", `
      const s = S('abc'); return [Array.from(s), Array.from(N(3)), Array.of(...s), Array.prototype.map.call(s, (c) => c + c), Array.prototype.join.call(s, '-'), Array.prototype.slice.call(s, 1), Array.prototype.includes.call(s, 'b'), kind(() => Array.prototype.push.call(S('ab'), 'c')), new Set(s).size, Math.max(...S('123')), [].concat(s).length, new Array(N(3)).length, [[N(1)], s].flat().length, Object.fromEntries([S('kv')]), new Map([S('ab')]).get('a'), kind(() => new Map([N(1)])), Reflect.apply(String.prototype.at, s, [1]), kind(() => [...N(1)]), Math.max.apply(null, S('42'))];`),
    W("keys_dates_and_arrays", `
      const o = { [S('k')]: 1, [N(2)]: 2 }; o[B(true)] = 3; const key = O(Symbol('own')); o[key] = 4; const a = [1, 2, 3]; a[N(1)] = 'x'; return [Object.keys(o), o[key.valueOf()], o[S('k')], a, a[S('length')], new Date(N(5)).getTime(), new Date(S('2020-01-01')).getTime(), new Date(2020, N(1)).getMonth(), new Uint8Array([N(1), S('2')])[1], new Float64Array(2).fill(N(3))[1], [3, 1, 2].sort((x, y) => N(x - y)), [1, 2, 3].find((x) => B(false)), Symbol(S('q')).description, Symbol.for(S('q')) === Symbol.for('q')];`),
    W("errors_and_throwing", `
      const out = []; try { throw N(5); } catch (e) { out.push(typeof e, e + 1); } out.push(new Error(S('m')).message, err(() => N(1).x.y), err(() => N(1)()), kind(() => null[S('q')]), kind(() => { throw S('w'); })); class A { constructor() { return N(3); } } out.push(new A() + 1, typeof new A()); return out;`),
    W("prototype_chains", `
      const p = Object.create(N(5)), q = Object.setPrototypeOf(N(1), { z: 1 }), s = Object.setPrototypeOf(S('ab'), null); class L { get [Symbol.toStringTag]() { return 'L'; } } return [err(() => p + 1), p instanceof Number, q.z, kind(() => q + 1), Number.prototype.valueOf.call(q), Object.keys(s), s.length, s[1], s.trim, Object.prototype.toString.call(Object.setPrototypeOf(N(1), L.prototype)), Object.prototype.toString.call(q), Object.getPrototypeOf(Object.getPrototypeOf(N(1))) === Object.prototype];`),
    W("primitive_this_stays_primitive", `
      const f = function () { return typeof this; }; const o = { __proto__: { get t() { return typeof this; } } }; return [f.call('a'), f.call(1), f.call(S('a')), f.apply(O(1n)), [1].map(f, 'a'), Reflect.apply(f, 5, []), Object.prototype.valueOf.call('a') + 'b', typeof Object.prototype.valueOf.call(1), Reflect.get(o, 't', S('q'))];`),
    W("reflection", `
      return [Reflect.construct(Number, ['5']) + 1, typeof Reflect.construct(String, ['a']), Reflect.construct(String, ['abc']).length, Reflect.getPrototypeOf(N(1)) === Number.prototype, Reflect.has(S('a'), 0), Reflect.get(S('ab'), 1), Reflect.get(S('ab'), 'length'), Reflect.ownKeys(S('ab')), Reflect.isExtensible(S('a')), Reflect.construct(Object, [1]) + 1];`),
    T("well_formed", `return ['ab'.isWellFormed(), 'a\\u{1F600}'.toWellFormed(), ''.isWellFormed(), String.prototype.isWellFormed.call(12), String.prototype.toWellFormed.call(12), String.prototype.isWellFormed.length];`),
    T("html_methods", `
      const names = ['anchor', 'big', 'blink', 'bold', 'fixed', 'fontcolor', 'fontsize', 'italics', 'link', 'small', 'strike', 'sub', 'sup'], p = String.prototype;
      return names.map((n) => { const out = ['a<b'[n]('x"y"'), 'q'[n](), p[n].call(12), p[n].length, p[n].name]; try { p[n].call(null); } catch (e) { out.push(e.message); } return out; });`),
    W("order_of_conversions", `
      const text = { toString() { throw new Error('text'); } }, place = { valueOf() { throw new Error('place'); } };
      return ['indexOf', 'lastIndexOf', 'includes', 'startsWith', 'endsWith'].flatMap((m) => [err(() => 'abc'[m](text, place)), err(() => 'abc'[m]('a', place)), 'abcabc'[m]({ toString() { return 'bc'; } }, { valueOf() { return 2; } })]).concat([err(() => 'a'.includes(/a/, place))]);`),
    W("radix_of_a_bigint", `return [kind(() => 5n.toString(Symbol())), kind(() => 5n.toString(2n)), err(() => 5n.toString({})), 5n.toString({ valueOf() { return 2; } }), 5n.toString([2]), 5n.toString(N(2)), 5n.toString('2'), err(() => 5n.toString(null))];`),
  ],
};
