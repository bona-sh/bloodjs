export default {
  id: "06_arrays_typedarrays",
  title: "Arrays & TypedArrays",
  spec: "ECMA-262 §23.1–§23.2",
  tests: [
    // Construction & static helpers
    {
      name: "array_isArray",
      code: "return [Array.isArray([]), Array.isArray([1, 2]), Array.isArray(new Array(3)), Array.isArray({}), Array.isArray('abc'), Array.isArray(null), Array.isArray(new Int32Array(2))];",
    },
    {
      name: "array_of",
      code: "return [Array.of(), Array.of(3), Array.of(1, 2, 3), Array.of(undefined)];",
    },
    {
      name: "array_from_iterable_arraylike_and_mapfn",
      code: "const a1 = Array.from('abc'); const a2 = Array.from(new Set([1, 2, 2, 3])); const a3 = Array.from({ length: 4 }, (_, i) => i * 2); const a4 = Array.from([1, 2, 3], function(v) { return v + this.off; }, { off: 10 }); return [a1, a2, a3, a4];",
    },
    {
      name: "array_constructor_length_and_elements",
      code: "const a = new Array(3); const b = new Array(1, 2, 3); return [a.length, a[0], b.length, b];",
    },
    {
      name: "array_length_truncation_and_extension",
      code: "const a = [1, 2, 3, 4, 5]; a.length = 2; const s1 = a.slice(); a.length = 4; return [s1, a.length, a[2], a[3]];",
    },

    // Higher-order iteration methods (basic + 3rd arr arg & thisArg)
    {
      name: "array_map_filter_forEach_basic",
      code: "const src = [1, 2, 3, 4]; const m = src.map((v, i) => v * 10 + i); const f = src.filter(v => v % 2 === 0); const log = []; src.forEach((v, i) => log.push(v + i)); return [m, f, log];",
    },
    {
      name: "array_find_findIndex_some_every_basic",
      code: "const a = [2, 4, 7, 8]; return [a.find(x => x > 5), a.findIndex(x => x > 5), a.find(x => x > 99), a.findIndex(x => x > 99), a.some(x => x > 6), a.every(x => x > 0), a.every(x => x % 2 === 0)];",
    },
    {
      name: "array_map_with_arr_and_thisArg",
      code: "const src = [10, 20, 30]; const res = src.map(function(v, i, arr) { return v + i + arr.length + this.bias; }, { bias: 100 }); return res;",
    },
    {
      name: "array_filter_with_arr_and_thisArg",
      code: "const src = [1, 2, 3, 4, 5]; const res = src.filter(function(v, i, arr) { return v > this.min && i < arr.length - 1; }, { min: 1 }); return res;",
    },
    {
      name: "array_forEach_with_arr_and_thisArg",
      code: "const log = []; [5, 6, 7].forEach(function(v, i, arr) { log.push(v * this.k + i + arr.length); }, { k: 10 }); return log;",
    },
    {
      name: "array_find_and_findIndex_with_thisArg_and_shortcircuit",
      code: "let visits = 0; const arr = [2, 4, 7, 8, 9]; const v = arr.find(function(x, i, a) { visits++; return x > this.t && a.length === 5; }, { t: 5 }); const idx = arr.findIndex(function(x) { return x > this.t; }, { t: 5 }); const miss = arr.find(x => x > 100); const missIdx = arr.findIndex(x => x > 100); return [v, idx, visits, miss, missIdx];",
    },
    {
      name: "array_some_and_every_with_thisArg_and_shortcircuit",
      code: "let sVisits = 0, eVisits = 0; const a = [2, 4, 6, 7, 8]; const s1 = a.some(function(x, i, arr) { sVisits++; return x > this.lim && arr === a; }, { lim: 5 }); const e1 = a.every(function(x, i, arr) { eVisits++; return x % 2 === 0 && arr === a; }, {}); return [s1, sVisits, e1, eVisits, [].some(() => true), [].every(() => false)];",
    },

    // reduce / reduceRight
    {
      name: "array_reduce_with_and_without_init",
      code: "const a = [1, 2, 3, 4]; const r1 = a.reduce((acc, v, i, arr) => acc + v + i + (arr === a ? 0 : 999), 10); const r2 = a.reduce((acc, v) => acc + v); return [r1, r2];",
    },
    {
      name: "array_reduce_empty_without_init_throws_typeerror",
      expectThrow: true,
      code: "return [].reduce((a, b) => a + b);",
    },
    {
      name: "array_reduceRight_order",
      code: "const r1 = ['a', 'b', 'c'].reduceRight((acc, v, i) => acc + v + i, ''); const r2 = ['a', 'b', 'c'].reduceRight((acc, v) => acc + v); return [r1, r2];",
    },
    {
      name: "array_reduceRight_empty_without_init_throws_typeerror",
      expectThrow: true,
      code: "return [].reduceRight((a, b) => a + b);",
    },

    // Mutating methods
    {
      name: "array_push_pop_shift_unshift",
      code: "const a = [2, 3]; const l1 = a.push(4, 5); const p1 = a.pop(); const l2 = a.unshift(0, 1); const s1 = a.shift(); return [l1, p1, l2, s1, a, [].pop(), [].shift()];",
    },
    {
      name: "array_splice_delete_insert_replace_negative",
      code: "const a = [1, 2, 3, 4, 5]; const r1 = a.splice(1, 2, 20, 30, 35); const r2 = a.splice(-2, 1); const r3 = a.splice(1, 0, 99); return [r1, r2, r3, a];",
    },
    {
      name: "array_reverse_in_place",
      code: "const a = [1, 2, 3, 4]; const ref = a.reverse(); return [ref === a, a];",
    },
    {
      name: "array_fill_ranges_and_negative",
      code: "const a = [1, 2, 3, 4, 5].fill(0, 1, 4); const b = [1, 2, 3, 4].fill(9, -2); const c = [1, 2, 3].fill(7); return [a, b, c];",
    },
    {
      name: "array_sort_default_lexicographic",
      code: "const a = [10, 2, 1, 20, 3]; const ref = a.sort(); return [ref === a, a];",
    },
    {
      name: "array_sort_numeric_comparator",
      code: "return [10, -2, 30, 0, 5, 5, -10].sort((a, b) => a - b);",
    },
    {
      name: "array_sort_es2019_stability",
      code: "const items = [{ k: 2, id: 'a' }, { k: 1, id: 'b' }, { k: 2, id: 'c' }, { k: 1, id: 'd' }, { k: 2, id: 'e' }, { k: 1, id: 'f' }]; items.sort((x, y) => x.k - y.k); return items.map(x => x.id);",
    },

    // Non-mutating methods
    {
      name: "array_slice_positive_negative_oob",
      code: "const a = [10, 20, 30, 40, 50]; return [a.slice(), a.slice(1, 3), a.slice(-2), a.slice(1, -1), a.slice(4, 2), a.slice(0, 99)];",
    },
    {
      name: "array_concat_values_and_nested",
      code: "const a = [1, 2]; const r = a.concat([3, 4], 5, [[6]]); return [a, r];",
    },
    {
      name: "array_flat_depths",
      code: "const a = [1, [2, [3, [4]]]]; return [a.flat(), a.flat(0), a.flat(2), a.flat(Infinity)];",
    },
    {
      name: "array_flatMap",
      code: "return [1, 2, 3].flatMap((x, i) => [x, x * 10 + i]);",
    },
    {
      name: "array_join_edge_cases",
      code: "return [[1, 2, 3].join(), [1, 2, 3].join('-'), [1, null, undefined, 2].join('|'), [].join(','), [42].join('-')];",
    },
    {
      name: "array_at_positive_negative_oob",
      code: "const a = ['a', 'b', 'c']; return [a.at(0), a.at(2), a.at(-1), a.at(-3), a.at(3), a.at(-4)];",
    },

    // Search methods
    {
      name: "array_includes_sameValueZero_and_fromIndex",
      code: "const a = [1, NaN, -0, 3]; return [a.includes(NaN), a.includes(0), a.includes(-0), a.includes(1, 1), a.includes(3, -1), a.includes(1, -10)];",
    },
    {
      name: "array_indexOf_and_lastIndexOf",
      code: "const a = [1, 2, NaN, 2, 1]; return [a.indexOf(2), a.indexOf(2, 2), a.indexOf(NaN), a.indexOf(9), a.lastIndexOf(2), a.lastIndexOf(2, 2), a.lastIndexOf(1, -2), a.lastIndexOf(NaN)];",
    },

    // TypedArrays: Float32Array, Float64Array, Int32Array, Uint8Array
    {
      name: "typedarray_length_ctor_read_write",
      code: "const u = new Uint8Array(3); u[0] = 255; u[1] = 256; u[2] = -1; const i = new Int32Array(2); i[0] = 2147483647; i[1] = -2147483648; const f32 = new Float32Array(2); f32[0] = 1.5; f32[1] = 1 / 3; return [u.length, u[0], u[1], u[2], i.length, i[0], i[1], f32.length, f32[0], Math.abs(f32[1] - 0.3333333432674408) < 1e-7];",
    },
    {
      name: "typedarray_uint8_array_ctor_and_meta",
      code: "const u = new Uint8Array([0, 255, 256, -1, 300, 12.9]); return [u.length, u.byteLength, u.byteOffset, u.BYTES_PER_ELEMENT, Array.from(u)];",
    },
    {
      name: "typedarray_int32_array_ctor_and_meta",
      code: "const a = new Int32Array([0, 2147483647, -2147483648, 2147483648, -1]); return [a.length, a.byteLength, a.BYTES_PER_ELEMENT, Array.from(a)];",
    },
    {
      name: "typedarray_float32_array_ctor_and_meta",
      code: "const f = new Float32Array([1.5, -2.25, 0.5, 1 / 3]); return [f.length, f.byteLength, f.BYTES_PER_ELEMENT, f[0], f[1], f[2], Math.abs(f[3] - 0.3333333432674408) < 1e-7];",
    },
    {
      name: "typedarray_float64_values_and_meta",
      code: "const f = new Float64Array(3); f[0] = 3.141592653589793; f[1] = -Infinity; f[2] = NaN; return [f.length, f.byteLength, f.BYTES_PER_ELEMENT, f[0], f[1], f[2]];",
    },
    {
      name: "typedarray_subarray_shares_buffer",
      code: "const a = new Int32Array(5); for (let i = 0; i < 5; i++) a[i] = (i + 1) * 10; const sub = a.subarray(1, 4); sub[1] = 999; return [sub.length, sub[0], sub[1], sub[2], a[2]];",
    },
    {
      name: "typedarray_slice_copies_independently",
      code: "const a = new Float64Array(4); for (let i = 0; i < 4; i++) a[i] = i + 1; const cp = a.slice(1, 3); cp[0] = 88; return [cp.length, cp[0], cp[1], a[1]];",
    },
    {
      name: "typedarray_set_array_and_typedarray",
      code: "const a = new Uint8Array(6); a.set([1, 2, 3], 1); const b = new Uint8Array(2); b[0] = 9; b[1] = 8; a.set(b, 4); return [a[0], a[1], a[2], a[3], a[4], a[5]];",
    },
    {
      name: "typedarray_fill_with_bounds",
      code: "const a = new Int32Array(5); a.fill(7, 1, 4); a.fill(3, -1); return [a[0], a[1], a[2], a[3], a[4]];",
    },
    {
      name: "typedarray_oob_read_and_write",
      code: "const a = new Int32Array(3); a[0] = 5; a[1] = 6; a[2] = 7; a[10] = 99; a[-1] = 88; return [a.length, a[3], a[-1], a[10], a[0], a[1], a[2]];",
    },
    {
      name: "typedarray_construct_from_another_typedarray",
      code: "const f = new Float32Array(3); f[0] = 1.9; f[1] = -2.7; f[2] = 3.1; const i = new Int32Array(f); return [i.length, i[0], i[1], i[2]];",
    },
    {
      name: "typedarray_for_of_iteration",
      code: "const a = new Uint8Array(3); a[0] = 10; a[1] = 20; a[2] = 30; let s = 0; for (const x of a) s += x; return s;",
    },
    {
      name: "typedarray_negative_subarray_and_slice",
      code: "const a = new Int32Array(5); for (let i = 0; i < 5; i++) a[i] = i + 1; const s1 = a.subarray(-3, -1); const s2 = a.slice(-2); return [s1.length, s1[0], s1[1], s2.length, s2[0], s2[1]];",
    },
  ],
};
