// The functions of the library that are written in JavaScript, on objects whose own properties hide what they use,
// and in programs that replaced built-ins; own properties on these functions.
const T = (name, code) => ({ name, strict: true, code });

export default {
  id: "38_library_and_own_properties",
  title: "Library Functions, Replaced Built-ins and Own Properties",
  spec: "ECMA-262 §23.1.3, §23.2.3, §24.2.4, HTML §2.7",
  tests: [
    T("set_methods_do_not_see_own_properties_of_the_receiver", `
      const s = new Set([1, 2, 3]); s.has = () => false; s[Symbol.iterator] = function* () { yield 7; }; Object.defineProperty(s, 'size', { value: 0 });
      const of = (...a) => new Set(a);
      return [[...s.union(of(4))], [...s.intersection(of(1, 9))], [...s.intersection(of(1, 2, 9, 8))], [...s.difference(of(1))], [...s.symmetricDifference(of(1))],
        s.isSubsetOf(of(1)), s.isSubsetOf(of(1, 2, 3, 4)), s.isSupersetOf(of(1)), s.isDisjointFrom(of(7)), s.isDisjointFrom(of(3))];`),
    T("set_methods_use_what_the_other_set_shows", `
      const log = [], o = new Set([1, 2]); o.has = (v) => { log.push(v); return v === 3; }; o.keys = function () { log.push('keys'); return { next() { log.push('next'); return { value: 3, done: false }; }, return() { log.push('return'); return {}; } }; };
      const s = new Set([1, 2, 3]);
      return [[...new Set([3]).intersection(o)], s.isSupersetOf({ size: 1, has() {}, keys: () => [1, 5].values() }), s.isDisjointFrom(o), log];`),
    T("set_methods_see_what_a_callback_adds", `
      const s = new Set([1]); const o = { size: 9, has(v) { if (v < 4) s.add(v + 1); return v % 2 === 1; }, keys() {} };
      return [[...s.intersection(o)], [...s]];`),
    T("array_methods_do_not_see_own_properties_of_the_receiver", `
      const a = [3, 1, 2]; for (const k of ['slice', 'sort', 'reverse', 'splice']) a[k] = () => 5; a[Symbol.iterator] = 1;
      return [a.toSorted(), a.toReversed(), a.with(0, 9), a.toSpliced(0, 1), a.toSorted === [].toSorted];`),
    T("typed_array_methods_do_not_see_own_properties_of_the_receiver", `
      const a = new Uint8Array([3, 1, 2]); a.slice = () => 5; Object.defineProperty(a, 'length', { value: 1 });
      const list = (t) => { const out = []; for (let i = 0; i < 3; i++) out.push(t[i]); return out; };
      return [list(a.toSorted()), list(a.toReversed()), list(a.with(2, 9)), Object.keys(a.toSorted())];`),
    T("structured_clone_reads_what_an_object_holds", `
      const m = new Map([[1, { a: 2 }]]); m.x = 1; m[Symbol.iterator] = () => 1; const s = new Set([4]); s[Symbol.iterator] = 1; s.forEach = 1;
      const list = [1, [2]]; list.x = { y: 1 }; list[Symbol.iterator] = function* () { yield 9; };
      const d = new Date(5); d.getTime = () => 9; const u = new Uint8Array([5, 6]); u.slice = () => 9; u.q = 1; const b = new ArrayBuffer(3); b.slice = 1;
      const r = /a+/gi; Object.defineProperty(r, 'flags', { value: 'zz' });
      const c = structuredClone({ m, s, list, d, u, b, r });
      return [c.m.size, c.m.x, c.m.get(1).a, [...c.s], c.list.length, c.list.x.y, Array.isArray(c.list), [...c.list], +c.d, [...c.u], c.u.q, c.b.byteLength, String(c.r), c.list !== list];`),
    T("library_functions_take_own_properties", `
      const f = [].toSorted; f.note = { a: 1 }; Array.prototype.toSorted.more = 2; structuredClone.x = 1; Uint8Array.from.k = 5; Object.groupBy.tag = 'g'; Object.freeze(Map.groupBy); let m; try { Map.groupBy.x = 1; } catch (e) { m = e.name; }
      const desc = (o, k) => { const d = Object.getOwnPropertyDescriptor(o, k); return [typeof d.value, d.writable, d.enumerable, d.configurable]; };
      return [[].toSorted.note.a, [].toSorted.more, Object.keys(f), f.name, f.length, structuredClone.x, Float32Array.from.k, Object.keys(Uint8Array), Uint8Array.hasOwnProperty('from'), 'from' in Uint8Array, Object.groupBy.tag, m,
        desc(Array.prototype, 'toSorted'), desc(Object, 'groupBy'), desc(f, 'name'), delete f.note, 'note' in f];`),
    T("library_functions_can_be_replaced", `
      const out = [], { toSorted } = Array.prototype, { union } = Set.prototype, { groupBy } = Object, from = Uint8Array.from;
      Array.prototype.toSorted = function () { return 'mine' + this.length; }; Set.prototype.union = () => 'u'; Object.groupBy = () => 'g'; Uint8Array.from = () => 'f';
      out.push([1, 2].toSorted(), String(new Uint8Array([2, 1]).toSorted()), new Set().union(1), Object.groupBy(), Uint8Array.from([1]), String(Float32Array.from([1])), toSorted.call([2, 1]));
      Array.prototype.toSorted = toSorted; Set.prototype.union = union; Object.groupBy = groupBy; delete Uint8Array.from; Uint8Array.of = undefined;
      out.push([2, 1].toSorted(), new Set([1]).union(new Set([2])).size, Object.keys(Object.groupBy([1], (x) => x)), Uint8Array.from === from, String(Uint8Array.of), delete Uint8Array.of, typeof Uint8Array.of);
      return out;`),
    T("own_properties_hide_library_methods", `
      const a = [2, 1]; a.toSorted = () => 'own'; const s = new Set(); s.union = () => 'su'; const u = new Uint8Array(1); u.with = () => 'uw'; const n = []; n.toReversed = undefined;
      return [a.toSorted(), s.union(), u.with(), n.toReversed === undefined, [2, 1].toSorted(), delete a.toSorted, a.toSorted()];`),
    T("object_prototype_additions_reach_library_functions", `
      Object.prototype.zed = 7;
      try { const seen = []; for (const k in structuredClone) seen.push(k);
        return [Math.imul.zed, [].toSorted.zed, structuredClone.zed, Object.groupBy.zed, Uint8Array.from.zed, new Map().zed, Uint8Array.zed, zed, 'zed' in Map.groupBy, seen, Object.keys(structuredClone({ a: 1 }))]; } finally { delete Object.prototype.zed; }`),
    T("replaced_built_ins_do_not_change_library_functions", `
      const saved = [Map, Set, Date, RangeError, Reflect.apply, Array.from, Object.create, Object.keys], s = new Set([1]), bad = () => { throw 1; };
      globalThis.Map = globalThis.Set = globalThis.Date = globalThis.RangeError = 1; Reflect.apply = Array.from = Object.create = Object.keys = bad;
      try { let e; try { [1].with(5, 1); } catch (x) { e = x; }
        return [structuredClone([{ a: 1 }])[0].a, s.union(s).size, s.isSupersetOf(s), String(Uint8Array.from([2])), Object.groupBy([1], () => 'k').k[0], e instanceof saved[3], ((a) => a).bind(null, 1)()];
      } finally { [globalThis.Map, globalThis.Set, globalThis.Date, globalThis.RangeError, Reflect.apply, Array.from, Object.create, Object.keys] = saved; }`),
    T("bound_functions_do_not_call_through_own_properties", `
      function f(a, b) { return [this.x, a, b]; } f.call = f.apply = 1; const g = f.bind({ x: 1 }, 2); g.note = 3; g.call = 4;
      return [g(5), g.note, Object.keys(g), g.name, g.length];`),
  ],
};
