// Own properties on every kind of object value: typed arrays, tables, promises, regular expressions, native
// functions and the rest. They behave like those of plain objects and hide what the type has built in.
const T = (name, code) => ({ name, strict: true, code });
const A = (name, code) => ({ name, strict: true, async: true, code });
const KINDS = `const kinds = {
  f32: () => new Float32Array([1, 2]), u8: () => new Uint8Array(2), i8: () => new Int8Array(2), part: () => new Float64Array(4).subarray(1, 3),
  map: () => new Map([[1, 2]]), set: () => new Set([1]), weakMap: () => new WeakMap(), weakSet: () => new WeakSet(), regex: () => /a/g, promise: () => Promise.resolve(1),
  buffer: () => new ArrayBuffer(8), view: () => new DataView(new ArrayBuffer(8)), date: () => new Date(0), error: () => new TypeError('m'),
  generator: () => (function* () { yield 1; })(), iterator: () => [1][Symbol.iterator](), entries: () => new Map([[1, 2]]).entries(), helper: () => [1].values().map(x => x),
  bound: () => (function f(a, b) {}).bind(null, 1), arrow: () => () => 1, resolver: () => { let r; new Promise(f => { r = f; }); return r; }, array: () => [1, 2],
};
const run = f => { try { return f(); } catch (e) { return 'threw ' + e.name; } };
const all = f => Object.keys(kinds).map(k => k + ': ' + run(() => f(kinds[k](), k)));
const desc = (o, k) => { const d = Object.getOwnPropertyDescriptor(o, k); return d ? Object.keys(d).map(x => x + '=' + (typeof d[x] === 'function' ? 'f' : String(d[x]))).join() : 'none'; };`;

