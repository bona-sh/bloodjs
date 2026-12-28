export default {
  id: "15_arrays_typed_deep",
  title: "Arrays, TypedArrays, Map & Set: mutation, clamping and conversion edge cases",
  spec: "ECMA-262 §7.1, §23.1–§23.2, §24.1–§24.2",
  tests: [
    // Mutation while iterating an array
    {
      name: "forEach_shift_during_iteration_skips_elements",
      code: "const a = [1, 2, 3, 4, 5]; const seen = []; a.forEach((x, i) => { seen.push([i, x]); if (i === 0 || i === 2) a.shift(); }); return [seen, a];",
    },
    {
      name: "forEach_ignores_appended_but_sees_overwritten_elements",
      code: "const a = [1, 2, 3]; const seen = []; a.forEach((x, i, t) => { seen.push(x); t.push(x * 10); if (i + 1 < 3) t[i + 1] += 100; }); return [seen, a];",
    },
    {
      name: "for_of_is_live_for_unshift_push_and_truncation",
      code: "const a = [1, 2, 3]; const s1 = []; for (const x of a) { s1.push(x); if (a.length < 6) a.unshift(x * 10); } const b = [1, 2, 3, 4]; const s2 = []; for (const x of b) { s2.push(x); if (x === 2) b.length = 2; if (x === 1) b.push(9); } return [s1, a, s2, b];",
    },
    {
      name: "for_of_with_splice_of_current_element_skips_next",
      code: "const a = [2, 4, 6, 1, 8]; const seen = []; for (const x of a) { seen.push(x); if (x % 2 === 0) a.splice(a.indexOf(x), 1); } return [seen, a];",
    },
    {
      name: "filter_and_flatMap_keep_original_length_bound_while_array_changes",
      code: "const a = [1, 2, 3, 4]; const f = a.filter((x, i, t) => { t[i + 1] = (t[i + 1] || 0) + 10; return x > 5; }); const b = [1, 2, 3, 4]; const m = b.flatMap((x, i, t) => { if (i === 0) t.pop(); t.push(0); return [x, [x]]; }); return [f, a, m, b.length];",
    },
    {
      name: "find_visits_indices_removed_by_callback_as_undefined",
      code: "const a = [1, 2, 3, 4]; const s = []; a.find((x) => { s.push(x); a.length = 2; return false; }); const b = [1, 2, 3, 4]; const l = []; const i = b.findLastIndex((x, k) => { l.push([k, x]); b.length = 1; return k === 0; }); const c = [1, 2, 3]; const e = []; c.some((x) => { e.push(x); c.length = 2; return false; }); return [s, l, i, e];",
    },
    {
      name: "reduce_and_reduceRight_with_shrinking_array",
      code: "const a = [1, 2, 3, 4, 5]; const r1 = a.reduce((p, c, i, t) => { t.pop(); return p + ':' + c + '@' + i; }); const b = [1, 2, 3, 4]; const r2 = b.reduceRight((p, c, i, t) => { t.length = 1; return p + ':' + c + '@' + i; }); return [r1, a, r2, b];",
    },
    {
      name: "for_in_snapshot_ignores_pushed_indices_and_lists_named_props_last",
      code: "const a = [7, 8]; a.tag = 'x'; const ks = []; for (const k in a) { ks.push(k, typeof k); if (a.length < 5) a.push(0); } return [ks, a.length];",
    },
    {
      name: "nested_iteration_over_same_array_with_mutation",
      code: "const a = [1, 2, 3]; const out = []; for (const x of a) { a.forEach((y, j) => { if (x === 2 && j === 0) a.push(4); out.push(x * 10 + y); }); } return [out, a];",
    },

    // sort
    {
      name: "sort_stability_600_records_multi_key",
      code: "const rows = Array.from({ length: 600 }, (_, i) => ({ k: (i * 7919) % 13, g: i % 3, i })); rows.sort((a, b) => a.k - b.k); let bad = 0; for (let i = 1; i < rows.length; i++) { const p = rows[i - 1], q = rows[i]; if (p.k > q.k || (p.k === q.k && p.i > q.i)) bad++; } rows.sort((a, b) => b.g - a.g); for (let i = 1; i < rows.length; i++) { const p = rows[i - 1], q = rows[i]; if (p.g < q.g || (p.g === q.g && (p.k > q.k || (p.k === q.k && p.i > q.i)))) bad++; } return [bad, rows.slice(0, 4).map(r => r.i), rows[599].i];",
    },
    {
      name: "sort_undefined_last_never_passed_to_comparator",
      code: "let bad = 0; const a = [3, undefined, 1, undefined, null, 2]; a.sort((x, y) => { if (x === undefined || y === undefined) bad++; return y - x; }); return [bad, a, [undefined, 3, null, NaN, 'z', undefined, 1].sort()];",
    },
    {
      name: "sort_comparator_result_coerced_to_number",
      code: "const mk = () => [5, 1, 4, 2]; return [mk().sort((a, b) => String(a - b)), mk().sort((a, b) => [a - b]), mk().sort(() => undefined), mk().sort(() => NaN), mk().sort((a, b) => (a - b) * 1e-320), mk().sort((a, b) => a < b ? -Infinity : Infinity), mk().sort(() => null)];",
    },
    {
      name: "sort_invalid_comparators_throw_before_touching_array",
      code: "const out = []; for (const c of [null, 'x', 1, {}, true]) { const a = [2, 1]; try { a.sort(c); out.push('ok'); } catch (e) { out.push(e.name); } out.push(a.join()); } const b = [2, 1]; b.sort(undefined); return [out, b];",
    },
    {
      name: "sort_throwing_comparator_propagates_and_keeps_elements",
      code: "const a = [4, 3, 2, 1]; let n = 0, name; try { a.sort((x, y) => { if (++n === 3) throw new RangeError('stop'); return x - y; }); } catch (e) { name = e.name + ':' + e.message; } return [name, n, a.slice().sort().join(), a.length];",
    },
    {
      name: "sort_default_orders_by_string_utf16_units",
      code: "return [['\\u{1F600}', '\\uFFFF', 'a', 'B', ''].sort().map(s => s.length + ':' + s.charCodeAt(0)), [true, 'b', null, {}, [], -1, '-1', 1e21, 0.5].sort().map(String), [-1, -2, 5, 10, 0, 1e-7].sort(), [[2], [10], [1, 5]].sort()];",
    },
    {
      name: "sort_default_calls_toString_on_objects",
      code: "class V { constructor(n) { this.n = n; } toString() { return 'v' + (9 - this.n); } } const a = [1, 3, 2].map(n => new V(n)); a.sort(); let err; try { [{ toString() { throw new TypeError('no'); } }, 1].sort(); } catch (e) { err = e.message; } return [a.map(v => v.n), err];",
    },
    {
      name: "sort_top_k_grouping_pipeline",
      code: "const words = 'the cat sat on the mat the cat ran on a mat'.split(' '); const m = new Map(); for (const w of words) m.set(w, (m.get(w) || 0) + 1); return [...m].sort(([a, x], [b, y]) => y - x || (a < b ? -1 : a > b ? 1 : 0)).slice(0, 4).map(([w, c]) => w + c);",
    },

    // Index clamping
    {
      name: "splice_index_and_count_coercion_table",
      code: "const out = []; for (const args of [[], [undefined], [1, undefined, 9], [NaN, '2'], [-Infinity, Infinity, 7], [1.9, 1.9], [99, 1, 'x'], [-2, -1, 'y'], [-99, 1], ['1', true], [null]]) { const a = [1, 2, 3, 4]; const r = a.splice(...args); out.push([r, a]); } return out;",
    },
    {
      name: "splice_result_is_independent_and_can_insert_itself",
      code: "const a = [1, 2, 3, 4]; const r = a.splice(1, 2, a.length, a); r.push('z'); return [r, a.length, a[1], a[2] === a, a[3], a.splice(0).length, a.length];",
    },
    {
      name: "copyWithin_overlap_and_clamping_table",
      code: "const mk = () => [1, 2, 3, 4, 5]; return [mk().copyWithin(-2), mk().copyWithin(0, 3, 4), mk().copyWithin(1, 0), mk().copyWithin(-2, -3, -1), mk().copyWithin(NaN, '1'), mk().copyWithin(9, 0), mk().copyWithin(0, 1, -99), mk().copyWithin(2, 0, Infinity), mk().copyWithin(-Infinity, 4), mk().copyWithin(0.9, 1.9, 3.9)];",
    },
    {
      name: "fill_start_end_coercion_table",
      code: "const mk = () => [1, 2, 3, 4]; return [mk().fill(), mk().fill(0, NaN, NaN), mk().fill(0, -3, -1), mk().fill(0, 3, 1), mk().fill(0, undefined, 2), mk().fill(0, null, 2), mk().fill(0, '1', '3'), mk().fill(0, -Infinity, 1.99), mk().fill(0, 2 ** 32), mk().fill(0, 1, -(2 ** 31))];",
    },
    {
      name: "fill_shares_one_reference_but_mapped_rows_do_not",
      code: "const g = new Array(3).fill([]); g[0].push(1); const h = new Array(3).fill().map(() => []); h[0].push(1); return [g, g[0] === g[2], h];",
    },
    {
      name: "slice_and_at_extreme_indices",
      code: "const a = [1, 2, 3]; return [a.slice('1', 'x'), a.slice(null, undefined), a.slice(-Infinity, Infinity), a.slice(2 ** 32), a.slice(0, -(2 ** 31)), a.slice(-1.9), a.at('1'), a.at(-0.9), a.at(NaN), a.at(2 ** 32), a.at(-Infinity), a.at()];",
    },
    {
      name: "indexOf_lastIndexOf_includes_fromIndex_edges",
      code: "const a = [1, 2, 1, NaN, undefined]; return [a.lastIndexOf(1, undefined), a.lastIndexOf(1, -4), a.lastIndexOf(1, -Infinity), a.lastIndexOf(1, NaN), a.lastIndexOf(1, 1.9), a.indexOf(1, -3), a.indexOf(1, Infinity), a.indexOf(undefined), a.includes(), a.includes(NaN, -2), a.includes(NaN, -1), a.indexOf('1'), a.includes(true)];",
    },

    // Length, holes-free growth, property keys
    {
      name: "length_assignment_coercion_and_errors",
      code: "const out = []; for (const v of ['3', 'x', -1, 1.5, 4294967296, true, null, undefined, NaN, '', '1e0', -0]) { const a = [1, 2]; let e = ''; try { a.length = v; } catch (x) { e = x.name; } out.push([a.length, e]); } return out;",
    },
    {
      name: "length_compound_updates_and_expression_value",
      code: "const a = [1, 2, 3, 4, 5]; const r = [a.length -= 2, a.length--, a.length, a['length'] = 1, a.length]; a.length++; return [r, a.length, a[0], a[1], a.length === 2];",
    },
    {
      name: "truncate_then_regrow_does_not_resurrect_values",
      code: "const a = [1, 2, 3, 4]; a.length = 1; a[3] = 'n'; const b = [1, 2, 3]; b.length = 0; b.length = 3; return [a[1], a[2], a[3], a.length, b[0], b.join('-')];",
    },
    {
      name: "non_index_keys_are_properties_not_elements",
      code: "const a = [1]; a[-1] = 5; a['01'] = 6; a[1.5] = 7; a['2'] = 'el'; const d = delete a['01']; return [a.length, a[-1], a['01'], a['1.5'], a[2], Object.keys(a).filter(k => k !== '1'), d, JSON.stringify(a)];",
    },
    {
      name: "numeric_string_keys_must_be_canonical",
      code: "const a = ['z', 'y']; a[-0] = 'zero'; return [a['0'], a['-0'], a['+1'], a['1 '], a['1e0'], a['0x1'], a['1'], a[true], a['1.0'], a[1.0]];",
    },
    {
      name: "named_properties_survive_length_reset",
      code: "const a = [1, 2, 3]; a.meta = { n: 1 }; const c = a.slice(); a.length = 0; a.push(4); return [a.meta.n, Object.keys(a), c.meta, Object.entries(a).length, JSON.stringify(a), a.hasOwnProperty('meta')];",
    },
    {
      name: "array_constructor_length_errors_and_conversions",
      code: "const t = f => { try { return f(); } catch (e) { return e.name; } }; return [t(() => new Array(-1)), t(() => new Array(1.5)), t(() => new Array(4294967296)), new Array('3').length, new Array('3')[0], Array(2, 3), Array.of(7), t(() => new Array(NaN)), new Array(null).length];",
    },

    // flat / flatMap / concat / from
    {
      name: "flat_depth_coercion",
      code: "const a = [1, [2, [3, [4]]]]; return [a.flat('2'), a.flat(-1), a.flat(null), a.flat(NaN), a.flat(1.9), a.flat(undefined), a.flat('x').length, a.flat(-Infinity).length];",
    },
    {
      name: "flat_only_flattens_real_arrays_and_keeps_references",
      code: "const inner = [9]; const deep = [inner]; const f = ['ab', [new Uint8Array([1, 2]), new Set([1]), { length: 1, 0: 'q' }], [deep], []].flat(); const g = f.map(x => Array.isArray(x)); return [f.length, g, f[4][0] === inner, f[1] instanceof Uint8Array];",
    },
    {
      name: "flatMap_flattens_one_level_and_filters",
      code: "const o = { k: 10 }; return [[1, 2, 3, 4].flatMap(function (x, i, t) { return x % 2 ? [] : [[x * this.k + i], t.length]; }, o), ['a b', '', 'c'].flatMap(s => s.split(' ')), [1, 2].flatMap(x => 'ab'), [[1], [2]].flatMap(x => x)];",
    },
    {
      name: "concat_spreads_arrays_only",
      code: "const a = [1]; const r = a.concat(new Uint8Array([1, 2]), new Set([1]), 'ab', null, undefined, [[2]], [], { length: 1 }); return [r.length, r[3], r[4], r[5], r[6], a.length, a.concat(a, [a]).length];",
    },
    {
      name: "array_from_arraylike_length_rules",
      code: "return [Array.from({ length: '2', 0: 'a', 1: 'b', 2: 'c' }), Array.from({ length: -5 }), Array.from({ length: 2.7 }, (v, i) => [v, i]), Array.from({ length: NaN }), Array.from({}), Array.from({ length: 3, 1: 'mid' })];",
    },
    {
      name: "array_from_map_set_string_with_mapper",
      code: "const m = new Map([[1, 2], [3, 4]]); const e = f => { try { return f(); } catch (x) { return x.name; } }; return [Array.from(m, ([k, v]) => k * v), Array.from(new Set('hello'), (c, i) => c + i), Array.from('a\\u{1F600}b').length, Array.from(new Uint8Array([1, 2]), x => x * 200), e(() => Array.from(null)), e(() => Array.from([1], 5))];",
    },
    {
      name: "self_referential_array_join_and_toString",
      code: "const a = [1]; a.push(a, 2); return [a.join('-'), String(a), [[], [[]], [null], [undefined, 1]].join('|'), [1, 2].join(undefined), [1, 2].join(null), [[1, [2, [3]]], 4] + ''];",
    },
    {
      name: "callback_methods_reject_non_functions",
      code: "const out = []; for (const m of ['map', 'filter', 'forEach', 'find', 'findIndex', 'some', 'every', 'reduce', 'reduceRight', 'flatMap', 'findLast']) { for (const cb of [undefined, {}, 'f']) { try { [1, 2][m](cb); out.push(m); } catch (e) { out.push(e instanceof TypeError); } } } return [out.length, out.every(x => x === true)];",
    },
    {
      name: "reduce_builds_nested_structure_and_undefined_init_counts",
      code: "const paths = ['a/b/c', 'a/b/d', 'e']; const tree = paths.reduce((root, p) => { p.split('/').reduce((n, k) => (n[k] ??= {}), root); return root; }, {}); return [tree, [1, 2].reduce((a, b) => a + '|' + b, undefined), [].reduce(() => 1, undefined), [7].reduce(() => 'never'), [7].reduceRight(() => 'never')];",
    },
    {
      name: "builtin_functions_as_callbacks",
      code: "return [['1', '2'].map(Number), [0, 1, '', 'a', null, NaN].filter(Boolean), [1.5, -1.5].map(Math.trunc), [[1, 2], [3]].map(String), ['b', 'a'].map((s, i, t) => t[t.length - 1 - i])];",
    },
    {
      name: "destructuring_swaps_rotations_and_defaults",
      code: "const x = [1, 2, 3, 4]; [x[0], x[3]] = [x[3], x[0]]; let i = 1; [x[i], x[++i]] = [x[i], x[i - 1]]; const [a = 'd', , ...r] = [undefined, 1, 2, 3]; const [p, [q = 5] = []] = [null]; return [x, i, a, r, p, q];",
    },
    {
      name: "array_to_primitive_comparisons",
      code: "return [[1, 2] == '1,2', [] == false, [0] == false, [[]] == 0, [null] == '', [1] === [1], [[2] * [3], +[], +[5], +[1, 2], -[4]], [2] > [10], [10] > 9, [] + {}, [1, 2] + [3]];",
    },
    {
      name: "frozen_array_rejects_every_effective_mutation",
      code: "'use strict'; const a = Object.freeze([2, 1, 3]); let n = 0; const fs = [() => a.sort(), () => a.fill(0), () => a.copyWithin(0, 1), () => a.splice(0, 1), () => a.unshift(1), () => a.reverse(), () => { a.length = 0; }, () => a.push(3), () => a.pop(), () => a.shift(), () => { a[0] = 1; }, () => { a[9] = 1; }, () => a[0]++]; for (const f of fs) { try { f(); } catch (e) { if (e instanceof TypeError) n++; } } return [n === fs.length, a, a.slice().sort(), a.concat(4), Object.isFrozen(a), Object.isFrozen(a.slice())];",
    },
    {
      name: "binary_heap_and_queue_roundtrip",
      code: "const h = []; const push = v => { h.push(v); let i = h.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (h[p] <= h[i]) break; [h[p], h[i]] = [h[i], h[p]]; i = p; } }; const pop = () => { const top = h[0], last = h.pop(); if (h.length) { h[0] = last; let i = 0; for (;;) { let c = 2 * i + 1; if (c >= h.length) break; if (c + 1 < h.length && h[c + 1] < h[c]) c++; if (h[i] <= h[c]) break; [h[i], h[c]] = [h[c], h[i]]; i = c; } } return top; }; let s = 17; const xs = []; for (let i = 0; i < 60; i++) { s = (s * 31 + 7) % 101; xs.push(s); push(s); } const out = []; while (h.length) out.push(pop()); return [out.join() === xs.sort((a, b) => a - b).join(), out.length, h.pop()];",
    },
    {
      name: "spread_large_array_into_call_and_push",
      code: "const a = Array.from({ length: 20000 }, (_, i) => (i * 37) % 20011); const b = [0]; b.push(...a); return [Math.max(...a), Math.min.apply(null, a), b.length, b[20000] === a[19999], ((...r) => r.length)(...a, ...b)];",
    },

    // Typed arrays: conversion
    {
      name: "uint8_store_conversion_same_for_ctor_index_fill_set_map",
      code: "const v = [255, 256, 257, -1, -256, 1.9, -1.9, NaN, Infinity, -Infinity, 1e10, 2 ** 32 + 5, 2 ** 53, '7', 'x', null, undefined, true, '0x1f', [9]]; const c = [...new Uint8Array(v)]; const ix = new Uint8Array(v.length); v.forEach((x, i) => { ix[i] = x; }); const st = new Uint8Array(v.length); st.set(v); const fl = v.map(x => new Uint8Array(1).fill(x)[0]); const mp = new Uint8Array(v.length).map((_, i) => v[i]); const j = c.join(); return [c, [...ix].join() === j, [...st].join() === j, fl.join() === j, [...mp].join() === j];",
    },
    {
      name: "int32_store_ToInt32_wrap",
      code: "const v = [2 ** 31, 2 ** 32, -(2 ** 31) - 1, 2 ** 32 + 5, -(2 ** 32) - 5, 1.9, -1.9, 2 ** 53 + 2, 1e21, -1e21, 1e300, -0, '2147483648', false, 5e-324]; const a = new Int32Array(v); return [[...a], [...a].map(x => Object.is(x, -0)).includes(true), v.every((x, i) => (Number(x) | 0) === a[i])];",
    },
    {
      name: "uint32_and_uint16_store_wrap",
      code: "const v = [-1, 4294967295, 4294967296, 65535, 65536, 65535.9, -65537, 1e10, 2 ** 53 + 2, -1e21, 1e300, NaN]; const u = new Uint32Array(v), w = new Uint16Array(v); return [[...u], [...w], v.every((x, i) => (x >>> 0) === u[i] && ((x >>> 0) & 65535) === w[i]), u[0] + 1, u[0] * 2];",
    },
    {
      name: "float32_store_rounding_overflow_underflow",
      code: "const f = new Float32Array([0.1, 16777217, 1e39, -1e39, 1e-46, -1e-46, 3.4028235677973362e38, 3.4028235677973366e38, NaN, -0, '7', 'x', null, undefined, 1e-45]); return [[...f], f[0] === 0.1, f[0] === Math.fround(0.1), Object.is(f[5], -0)];",
    },
    {
      name: "typed_assignment_expression_yields_unconverted_value",
      code: "const u = new Uint8Array(2); const f = new Float32Array(1); return [u[0] = 300, u[0], f[0] = 0.1, f[0] === 0.1, u[1] = '12', u[1], u[9] = 'x', u[9]];",
    },
    {
      name: "typed_increment_decrement_wraparound",
      code: "const u = new Uint8Array([255]); const r = [u[0]++, u[0], u[0]--, u[0], --u[0], ++u[0], ++u[0], u[0]]; const i = new Int32Array([2147483647]); r.push(i[0]++, i[0], --i[0], i[0]); const w = new Uint32Array(1); w[0]--; r.push(w[0]); return r;",
    },
    {
      name: "typed_compound_assignment_statements_store_wrapped",
      code: "const u = new Uint8Array([200, 3, 7, 1, 250, 6]); u[0] += 100; u[1] -= 5; u[2] /= 2; u[3] <<= 9; u[4] **= 2; u[5] %= 4; const x = new Int32Array([1]); for (let k = 0; k < 40; k++) x[0] *= 3; const h = new Uint32Array([2166136261]); for (const c of 'abc') { h[0] ^= c.charCodeAt(0); h[0] = Math.imul(h[0], 16777619); } return [[...u], x[0], h[0]];",
    },
    {
      name: "typed_out_of_range_reads_writes_and_in_operator",
      code: "const u = new Uint8Array([1, 2]); u[2] = 5; u[-1] = 6; u[2 ** 32] = 7; u[1.5] = 8; u[NaN] = 9; return [u[2], u[-1], u[2 ** 32], u[1.5], u['1'], u['01'], u.length, 1 in u, 2 in u, -1 in u, '1.5' in u, Object.keys(u), u.hasOwnProperty(0), u.hasOwnProperty(2)];",
    },
    {
      name: "typed_out_of_range_store_still_evaluates_rhs",
      code: "const log = []; const u = new Uint8Array(1); const f = n => { log.push(n); return n; }; u[f(5)] = f(1); u[f(0)] += f(2); u[f(7)]++; return [log, [...u]];",
    },

    // Typed arrays: methods
    {
      name: "typed_constructor_argument_kinds",
      code: "const t = f => { try { const r = f(); return [...r]; } catch (e) { return e.name; } }; return [t(() => new Uint8Array()), t(() => new Uint8Array(null)), t(() => new Uint8Array('3')), t(() => new Uint8Array(true)), t(() => new Uint8Array(2.9)), t(() => new Uint8Array(-1)), t(() => new Int32Array(new Set([3, '4']))), t(() => new Uint8Array({ length: 2, 1: 257 })), t(() => new Uint8Array(new Map([[1, 2]]))), t(() => new Uint8Array(new Float64Array([1e3, -0.5]))), t(() => Uint8Array(1)), t(() => new Float64Array([[], [2], [1, 2], {}]))];",
    },
    {
      name: "typed_set_bounds_coercion_and_atomic_range_error",
      code: "const mk = () => new Uint8Array([9, 9, 9, 9]); const t = (...a) => { const u = mk(); let e = ''; try { u.set(...a); } catch (x) { e = x.name; } return [...u, e]; }; return [t([1, 2], 2), t([1, 2], 3), t([1], -1), t([1], '1'), t([1, 2], 1.9), t('12'), t({ length: 2, 0: 7, 1: 300 }, 1), t(null), t([], 4), t([], 5), t([1], NaN), t([1], Infinity), t(new Float32Array([1.9, -1]))];",
    },
    {
      name: "typed_copyWithin_and_self_set_overlap",
      code: "const mk = () => new Int32Array([1, 2, 3, 4, 5, 6]); const a = mk(); a.copyWithin(1, 0, 4); const b = mk(); b.copyWithin(0, 2); const c = mk(); c.copyWithin(-2, -4, -3); const d = mk(); d.set(d.slice(0, 4), 2); const e = mk(); e.set(e); return [[...a], [...b], [...c], [...d], [...e], a.copyWithin(9, 0) === a];",
    },
    {
      name: "typed_sort_is_numeric_with_nan_and_negative_zero",
      code: "const f = new Float64Array([3, NaN, 0, -0, -Infinity, 10, 2, NaN, Infinity]).sort(); return [[...f], [...f].map(x => Object.is(x, -0)), [...new Int32Array([3, -1, 10, 2]).sort()], [...new Uint32Array([4294967295, 1, 10, 2]).sort()], [...new Int32Array([3, -1, 10, 2]).sort((a, b) => b - a)]];",
    },
    {
      name: "typed_map_filter_preserve_type_and_rewrap",
      code: "const u = new Uint8Array([1, 2, 3, 200]); const m = u.map((x, i, t) => x * 100 + t.length); const f = u.filter(x => x % 2 === 0); const s = u.slice(-2); s[0] = 0; return [m instanceof Uint8Array, [...m], f instanceof Uint8Array, f.length, f.byteLength, [...f], u[2], [...new Float32Array([1, 2]).map(x => x / 3)]];",
    },
    {
      name: "typed_callbacks_see_live_writes",
      code: "const u = new Uint8Array([1, 2, 3, 4]); const seen = []; u.forEach((x, i, t) => { seen.push(x); if (i + 1 < t.length) t[i + 1] = x * 3; }); const r = u.reduce((acc, x, i, t) => { t[3] = 0; return acc + '/' + x; }, ''); const g = []; for (const x of u) { g.push(x); u[3] = 77; } return [seen, r, g, u === u.fill(1), [...u]];",
    },
    {
      name: "typed_search_methods_nan_and_zero",
      code: "const a = new Float64Array([1, NaN, -0, 1]); return [a.indexOf(NaN), a.includes(NaN), a.indexOf(0), a.includes(-0), a.lastIndexOf(1), a.lastIndexOf(1, -2), a.indexOf('1'), a.findIndex(x => x !== x), a.findLast(x => x > 0), a.findLastIndex(x => x === 0), Object.is(a.at(-2), -0), a.at(4), a.join('|')];",
    },
    {
      name: "typed_enumeration_spread_destructure_and_json",
      code: "const u = new Uint16Array([7, 65537, 9]); const ks = []; for (const k in u) ks.push(k); const [p, , q, w = 'd'] = u; const { length, 0: z } = u; return [ks, Object.entries(u), JSON.stringify({ u }), String(u), `${new Uint8Array(0)}`, { ...u }, p, q, w, length, z, Array.isArray(u), Object.prototype.toString.call(u), u.constructor === Uint16Array];",
    },
    {
      name: "typed_reverse_reduceRight_and_empty_reduce",
      code: "const f = new Float32Array([0.5, 1.5, 2.5]); const rr = f.reduceRight((a, x, i) => a + i + ':' + x + ';', ''); const same = f.reverse() === f; let e; try { new Uint8Array(0).reduce((a, b) => a); } catch (x) { e = x.name; } return [rr, same, [...f], e, new Uint8Array(0).reduce((a, b) => a, 5), new Uint8Array([4]).reduce(() => 0)];",
    },
    {
      name: "float32_array_shared_between_nested_callbacks",
      code: "const f = new Float32Array(3); [1, 2, 3].forEach((x, i) => { f[i] += x; f.forEach((y, j, t) => { t[j] = y + 0.5; }); const g = new Float32Array([f[i]]); f[0] += g[0]; }); return [...f];",
    },
    {
      name: "typed_ring_buffer_and_prefix_sums",
      code: "const N = 8, buf = new Uint8Array(N); let head = 0; const crc = []; for (let i = 0; i < 40; i++) { buf[(head++) & (N - 1)] = i * 13; if (i % 10 === 9) crc.push(buf.reduce((a, b) => (a * 33 + b) >>> 0, 5381)); } const ps = new Float64Array(9); buf.forEach((x, i) => { ps[i + 1] = ps[i] + x; }); return [crc, [...ps], ps[6] - ps[2]];",
    },
    {
      name: "sieve_and_histogram_across_typed_kinds",
      code: "const n = 200, comp = new Uint8Array(n + 1); for (let i = 2; i * i <= n; i++) if (!comp[i]) for (let j = i * i; j <= n; j += i) comp[j] = 1; const primes = []; for (let i = 2; i <= n; i++) if (!comp[i]) primes.push(i); const hist = new Uint32Array(10); primes.forEach(p => { hist[p % 10]++; }); return [primes.length, primes[primes.length - 1], [...hist]];",
    },

    // Map & Set
    {
      name: "map_sameValueZero_key_identity_table",
      code: "const k = [1], f = () => 1; const m = new Map([[undefined, 'u'], [null, 'n'], [false, 'f'], ['', 'e'], [0, 'z'], ['0', 'sz'], [NaN, 'nan'], [k, 'arr'], [f, 'fn'], ['undefined', 'su']]); return [m.get(), m.get(null), m.get(false), m.get(''), m.get(-0), m.get('0'), m.get(0 / 0), m.get(k), m.get([1]), m.get(f), m.get(() => 1), m.get('undefined'), m.size];",
    },
    {
      name: "map_and_set_normalize_negative_zero_key",
      code: "const m = new Map([[-0, 'a']]); const s = new Set([-0]); m.set(0, 'b'); const r = []; m.forEach((v, k) => r.push(Object.is(k, 0), v)); return [r, Object.is([...s][0], 0), Object.is([...m.keys()][0], -0), m.size, [...s].map(x => 1 / x)];",
    },
    {
      name: "set_numeric_key_representations",
      code: "const s = new Set([1.0, 1, '1', 2 ** 53, 2 ** 53 + 1, 2147483648, 2 ** 31, -2147483649, 0.1 + 0.2, 0.3, 1e0, 3 / 2, 1.5]); return [s.size, [...s], s.has(4 / 4), s.has(1 + 1e-17), s.has('1.5')];",
    },
    {
      name: "set_dynamic_strings_equal_literals",
      code: "const s = new Set(); for (let i = 0; i < 50; i++) s.add('k' + (i % 7)); const parts = 'k3,k6,k9'.split(','); return [s.size, parts.map(p => s.has(p)), s.has(['k', 5].join('')), s.delete('K0'.toLowerCase()), s.size, s.has('k' + 0)];",
    },
    {
      name: "map_order_after_many_deletes_and_compaction",
      code: "const m = new Map(); for (let i = 0; i < 300; i++) m.set(i, i); for (let i = 0; i < 300; i++) if (i % 7) m.delete(i); for (let i = 0; i < 300; i += 3) m.set(i, -i); m.delete(0); m.set(0, 'last'); const ks = [...m.keys()]; return [m.size, ks.slice(0, 8), ks.slice(40, 46), ks[ks.length - 1], m.get(21), m.get(8)];",
    },
    {
      name: "map_for_of_deletes_unvisited_and_sees_added_and_updated",
      code: "const m = new Map([['a', 1], ['b', 2], ['c', 3], ['d', 4]]); const seen = []; for (const [k, v] of m) { seen.push(k + v); if (k === 'a') { m.delete('c'); m.set('d', 40); m.set('e', 5); } if (k === 'e') m.set('f', 6); } return [seen, m.size];",
    },
    {
      name: "set_forEach_delete_current_and_later_entries",
      code: "const s = new Set([1, 2, 3, 4, 5, 6]); const seen = []; s.forEach(x => { seen.push(x); s.delete(x); if (x % 2) s.delete(x + 1); if (x === 5) s.add('end'); }); return [seen, [...s]];",
    },
    {
      name: "set_worklist_closure_during_for_of",
      code: "const edges = { a: ['b', 'c'], b: ['d'], c: ['d', 'a'], d: ['e'], e: [], z: ['a'] }; const reach = new Set(['a']); for (const n of reach) for (const m of edges[n]) reach.add(m); const c = new Set([27]); for (const x of c) c.add(x % 2 ? 3 * x + 1 : x / 2); return [[...reach], c.size, Math.max(...c)];",
    },
    {
      name: "set_clear_during_iteration_then_new_values",
      code: "const s = new Set([1, 2, 3]); const seen = []; for (const x of s) { seen.push(x); if (x === 2) { s.clear(); s.add(8); s.add(9); } } const t = new Set([1, 2]); let n = 0; t.forEach(() => { n++; t.clear(); }); return [seen, [...s], n, t.size];",
    },
    {
      name: "nested_set_loops_with_inner_delete",
      code: "const s = new Set([1, 2, 3, 4]); const r = []; for (const a of s) for (const b of s) { if (a === 1 && b === 2) s.delete(3); r.push(a * 10 + b); } return r;",
    },
    {
      name: "map_keys_array_unaffected_by_later_deletes",
      code: "const m = new Map([['a', 1], ['b', 2], ['c', 3]]); const vals = []; for (const k of [...m.keys()]) { if (k !== 'b') m.delete(k); vals.push(k); } const e = [...m.entries()][0]; e[1] = 99; return [vals, [...m], e];",
    },
    {
      name: "map_constructor_entry_shapes_and_errors",
      code: "const t = f => { try { return [...f()]; } catch (e) { return e.name; } }; return [t(() => new Map([['a']])), t(() => new Map([[]])), t(() => new Map([{ 0: 'x', 1: 'y' }])), t(() => new Map([1])), t(() => new Map(['ab'])), t(() => new Map(5)), t(() => new Set(5)), t(() => new Map(null)), t(() => new Set('aab')), t(() => Map()), t(() => new Set(new Uint8Array([1, 257, 2]))), t(() => new Map(new Map([[1, 2]])))];",
    },
    {
      name: "map_copy_invert_group_and_object_roundtrip",
      code: "const m = new Map(Object.entries({ x: 1, y: 2, z: 1 })); const inv = new Map(); for (const [k, v] of m) { if (!inv.has(v)) inv.set(v, []); inv.get(v).push(k); } const c = new Map(m); c.set('x', 0); return [[...inv], m.get('x'), Object.fromEntries(c), new Map([...m, ['q', 5]]).size, new Map([...m].filter(([, v]) => v > 1)).size];",
    },
    {
      name: "set_algebra_with_objects_and_arrays",
      code: "const o = { id: 1 }, p = { id: 2 }; const A = new Set([1, o, 'x', 3]), B = new Set([3, o, { id: 1 }, 'y']); const inter = [...A].filter(x => B.has(x)); const diff = [...A].filter(x => !B.has(x)); const uni = new Set([...A, ...B, p, p]); return [inter.length, inter[0] === o, diff, uni.size, new Set([[1], [1]]).size];",
    },
    {
      name: "lru_cache_eviction_sequence",
      code: "class LRU { constructor(n) { this.n = n; this.m = new Map(); } get(k) { if (!this.m.has(k)) return -1; const v = this.m.get(k); this.m.delete(k); this.m.set(k, v); return v; } set(k, v) { this.m.delete(k); this.m.set(k, v); if (this.m.size > this.n) for (const old of this.m.keys()) { this.m.delete(old); break; } } } const c = new LRU(3); const log = []; for (let i = 0; i < 12; i++) { c.set('k' + (i * 5) % 7, i); log.push(c.get('k' + (i * 3) % 7)); } return [log, [...c.m]];",
    },
    {
      name: "map_mutators_return_values_and_stored_undefined",
      code: "const m = new Map([['u', undefined]]); const s = new Set(); const r = [m.has('u'), m.get('u'), m.get('nope'), m.set('v', 1) === m, m.delete('u'), m.delete('u'), s.add(1).add(1) === s, m.clear(), s.clear(), m.size, s.size]; m.set('again', 1); return [r, [...m]];",
    },
    {
      name: "map_forEach_thisArg_and_mutating_value_objects",
      code: "const m = new Map([['x', { n: 1 }], ['y', { n: 2 }]]); m.forEach(function (v, k, self) { v.n += this.d; self.get(k).k = k; }, { d: 10 }); let e; try { m.forEach(3); } catch (x) { e = x.name; } return [[...m.values()], e];",
    },
    {
      name: "async_map_mutated_between_awaits_during_for_of",
      async: true,
      code: "const m = new Map([['a', 1], ['b', 2], ['c', 3]]); const seen = []; const p = Promise.resolve().then(() => { m.delete('b'); m.set('d', 4); }); for (const [k, v] of m) { seen.push(k + v); await p; await null; } const a = [1, 2, 3]; const s2 = []; for (const x of a) { s2.push(await Promise.resolve(x * 2)); if (x === 1) a.push(10); } return [seen, s2];",
    },
    {
      name: "async_typed_array_accumulation_over_promise_all",
      async: true,
      code: "const u = new Uint8Array(4); await Promise.all([200, 100, 50, 7].map(async (v, i) => { for (let k = 0; k < 3; k++) { await null; u[i] += v; u[(i + 1) % 4] ^= k; } })); return [...u];",
    },
    {
      name: "typed_array_numeric_string_keys_without_an_element",
      code: "const u = new Uint8Array(2); const r = ['1.5', '-1', '-0', 'NaN', 'Infinity', '9', '1e+21'].map(k => (u[k] = 7)); u['1'] = 3; return [r, [...u], u['1.5'], u['-1'], u['-0'], u['NaN'], Object.keys(u)];",
    },
    {
      name: "map_result_keeps_length_when_callback_shrinks_array",
      code: "const a = [1, 2, 3]; const r = a.map((x, i, t) => { t.length = 1; return x * 2; }); return [r.length, r[0], a.length];",
    },
    {
      name: "find_result_survives_gc_after_removal",
      isolated: true,
      code: "const mk = () => { const a = []; for (let i = 0; i < 10; i++) a.push('str' + i + 'x'); return a; }; const f = t => t.find((x, i, q) => { q.length = 0; x = null; q = null; const pad = 'p'.repeat(1000); let z = ''; for (let k = 0; k < 150000; k++) z = pad + k; return true; }); return f(mk());",
    },
    {
      name: "set_entry_deleted_and_readded_is_visited_again",
      code: "const s = new Set([1, 2]); const r = []; let g = 0; for (const x of s) { r.push(x); if (x === 1 && g++ < 2) { s.delete(1); s.add(1); } } return r;",
    },
    {
      name: "map_unvisited_entry_readded_moves_to_end_of_iteration",
      code: "const m = new Map([['a', 1], ['b', 2], ['c', 3]]); const r = []; m.forEach((v, k) => { r.push(k + v); if (k === 'a') { m.delete('b'); m.set('b', 9); } }); return r;",
    },
    {
      name: "set_growing_during_for_of_is_quadratic_in_steps",
      code: "const s = new Set([0]); let n = 0; for (const x of s) { n += x; if (x < 5000) s.add(x + 1); } return n;",
    },
    {
      name: "typed_compound_assignment_value_is_unconverted",
      code: "const u = new Uint8Array([200]); const x = (u[0] += 100); const i = new Int32Array([2147483647]); const y = i[0] += 1; const f = new Float32Array(1); const z = (f[0] += 0.1); return [x, u[0], y, i[0], z];",
    },
    {
      name: "array_rest_of_typed_array_is_not_an_array",
      code: "const [p, ...r] = new Uint8Array([1, 2, 3]); r.push(300); return [p, r, Array.isArray(r)];",
    },
    {
      name: "flat_infinity_stops_at_256_levels",
      code: "let a = 'x'; for (let i = 0; i < 300; i++) a = [a]; const f = a.flat(Infinity); return [f.length, f[0] === 'x', a.flat(299)[0] === 'x'];",
    },
    {
      name: "array_used_as_index_key",
      code: "const a = ['a', 'b'], u = new Uint8Array([4, 5]), k = [1]; const r = [a[k], u[k]]; a[k] = 'z'; return [r, a, Object.keys(a)];",
    },
    {
      name: "index_4294967295_is_a_plain_property",
      code: "const a = []; a[4294967295] = 1; return [a.length, a[4294967295]];",
    },
    {
      name: "valueOf_ignored_in_array_index_arguments",
      code: "const o = { valueOf() { return 1; } }; const a = [1, 2, 3, 4]; return [a.splice(o, o), a, a.at(o), a.slice(o), [5, 6].fill(0, o)];",
    },
    {
      name: "valueOf_ignored_in_sort_comparator_result",
      code: "return [5, 1, 4].sort((a, b) => ({ valueOf() { return a - b; } }));",
    },
    {
      name: "cyclic_arrays_join_through_second_array",
      code: "const a = [1], b = [a]; a.push(b); return [a.join(), b.join()];",
    },
    {
      name: "forEach_filter_on_empty_array_accept_non_function",
      code: "return ['forEach', 'filter', 'map', 'some'].map(m => { try { [][m](5); return 'ok'; } catch (e) { return e.name; } });",
    },
    {
      name: "reused_array_buffer_charges_accumulate",
      code: "const buf = []; for (let i = 0; i < 100; i++) { buf.length = 0; buf.length = 100000; } return buf.length;",
    },
    {
      name: "map_string_keys_never_released",
      code: "const m = new Map(); for (let i = 0; i < 200000; i++) { m.set('k' + i, i); m.delete('k' + i); } return m.size;",
    },
    {
      name: "two_million_element_array_refused_below_memory_limit",
      code: "const a = []; a.length = 2000000; return a.length;",
    },
    {
      name: "array_generic_methods_on_arraylikes",
      code: "return [Array.prototype.map.call('abc', x => x + x), Array.prototype.join.call({ length: 2, 0: 'a', 1: 'b' }, '-'), Array.from(5)];",
    },
    {
      name: "typed_array_statics_and_length_in",
      code: "const u = new Uint8Array(2); return [Uint8Array.BYTES_PER_ELEMENT, Float64Array.BYTES_PER_ELEMENT, 'length' in u, 'byteLength' in u];",
    },
    {
      name: "array_length_growth_costs_no_steps",
      mode: "bloodjs_limit",
      bloodjsArgs: ["--max-steps", "100000"],
      expectError: "JsError.StepBudgetExceeded",
      timeoutMs: 1500,
      code: "for (let i = 0; i < 1000000; i++) { const b = []; b.length = 1000000; }",
    },
    {
      name: "find_last_result_survives_gc_after_removal",
      isolated: true,
      code: "const mk = () => { const a = []; for (let i = 0; i < 10; i++) a.push(['s' + i]); return a; }; const f = t => t.findLast((x, i, q) => { q.length = 0; x = null; q = null; const pad = 'p'.repeat(1000); let z = ''; for (let k = 0; k < 150000; k++) z = pad + k; const w = []; for (let k = 0; k < 30; k++) w.push(['other' + k]); return true; }); return f(mk());",
    },
    {
      name: "map_and_set_loops_go_on_after_clear_and_mass_delete",
      code: "const s = new Set(); for (let i = 0; i < 100; i++) s.add(i); const r = []; for (const x of s) { r.push(x); if (x === 3) for (let i = 0; i < 95; i++) s.delete(i); if (x === 96) { s.clear(); s.add(3); s.add('new'); } } const m = new Map([[1, 1], [2, 2], [3, 3]]); const q = []; for (const [a] of m) for (const [b] of m) { q.push(a * 10 + b); if (a === 1 && b === 1) m.set(4, 4); if (a === 2) m.delete(3); } const pairs = []; for (const e of m) { pairs.push(e); e[1] = 9; } return [r, q, pairs, [...m]];",
    },
    {
      name: "map_with_many_string_keys_added_and_dropped",
      code: "const m = new Map(); for (let i = 0; i < 3000; i++) { m.set('k' + i, i); if (i % 3) m.delete('k' + (i - 1)); } const o = { ['k' + 2998]: 1 }; const n = m.size, some = [m.get('k' + 2998), m.has('k2997'), m.get('k0'), Object.keys(o)[0] === [...m.keys()].pop()]; m.clear(); return [n, some, m.size, m.get('k0'), m.set('k0', 5).get('k' + 0)];",
    },
    {
      name: "set_of_300000_string_keys",
      isolated: true,
      code: "const s = new Set(); for (let i = 0; i < 300000; i++) s.add('k' + i); return [s.size, s.has('k299999'), s.has('k300000')];",
    },
    {
      name: "array_rest_is_always_a_new_plain_array",
      code: "const f = ([a, ...b]) => [a, b, Array.isArray(b)]; let p, r; [p, ...r] = new Float32Array([1, 2]); const src = [1, 2, 3]; src.slice = () => 'own'; const [, ...c] = src; const [...d] = src; d.push(4); const [[...e], g = 5, ...h] = ['xy']; let err; try { const [x, ...y] = 5; } catch (z) { err = z.name; } return [p, r, f(new Uint16Array([5, 6])), f('a😀b'), f(new Set([1, 2])), f(new Map([[1, 2], [3, 4]])), c, src.length, e, g, h, err];",
    },
    {
      name: "flat_depth_conversions_and_cycles",
      code: "const a = [1, [2, [3, [4]]]], c = [1]; c.push(c); let e; try { c.flat(Infinity); } catch (x) { e = x.name; } return [a.flat(), a.flat(0), a.flat(-1), a.flat(NaN), a.flat('2'), a.flat({ valueOf: () => 3 }), a.flat(undefined), c.flat(3).length, [[], [[]]].flat(), e];",
    },
    {
      name: "array_index_key_in_updates_and_objects",
      code: "const a = [1, 2, 3], o = {}, u = new Uint8Array(3); a[[1]] += 5; a[[2]]++; u[[1]] = 300; o[[1, 2]] = 1; o[[]] = 2; return [a, [...u], 'abc'[[1]], [0] in a, [9] in a, delete o[[]], o, a[[0, 1]], a[['01']], a[[[2]]]];",
    },
    {
      name: "indices_from_2_32_minus_1_are_properties",
      code: "const a = [1]; a['4294967295'] = 1; a[4294967295]++; a[4294967296] = 3; const o = { 4294967295: 1, 4294967294: 2, 1: 3 }, u = new Uint8Array(1); u[4294967295] = 1; return [a.length, Object.keys(a), a[4294967295], Object.keys(o), u[4294967295], 'x'[4294967295]];",
    },
    {
      name: "index_arguments_convert_objects_and_leave_variables_alone",
      code: "const k = { valueOf() { return 1; } }, a = [1, 2, 3, 2]; const r = [a.at(k), a.slice(k, [3]), a.indexOf(2, [2]), a.lastIndexOf(2, k), a.includes(1, k), typeof k]; a.copyWithin(0, k, { valueOf: () => 3 }); let e; try { a.at({ valueOf() { throw new RangeError('x'); } }); } catch (x) { e = x.name; } const u = new Uint8Array(4).fill(7, k, [3]); u.set([9], k); return [r, a, e, [...u], [3, 1, 2].sort((x, y) => [x - y])];",
    },
    {
      name: "join_and_toString_of_cyclic_arrays",
      code: "const a = [1]; a.push(a, [2, a]); const s = [7]; s.push({ toString: () => s.join() + '!' }); const b = [1, 2], t = [{ toString() { throw new TypeError('t'); } }]; let e; try { t.join(); } catch (x) { e = x.name; } t[0] = 5; return [a.join(), String(a), a.join('-'), s.join(), [b, b].join(';'), b.join({ toString: () => b.join('+') }), e, t.join()];",
    },
    {
      name: "array_methods_on_array_likes_and_apply",
      code: "const like = { length: 3, 0: 'a', 2: 'c' }; return [Array.prototype.slice.call(like, 1).length, [].filter.call('abc', x => x > 'a'), [].reduce.call({ length: 2, 0: 1, 1: 2 }, (a, b) => a + b), [].indexOf.call(like, 'c'), [].every.call({}, () => false), Array.from(true), Math.max.apply(null, { length: 2, 0: 4, 1: 7 }), Array.apply(null, { length: 3 }).length, ['push', 'concat'].map(m => typeof [][m])];",
    },
    {
      name: "growing_arrays_past_a_million_elements",
      code: "const a = []; a[1500000] = 1; const b = [1]; b.length = 1200000; b.length = 1; b.push(2); return [a.length, a[0], a[1500000], b];",
    },
    {
      name: "index_writes_and_new_arrays_cost_steps_by_size",
      mode: "bloodjs_limit",
      bloodjsArgs: ["--max-steps", "100000"],
      expectError: "JsError.StepBudgetExceeded",
      timeoutMs: 1500,
      code: "for (let i = 0; i < 1000000; i++) { const b = []; b[1000000] = 1; new Array(1000000); new Float64Array(1000000); }",
    },
    {
      name: "collections_of_a_full_heap_cost_steps",
      mode: "bloodjs_limit",
      bloodjsArgs: ["--max-steps", "20000000", "--max-mem", "67108864"],
      expectError: "JsError.StepBudgetExceeded",
      timeoutMs: 10000, // about 1 s of processor time, which a busy machine spreads over several
      code: "const s = []; for (let i = 0; i < 1675000; i++) s.push([]); let z; while (true) z = [];",
    },
    {
      name: "suspended_async_calls_count_towards_memory",
      mode: "bloodjs_limit",
      bloodjsArgs: ["--max-steps", "10000000", "--max-mem", "16777216"],
      expectError: "JsError.MemoryLimitExceeded",
      timeoutMs: 3000,
      code: "const never = new Promise(() => {}); async function f(a) { let b = a + 1, c = [b], d = [c]; await never; return d; } for (let i = 0; i < 110000; i++) f(i);",
    },

    // Methods that make their result with the constructor of the array: `Symbol.species`
    {
      name: "typed_array_methods_keep_the_subclass",
      code: "class B extends Uint8Array { sum() { return this.reduce((a, x) => a + x, 0); } } const b = new B([1, 2, 3, 4, 5, 6]), all = [b.subarray(1, 3), b.slice(1, 3), b.map(x => x * 2), b.filter(x => x & 1), Uint8Array.prototype.subarray.call(b, -2), Uint8Array.prototype.slice.call(b, 4)]; const s = b.subarray(1, 5).subarray(1); s[0] = 99; return [all.map(r => [r instanceof B, r.constructor === B, Object.getPrototypeOf(r) === B.prototype, r.sum(), [...r]]), b[2], s.byteOffset, s.buffer === b.buffer, [b.toReversed(), b.toSorted(), b.with(0, 1)].map(r => r instanceof B)];",
    },
    {
      name: "typed_array_species_as_node_sets_it_up_for_buffer",
      code: "class Fast extends Uint8Array { constructor(a, b, c) { super(a, b, c); } } function Buf() {} Buf.prototype = Fast.prototype; Fast.prototype.constructor = Buf; Fast.prototype.text = function () { return String.fromCharCode(...this); }; Object.defineProperty(Buf, Symbol.species, { configurable: true, get() { return Fast; } }); const b = new Fast([104, 101, 108, 108, 111]); return [Uint8Array.prototype.subarray.call(b, 1, 3).text(), b.slice(3).text(), b.map(x => x + 1).text(), b.filter(x => x === 108).text(), b.subarray(1) instanceof Buf];",
    },
    {
      name: "typed_array_species_arguments_and_order",
      code: "const log = []; class B extends Uint8Array { constructor(...a) { super(...a); log.push(a.map(x => x instanceof ArrayBuffer ? 'buffer' : x)); } static get [Symbol.species]() { log.push('species'); return this; } } const b = new B(new ArrayBuffer(8), 2, 5); log.length = 0; b.subarray(1, 3); b.subarray(4, 2); b.slice(1); b.slice(3, 1); b.filter((x, i) => log.push('f' + i) && i > 2); b.map((x, i) => (log.push('m' + i), { valueOf() { log.push('v' + i); return i; } })); return log;",
    },
    {
      name: "typed_array_species_of_another_type",
      code: "const sp = S => class extends Uint8Array { static get [Symbol.species]() { return S; } }, show = r => [r.constructor.name, r.length, [...r]], f = v => [v.subarray(4, 6), v.slice(1, 3), v.map(x => x * 300), v.filter(x => x > 5)].map(show); const v = [1, 2, 3, 4, 5, 6, 7, 8], own = C => { const u = new Uint8Array(v); u.constructor = C; return u; }; class Long { constructor() { return new Uint8Array(12); } } const w = new Uint32Array([1, 2, 70000]); w.constructor = Uint16Array; return [f(new (sp(Uint8ClampedArray))(v)), f(new (sp(Long))(v)), show(new (sp(Int16Array))(v).slice(5)), show(w.slice(1)), show(w.subarray(1)), show(new (sp(Float64Array))(v).map(x => x / 4)), ...[undefined, null].map(S => f(new (class U extends Uint8Array { static get [Symbol.species]() { return S; } })(v))), f(own(undefined)), f(own({})), f(own({ [Symbol.species]: Uint8ClampedArray })), f(own({ [Symbol.species]: new Proxy(Uint8Array, {}) })), f(own({ [Symbol.species]: Uint8Array.bind(null) }))];",
    },
    {
      name: "typed_array_species_results_are_checked",
      code: "const make = [Array, function () { return {}; }, function () { return new DataView(new ArrayBuffer(9)); }, function () { const u = new Uint8Array(9); u.buffer.transfer(); return u; }, function () { throw new RangeError(); }, function () { return new Uint8Array(3); }, function () { return new Uint8Array(4); }, {}, 5, () => new Uint8Array(9), Math.max], run = f => { try { return f().length; } catch (e) { return e.name; } }; return [...make.map(S => { const u = new (class extends Uint8Array { static get [Symbol.species]() { return S; } })(4); return [run(() => u.subarray(0)), run(() => u.slice()), run(() => u.map(x => x)), run(() => u.filter(x => true)), run(() => u.slice(4)), run(() => u.filter(x => false))]; }), ...['x', 5, null, Symbol()].map(C => { const u = new Uint8Array(4); u.constructor = C; return [run(() => u.subarray(0)), run(() => u.slice()), run(() => u.map(x => x)), run(() => u.filter(x => true))]; }), run(() => new (class extends Uint8Array { static get [Symbol.species]() { return BigInt64Array; } })(4).slice())];",
    },
    {
      name: "typed_array_species_is_inherited_and_can_be_changed",
      code: "const T = Object.getPrototypeOf(Uint8Array), S = Symbol.species, was = [S, 'of'].map(k => [k, Object.getOwnPropertyDescriptor(T, k)]); class B extends Uint8Array {} class D extends B {} const u = new Uint8Array([1, 2, 3]), name = () => u.slice(1).constructor.name; const r = [[T, Uint8Array, BigInt64Array, B, D].map(C => [C[S] === C, Object.hasOwn(C, S), S in C, Reflect.get(C, S, 7) === 7]), name()]; Object.defineProperty(Uint8Array, S, { configurable: true, get() { return Uint16Array; } }); r.push(name(), B[S].name, u.map(x => x * 200)[2]); delete Uint8Array[S]; r.push(name(), B[S] === B); Object.defineProperty(Function.prototype, S, { configurable: true, get() { return Uint16Array; } }); r.push(name()); delete Function.prototype[S]; Object.defineProperty(T, 'who', { configurable: true, get() { return this.name; } }); r.push(Uint8Array.who, D.who, 'who' in Uint8Array, 'who' in D, T.who); delete T.who; r.push(Uint8Array.who, 'who' in D); Object.defineProperty(T, S, { get() { return Uint8ClampedArray; } }); r.push(name(), new D(2).subarray(1).constructor.name, D[S].name); delete T.of; r.push(typeof Uint8Array.of, typeof D.of, 'of' in Uint8Array, 'of' in D); for (const [k, d] of was) Object.defineProperty(T, k, d); r.push(name(), D[S] === D, typeof D.of); return r;",
    },
    {
      name: "typed_array_result_in_the_same_buffer",
      code: "const at = (C, off) => { const b = new ArrayBuffer(24), u = new (class extends Uint8Array { static get [Symbol.species]() { return function (n) { return new C(b, off, n); }; } })(b, 4, 6); u.set([1, 2, 3, 4, 5, 6]); return [[...u.slice(0, 5)], [...new Uint8Array(b)]]; }; return [at(Uint8Array, 5), at(Uint8Array, 3), at(Uint8Array, 4), at(Uint16Array, 4), at(Uint16Array, 8), at(Int8Array, 6)];",
    },
    {
      name: "typed_array_buffer_changes_while_its_constructor_is_found",
      code: "const out = [], run = f => { try { const r = f(); return [r.length, [...r]]; } catch (e) { return e.name; } }; for (const shrink of [b => b.resize(2), b => b.resize(0), b => b.resize(12), b => { b.transfer(); }]) for (const make of [b => new Uint8Array(b), b => new Uint8Array(b, 2, 6), b => new Uint8Array(b, 2), b => new Uint16Array(b, 2)]) for (const act of [u => u.slice(), u => u.slice(1, 5), u => u.slice(4), u => u.subarray(), u => u.subarray(1, 5), u => u.subarray(4, 4), u => u.map(x => x + 1), u => u.filter(x => true)]) { const go = (b, u) => run(() => act(u)), fresh = () => { const b = new ArrayBuffer(8, { maxByteLength: 16 }); new Uint8Array(b).fill(7); return [b, make(b)]; }; const [b, u] = fresh(); Object.defineProperty(u, 'constructor', { get() { shrink(b); } }); out.push(go(b, u)); const [c, v] = fresh(); v.constructor = { get [Symbol.species]() { shrink(c); return Uint8Array; } }; out.push(go(c, v)); const [d, w] = fresh(); w.constructor = { [Symbol.species]: function (...a) { const r = new Uint8Array(...a); if (a.length === 1) shrink(d); return r; } }; out.push(go(d, w)); } return out;",
    },
    {
      name: "typed_array_subarray_follows_a_resizable_buffer",
      code: "const b = new ArrayBuffer(8, { maxByteLength: 16 }), u = new Uint8Array(b), l = [u.subarray(2), u.subarray(2, undefined), u.subarray(2, 8), u.subarray(-3), new Uint8Array(b, 2, 4).subarray(1)]; const r = [l.map(x => x.length)]; b.resize(16); r.push(l.map(x => x.length)); b.resize(6); r.push(l.map(x => [x.length, x.byteOffset])); class B extends Uint8Array {} const s = new B(b).subarray(1); b.resize(9); r.push([s.length, s instanceof B]); return r;",
    },

    // Still open: arrays have no holes
    {
      name: "array_constructor_slots_and_elisions_visited_by_callbacks",
      code: "let n = 0; new Array(3).forEach(() => n++); return [n, [1, , 3].reduce((a, b) => a + b), [1, , 3].flat(), 1 in [1, , 3]];",
    },
  ],
};
