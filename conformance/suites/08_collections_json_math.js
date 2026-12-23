export default {
  id: "08_collections_json_math",
  title: "Map, Set, JSON, Number, Math & URI Built-ins",
  spec: "ECMA-262 §19.2, §21.1–§21.3, §24.1–§24.2, §25.5",
  tests: [
    // Map
    {
      name: "map_ctor_entries_get_set_has_delete_clear_size",
      code: "const m = new Map([['a', 1], ['b', 2]]); const ret = m.set('c', 3).set('a', 10); const d1 = m.delete('b'); const d2 = m.delete('missing'); const snap = [ret === m, m.size, m.get('a'), m.get('b'), m.has('c'), d1, d2]; m.clear(); return [snap, m.size, m.has('a')];",
    },
    {
      name: "map_sameValueZero_and_object_keys",
      code: "const k1 = {}, k2 = {}; const m = new Map(); m.set(NaN, 'nan'); m.set(-0, 'zero'); m.set(k1, 'o1'); m.set('1', 'str1'); m.set(1, 'num1'); return [m.get(NaN), m.get(0), m.get(k1), m.get(k2), m.get('1'), m.get(1), m.size];",
    },
    {
      name: "map_forOf_and_spread",
      code: "const m = new Map([['x', 1], ['y', 2], ['z', 3]]); m.set('x', 10); m.delete('y'); m.set('y', 20); const forOf = []; for (const [k, v] of m) forOf.push(k + '=' + v); return [[...m], forOf];",
    },
    {
      name: "map_keys_values_entries_forEach",
      code: "const m = new Map([['x', 10], ['z', 3], ['y', 20]]); const fe = []; m.forEach((v, k, map) => fe.push([k, v, map === m])); return [[...m.keys()], [...m.values()], [...m.entries()], fe];",
    },

    // Set
    {
      name: "set_ctor_add_has_delete_clear_size",
      code: "const s = new Set([1, 2, 2, 3]); const ret = s.add(4).add(1); const d1 = s.delete(2); const d2 = s.delete(99); const snap = [ret === s, s.size, s.has(1), s.has(2), s.has(4), d1, d2]; s.clear(); return [snap, s.size];",
    },
    {
      name: "set_sameValueZero_nan_and_neg_zero",
      code: "const s = new Set([NaN, NaN, -0, +0, '1', 1]); return [s.size, s.has(NaN), s.has(0), s.has(-0)];",
    },
    {
      name: "set_forOf_and_spread",
      code: "const s = new Set(['a', 'b', 'c']); const forOf = []; for (const v of s) forOf.push(v); return [[...s], forOf];",
    },
    {
      name: "set_keys_values_entries_forEach",
      code: "const s = new Set(['a', 'b', 'c']); const fe = []; s.forEach((v1, v2, set) => fe.push([v1, v2, set === s])); return [[...s.keys()], [...s.values()], [...s.entries()], fe];",
    },

    // JSON.parse & JSON.stringify
    {
      name: "json_parse_primitives_nested_and_escapes",
      code: 'const raw = "{\\"s\\":\\"a\\\\nb\\\\t\\\\\\"c\\\\\\"\\\\u0041\\",\\"n\\":-12.5e2,\\"t\\":true,\\"f\\":false,\\"z\\":null,\\"arr\\":[1,[2,3],{}]}"; return JSON.parse(raw);',
    },
    {
      name: "json_parse_trailing_garbage_throws_syntaxerror",
      expectThrow: true,
      code: "return JSON.parse('123 456');",
    },
    {
      name: "json_parse_trailing_comma_throws_syntaxerror",
      expectThrow: true,
      code: "return JSON.parse('[1, 2,]');",
    },
    {
      name: "json_parse_single_quotes_throws_syntaxerror",
      expectThrow: true,
      code: `return JSON.parse("{'a': 1}");`,
    },
    {
      name: "json_parse_empty_string_throws_syntaxerror",
      expectThrow: true,
      code: "return JSON.parse('');",
    },
    {
      name: "json_stringify_primitives_arrays_objects",
      code: "return [JSON.stringify(null), JSON.stringify(true), JSON.stringify(42), JSON.stringify('a\"b\\nc'), JSON.stringify([1, undefined, NaN, Infinity, () => {}]), JSON.stringify({ a: 1, b: undefined, c: () => {}, d: null }), JSON.stringify(undefined)];",
    },
    {
      name: "json_stringify_pretty_indent",
      code: "return [JSON.stringify({ a: 1, b: [2] }, null, 2), JSON.stringify({ a: 1 }, null, '\\t')];",
    },
    {
      name: "json_stringify_cycle_throws_typeerror",
      expectThrow: true,
      code: "const o = { a: 1 }; o.self = o; return JSON.stringify(o);",
    },
    {
      name: "json_stringify_array_cycle_throws_typeerror",
      expectThrow: true,
      code: "const a = [1]; a.push(a); return JSON.stringify(a);",
    },
    {
      name: "json_stringify_toJSON_hook",
      code: "const o = { x: 1, toJSON() { return { custom: this.x + 10 }; } }; return JSON.stringify(o);",
    },
    {
      name: "json_stringify_control_char_escaping",
      code: "return JSON.stringify('\\u0000\\u0008\\u000c\\r\\n\\t');",
    },

    // Number.*
    {
      name: "number_isNaN_and_isFinite",
      code: "return [Number.isNaN(NaN), Number.isNaN('NaN'), Number.isNaN(undefined), Number.isFinite(42), Number.isFinite(Infinity), Number.isFinite('42'), Number.isFinite(NaN)];",
    },
    {
      name: "number_isInteger_and_isSafeInteger",
      code: "return [Number.isInteger(0), Number.isInteger(-5), Number.isInteger(1.5), Number.isInteger(NaN), Number.isInteger(Infinity), Number.isInteger('1'), Number.isSafeInteger(9007199254740991), Number.isSafeInteger(9007199254740992)];",
    },
    {
      name: "number_constants",
      code: "return [Number.MAX_SAFE_INTEGER, Number.MIN_SAFE_INTEGER, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, Number.isNaN(Number.NaN), Number.EPSILON > 0 && Number.EPSILON < 1e-15];",
    },
    {
      name: "number_parseInt_parseFloat_and_toFixed",
      code: "return [Number.parseInt('0xff', 16), Number.parseFloat('3.14abc'), (3.14159).toFixed(2), (5).toFixed(3), (1.005).toFixed(0)];",
    },
    {
      name: "number_toString_radix",
      code: "return [(255).toString(16), (10).toString(2), (-15).toString(16), (42).toString()];",
    },

    // Math.*
    {
      name: "math_core_abs_floor_ceil_round",
      code: "return [Math.abs(-5), Math.abs(-0), Math.floor(2.9), Math.floor(-2.1), Math.ceil(2.1), Math.ceil(-2.9), Math.round(2.5), Math.round(-2.5)];",
    },
    {
      name: "math_es6_trunc_and_sign",
      code: "return [Math.trunc(3.9), Math.trunc(-3.9), Math.sign(-10), Math.sign(0), Math.sign(10), Math.sign(NaN)];",
    },
    {
      name: "math_min_max_basic",
      code: "return [Math.min(3, -1, 5), Math.max(3, -1, 5), Math.min(), Math.max(), Math.min(1, NaN, 2), Math.max(1, NaN, 2)];",
    },
    {
      name: "math_min_max_signed_zero",
      code: "return [1 / Math.min(0, -0), 1 / Math.max(0, -0)];",
    },
    {
      name: "math_pow_and_sqrt",
      code: "return [Math.pow(2, 8), Math.sqrt(144), Math.sqrt(-1)];",
    },
    {
      name: "math_es6_cbrt_and_hypot",
      code: "return [Math.cbrt(27), Math.cbrt(-8), Math.hypot(3, 4), Math.hypot()];",
    },
    {
      name: "math_clz32_imul_fround",
      code: "return [Math.clz32(0), Math.clz32(1), Math.clz32(0x80000000), Math.imul(2, 4), Math.imul(0xffffffff, 5), Math.imul(0xfffffffe, 5), Math.fround(1.5), Math.fround(0)];",
    },
    {
      name: "math_core_trig_exp_log",
      code: "const ok = (a, b) => Math.abs(a - b) < 1e-12; return [ok(Math.sin(0), 0), ok(Math.sin(Math.PI / 2), 1), ok(Math.cos(0), 1), ok(Math.cos(Math.PI), -1), ok(Math.atan2(1, 1), Math.PI / 4), ok(Math.exp(0), 1), ok(Math.log(Math.E), 1)];",
    },
    {
      name: "math_es6_log2_and_log10",
      code: "const ok = (a, b) => Math.abs(a - b) < 1e-12; return [ok(Math.log2(1024), 10), ok(Math.log10(1000), 3)];",
    },

    // Global parseInt, parseFloat, isNaN, isFinite, URI encoding
    {
      name: "global_parseInt_radices_and_whitespace",
      code: "return [parseInt('42'), parseInt('  -42px'), parseInt('0xff'), parseInt('ff', 16), parseInt('1010', 2), parseInt('08'), parseInt('xyz'), parseInt('10', 37)];",
    },
    {
      name: "global_parseFloat_and_coercing_isNaN_isFinite",
      code: "return [parseFloat('3.14xyz'), parseFloat('  -1.5e2'), parseFloat('Infinity'), parseFloat('abc'), isNaN('abc'), isNaN('123'), isNaN(undefined), isFinite('42'), isFinite(Infinity), isFinite('abc')];",
    },
    {
      name: "encode_decode_uri_component_ascii_and_utf8",
      code: "const raw = \"hello world!~*'()@#&?=/+ café\"; const enc = encodeURIComponent(raw); const dec = decodeURIComponent(enc); return [enc, dec === raw, encodeURIComponent('a+b=c&d')];",
    },
    {
      name: "decodeURIComponent_malformed_throws_urierror",
      expectThrow: true,
      code: "return decodeURIComponent('%E0%A4%A');",
    },
  ],
};