export default {
  id: "33_own_properties",
  title: "Own Properties on Every Kind of Object",
  spec: "ECMA-262 §10.1, §10.4.5, §20.1.2, §28.1",
  tests: [
    T("assign_read_in_delete", `${KINDS}
      return all(o => { o.foo = 5; o.foo += 1; o.n ??= 2; const { foo, ...rest } = o; const r = [o.foo, foo, 'foo' in o, Object.hasOwn(o, 'foo'), o.hasOwnProperty('n'), desc(o, 'foo'), delete o.foo, 'foo' in o, o.foo, o.n, o.gone?.(), rest.n]; return r.join('|'); });`),
    T("define_and_accessors", `${KINDS}
      return all(o => { let z = 0; Object.defineProperty(o, 'a', { value: 1 }); Object.defineProperty(o, 'b', { get() { return this === o ? 7 : 8; }, set(v) { z = v; }, enumerable: true, configurable: true }); o.b = 3;
        return [o.a, o.b, z, desc(o, 'a'), desc(o, 'b'), run(() => { o.a = 2; }), run(() => { delete o.a; }), run(() => { Object.defineProperty(o, 'a', { value: 2 }); }), o.propertyIsEnumerable('a'), o.propertyIsEnumerable('b'), delete o.b, o.b].join('|'); });`),
    T("listing_and_copying", `${KINDS}
      return all((o, k) => { const s = Symbol('s'); o.b = 1; o.a = 2; o[s] = 3; Object.defineProperty(o, 'hidden', { value: 4 }); const seen = []; for (const x in o) seen.push(x);
        return [Object.keys(o), seen, Object.values(o).length, JSON.stringify(Object.entries(o)), JSON.stringify({ ...o }), JSON.stringify(Object.assign({}, o)), Object.assign({}, o)[s], Object.getOwnPropertySymbols(o).length, Object.getOwnPropertyNames(o).includes('hidden'), Object.keys(Object.getOwnPropertyDescriptors(o)).includes('hidden')].join('|'); });`),
    T("names_that_look_like_numbers", `${KINDS}
      return all(o => { if (Array.isArray(o)) return 'other test'; o[7] = 5; o['-0'] = 1; o['1.5'] = 2; o[-1] = 4; o[3] = () => 1; return [o[7], o['7'], o['-0'], o['1.5'], o[-1], typeof o[3], 7 in o, '-0' in o, Object.keys(o)].join('|'); });`),
    T("freeze_seal_and_prevent_extensions", `${KINDS}
      return all((o, k) => { if (ArrayBuffer.isView(o) && k !== 'view') { o.x = 1; return [run(() => Object.freeze(o)), run(() => Object.seal(o)), Object.isFrozen(Object.freeze(new Uint8Array(0)))].join('|'); }
        o.x = 1; const p = kinds[k](); p.y = 1; Object.seal(p); Object.freeze(o);
        return [o.x, Object.isFrozen(o), Object.isSealed(o), Object.isExtensible(o), run(() => { o.x = 2; }), run(() => { o.z = 2; }), run(() => { delete o.x; }), run(() => { Object.defineProperty(o, 'z', { value: 1 }); }), o.x, o.z, Object.isFrozen(p), Object.isSealed(p), p.y = 3, run(() => { delete p.y; }), p.y].join('|'); });`),
    T("not_extensible_only", `${KINDS}
      return all((o, k) => { const before = Object.isExtensible(o); o.x = 1; Object.preventExtensions(o); return [before, Object.isExtensible(o), Object.isFrozen(o), o.x = 2, run(() => { o.y = 1; }), delete o.x, o.x, Reflect.set(o, 'q', 1), Reflect.defineProperty(o, 'q', { value: 1 })].join('|'); });`),
    T("reflect", `${KINDS}
      return all(o => { const s = Symbol('s'); return [Reflect.set(o, 'a', 1), Reflect.get(o, 'a'), Reflect.has(o, 'a'), Reflect.defineProperty(o, 'b', { value: 2 }), Reflect.set(o, 'b', 3), Reflect.deleteProperty(o, 'b'), Reflect.deleteProperty(o, 'a'), Reflect.has(o, 'a'), Reflect.set(o, s, 1), o[s], Reflect.ownKeys(o).includes(s)].join('|'); });`),
    T("own_functions_hide_built_in_methods", `${KINDS}
      const names = ['set', 'get', 'has', 'add', 'then', 'exec', 'next', 'call', 'toString', 'valueOf', 'slice', 'getTime', 'hasOwnProperty', 'getUint8', 'map', 'forEach', 'constructor'];
      return all(o => names.map(m => { Object.defineProperty(o, m, { value: function (x) { return m + (this === o) + x; }, configurable: true, writable: true }); const r = o[m](1) + o[m](...[2]) + o[m]?.(3); delete o[m]; return r; }).join());`),
    T("assigned_functions_hide_built_in_methods", `${KINDS}
      return all((o, k) => ['set', 'get', 'has', 'then', 'exec', 'next', 'call', 'slice', 'getTime', 'size', 'source', 'flags', 'length'].map(m => { if (m === 'length' && (k === 'array')) return ''; return run(() => { o[m] = x => m + x; return o[m](1); }); }).join());`),
    T("what_the_type_answers_cannot_be_assigned", `const run = f => { try { f(); return 'ok'; } catch (e) { return e.name + ': ' + e.message; } }; const m = new Map([[1, 1]]), s = new Set(), t = new Uint8Array(3), r = /a/gi;
      return [run(() => { m.size = 1; }), run(() => { s.size = 1; }), run(() => { t.length = 1; }), run(() => { t.byteLength = 1; }), run(() => { t.byteOffset = 1; }), run(() => { t.buffer = 1; }), run(() => { r.source = 1; }), run(() => { r.flags = 1; }), run(() => { r.global = 1; }), m.size, t.length, r.flags,
        run(() => { new WeakMap().size = 1; }), new WeakMap().length, Promise.resolve().byteLength];`),
    T("defined_over_what_the_type_answers", `const m = new Map([[1, 1]]), t = new Float32Array(3), u = new Uint8Array(4), r = /a/g; Object.defineProperty(m, 'size', { value: 'S' }); Object.defineProperty(t, 'length', { get: () => 'L', configurable: true }); Object.defineProperty(u, 'length', { value: 9 }); Object.defineProperty(r, 'source', { value: 'X' });
      const out = []; for (let i = 0; i < 3; i++) out.push(m.size, t.length, u.length, r.source); delete t.length; let n = 0; for (const x of u) n++; return [...out, t.length, n, [...m].length, u.fill(1).join(), String(r).length];`),
    T("in_hot_loops", `const view = new Float32Array(8), plain = new Float32Array(8), m = new Map(), n = new Map(), s = new Set(); view.set = function (i, v) { this[i] = v * 2; return i; }; m.get = k => 'own ' + k; m.set(1, 2); n.set(1, 3); s.has = () => 'own'; s.add(4);
      const out = []; for (let i = 0; i < 40; i++) { view.set(i % 8, i); plain.set([i], i % 8); if (i > 37) out.push(m.get(1), n.get(1), s.has(4), s.size, view.length); }
      n.get = () => 'late'; for (let i = 0; i < 2; i++) out.push(n.get(1), m.has(1)); delete n.get; out.push(n.get(1)); return [out, [...view], [...plain]];`),
    T("json_and_conversion_hooks", `${KINDS}
      return [all(o => { o.b = 1; o.f = () => 1; o.u = undefined; return JSON.stringify(o) + JSON.stringify({ o }) + JSON.stringify(o, ['b']); }), all(o => { o.toJSON = function (k) { return [this === o, k]; }; return JSON.stringify([o]); }),
        all(o => { o.toString = () => 'text'; o.valueOf = () => 42; return [\`\${o}\`, o + '', o * 1, String(o), [o].join(), o > 41, { text: 1 }[o]].join('|'); }), all((o, k) => { if (k === 'date') return ''; o[Symbol.toPrimitive] = h => h; return [\`\${o}\`, o + '', o == 'default'].join('|'); })];`),
    T("own_iterators_and_tags", `${KINDS}
      return [all(o => { o[Symbol.iterator] = function* () { yield 9; yield 8; }; const r = []; for (const x of o) r.push(x); const [a, ...b] = o; return [[...o], Array.from(o), r, a, b, Math.max(...o), new Set(o).size].join('|'); }),
        ['regex', 'date', 'error', 'array', 'arrow'].map(k => { const o = kinds[k](); o[Symbol.toStringTag] = 'Tag'; return Object.prototype.toString.call(o); })];`),
    T("identity_and_references", `${KINDS}
      return all(o => { o.self = o; o.list = [o]; const m = new Map([[o, 1]]), w = new WeakMap([[o, 2]]); return [o.self.self === o, o.list[0] === o, m.get(o.self), w.get(o.list[0]), new Set([o, o.self]).size].join(); });`),
    T("functions_of_the_engine", `const f = [].push, g = Math.imul; f.note = 'n'; g.count = 1; Uint8Array.mine = 2; const o = { ...g }; Object.defineProperty(Set, 'hidden', { value: 3, configurable: true });
      const r = [[].push.note, f.note, 'note' in f, Object.keys(f), g.count, g(3, 4), o, Uint8Array.mine, Object.keys(Uint8Array), Set.hidden, Object.keys(Set), [1].concat.note, Number.isNaN(NaN)]; const old = Number.isNaN; Number.isNaN = x => 'own ' + x; for (let i = 0; i < 3; i++) r.push(Number.isNaN(i)); Number.isNaN = old; r.push(Number.isNaN(NaN));
      for (const w of [() => { Uint8Array.prototype = 1; }, () => { Number.MAX_VALUE = 1; }, () => { g.name = 'x'; }, () => { g.length = 1; }]) { try { w(); r.push('ok'); } catch (e) { r.push(e.name); } } delete f.note; delete g.count; delete Uint8Array.mine; r.push(f.note, delete Set.hidden); return r;`),
    T("private_members_on_returned_objects", `class Give { constructor(o) { return o; } } class P extends Give { #x = 1; static has(o) { return #x in o; } static bump(o) { return ++o.#x; } #m() { return this.#x * 10; } static m(o) { return o.#m(); } pub = 'p'; }
      return [new Map(), new Uint8Array(2), /a/, Promise.resolve(), new WeakSet(), Math.max, new Date(0)].map(o => { const before = P.has(o); new P(o); let twice; try { new P(o); } catch (e) { twice = e.name; } return [before, P.has(o), P.bump(o), P.m(o), o.pub, twice, Object.keys(o)]; });`),
    T("super_assignment_on_returned_objects", `class Give { constructor(o) { return o; } } class S extends Give { constructor(o) { super(o); super.k = 5; } } return [new Map(), new Float32Array(1), /a/].map(o => { new S(o); return [o.k, Object.keys(o)]; });`),
    T("an_own_exec_answers_test", `const r = /a/; const log = []; r.exec = function (s) { log.push(this === r, s); return s === 'yes' ? [] : null; }; const out = [r.test('yes'), r.test(1), r.exec('yes')]; r.exec = () => 1; try { r.test('a'); } catch (e) { out.push(e.name); } r.exec = 5; out.push(r.test('a')); delete r.exec; out.push(r.test('b'), 'cab'.replace(r, 'x')); return [out, log];`),
    T("primitives_take_none", `return [1, 's', true, 1n, Symbol('z')].map(p => { const r = []; for (const f of [() => { p.foo = 1; }, () => Object.defineProperty(p, 'foo', { value: 1 }), () => Reflect.set(p, 'a', 1)]) { try { f(); r.push('ok'); } catch (e) { r.push(e.name); } } r.push(p.foo, Object.isFrozen(p)); return r; });`),
    T("copies_do_not_take_them_along", `const t = new Uint8Array([1, 2]), m = new Map([[1, 2]]); t.x = 1; m.x = 1; return [t.slice().x, t.subarray(0).x, new Uint8Array(t).x, new Map(m).x, t.map(x => x).x, t.slice(), t.x, m.x];`),
    A("own_then_of_a_promise", `const log = []; const p = Promise.resolve('inner'); p.then = function (f, r) { log.push(this === p); return Promise.prototype.then.call(this, v => f(v + '!'), r); };
      const out = [await p, await Promise.all([p, 1]), await new Promise(r => r(p)), await (async () => p)(), Promise.resolve(p) === p, await Promise.race([p]), (await Promise.allSettled([p]))[0].value];
      const q = Promise.reject(new Error('no')); q.catch(() => {}); q.then = (f, r) => { log.push('own'); return 'given'; }; out.push(q.catch(() => 1)); delete q.then; out.push(await q.catch(e => e.message)); return [out, log];`),
    A("resolve_functions_keep_theirs", `let res; const p = new Promise(r => { res = r; }); res.tag = 'r'; res.p = p; const same = res; res(4); return [same.tag, await same.p, Object.keys(res), res.name, res.length];`),
  ],
};
