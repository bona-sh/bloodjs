export default {
  id: "02_operators_coercion",
  title: "Operators, Coercion & Equality",
  spec: "ECMA-262 §7.1–§7.2, §13",
  tests: [
    // Arithmetic & unary
    {
      name: "arithmetic_basic",
      code: "return [2 + 3 * 4, (2 + 3) * 4, 10 - 3 - 2, 20 / 4 / 2, -(-5)];",
    },
    {
      name: "plus_string_concat_vs_numeric",
      code: "return ['5' + 3, 3 + '5', '5' - 3, '5' * '2', '10' / '2', +'42', +'', +true, +false, +null, +undefined];",
    },
    {
      name: "plus_primitive_coercion",
      code: "return [true + 1, false + 1, null + 1, undefined + 1, true + true, '' + null, '' + undefined];",
    },
    {
      name: "plus_object_array_coercion",
      code: "return [[] + [], [1, 2] + [3, 4], [5] - 2, [] + 1];",
    },
    {
      name: "modulo_signed_and_float",
      code: "return [7 % 3, -7 % 3, 7 % -3, -7 % -3, 5.5 % 2, 5 % 0, Infinity % 2, 5 % Infinity];",
    },
    {
      name: "exponentiation_basic_and_right_assoc",
      code: "return [2 ** 10, 2 ** 3 ** 2, (-2) ** 3, (-2) ** 2, 2 ** -2, 9 ** 0.5];",
    },
    {
      name: "exponentiation_edge_cases",
      code: "return [NaN ** 0, 0 ** 0, 1 ** Infinity, (-1) ** Infinity, 2 ** Infinity, 0.5 ** Infinity];",
    },

    // Bitwise operators
    {
      name: "bitwise_and_or_xor_not",
      code: "return [12 & 10, 12 | 10, 12 ^ 10, ~0, ~-1, ~5];",
    },
    {
      name: "bitwise_shifts_signed_and_unsigned",
      code: "return [1 << 4, -8 >> 1, -1 >> 5, -1 >>> 0, -8 >>> 1, 1 << 32, 1 << 33, 8 >> 33];",
    },
    {
      name: "bitwise_toint32_edge_values",
      code: "return [NaN | 0, Infinity | 0, -Infinity | 0, -0 | 0, 3.9 | 0, -3.9 | 0, 4294967296 | 0, 4294967297 | 0];",
    },

    // Strict equality === / !==
    {
      name: "strict_equality_matrix",
      code: "const o = {}; return [1 === 1, 1 === '1', 0 === -0, null === undefined, null === null, undefined === undefined, o === o, o === {}, true === 1, false === 0];",
    },
    {
      name: "strict_inequality_nan",
      code: "const a = NaN, b = NaN; return [a === b, a !== b, a === 0, a !== 0];",
    },

    // Abstract equality == / !=
    {
      name: "abstract_equality_null_undefined",
      code: "return [null == undefined, undefined == null, null == 0, null == false, null == '', undefined == 0, undefined == false, undefined == ''];",
    },
    {
      name: "abstract_equality_number_string_bool",
      code: "return ['' == 0, '0' == 0, '0' == false, ' 42 ' == 42, ' \\t\\n ' == 0, true == 1, true == '1', true == 2, false == 0, false == ''];",
    },
    {
      name: "abstract_equality_objects_and_arrays",
      code: "return [[1] == 1, [1] == '1', [] == 0, [] == '', [] == false, [] == ![], [1,2] == '1,2', ({}) == '[object Object]'];",
    },
    {
      name: "abstract_inequality_matrix",
      code: "const n = NaN; return [null != undefined, 1 != '1', 1 != '2', n != n, 0 != -0];",
    },

    // Relational < <= > >=
    {
      name: "relational_numeric_and_string",
      code: "return [2 < 10, '2' < '10', '10' < 2, '10' > 2, 'abc' < 'abd', 'a' < 'ab', 0 <= -0, -0 >= 0];",
    },
    {
      name: "relational_nan_all_false",
      code: "const n = NaN; return [n < 1, n <= 1, n > 1, n >= 1, n < n, n <= n, 1 < n, 1 >= n];",
    },
    {
      name: "relational_null_undefined_coercion",
      code: "return [null < 0, null > 0, null == 0, null >= 0, null <= 0, undefined < 0, undefined > 0, undefined >= 0];",
    },

    // Logical &&, ||, ??
    {
      name: "logical_and_or_return_operand",
      code: "return [0 || 'a', '' || 'b', 'x' || 'y', 1 && 2, 0 && 2, '' && 'z', !0, !1, !'', !'0', !{}, ![]];",
    },
    {
      name: "logical_short_circuit_side_effects",
      code: "let calls = 0; function inc(v) { calls++; return v; } const a = false && inc(1); const b = true || inc(2); const c = true && inc(3); const d = false || inc(4); return [a, b, c, d, calls];",
    },
    {
      name: "nullish_coalescing_basic",
      code: "return [null ?? 'a', undefined ?? 'b', 0 ?? 'c', '' ?? 'd', false ?? 'e', NaN ?? 'f'];",
    },
    {
      name: "nullish_coalescing_short_circuit",
      code: "let n = 0; function f() { n++; return 99; } const a = 0 ?? f(); const b = '' ?? f(); const c = null ?? f(); const d = undefined ?? f(); return [a, b, c, d, n];",
    },

    // Optional chaining ?.
    {
      name: "optional_chaining_property",
      code: "const o = { a: { b: 42 }, n: null }; return [o?.a?.b, o?.x?.y, o?.n?.z, null?.a, undefined?.a];",
    },
    {
      name: "optional_chaining_computed_index",
      code: "const a = [10, 20]; const n = null; return [a?.[1], n?.[0], ({ k: 7 })?.['k'], undefined?.['k']];",
    },
    {
      name: "optional_chaining_call",
      code: "const o = { add(x, y) { return x + y; }, none: null }; const f = null; return [o.add?.(3, 4), o.missing?.(1, 2), o.none?.(1), f?.(1)];",
    },
    {
      name: "optional_chaining_short_circuit_side_effect",
      code: "let c = 0; const n = null; const r1 = n?.[c++]; const r2 = n?.a(c++); const r3 = n?.a.b.c; return [r1, r2, r3, c];",
    },
    {
      name: "optional_chaining_with_nullish_coalescing",
      code: "const o = { a: { v: 0 }, b: null }; return [o?.a?.v ?? 99, o?.b?.v ?? 99, o?.c?.v ?? 99];",
    },

    // Logical assignment &&=, ||=, ??=
    {
      name: "logical_assign_and",
      code: "let a = 1, b = 0, calls = 0; a &&= (++calls, 10); b &&= (++calls, 20); return [a, b, calls];",
    },
    {
      name: "logical_assign_or",
      code: "let a = 0, b = 5, calls = 0; a ||= (++calls, 10); b ||= (++calls, 20); return [a, b, calls];",
    },
    {
      name: "logical_assign_nullish",
      code: "let a = null, b = undefined, c = 0, d = '', calls = 0; a ??= (++calls, 1); b ??= (++calls, 2); c ??= (++calls, 3); d ??= (++calls, 4); return [a, b, c, d, calls];",
    },
    {
      name: "logical_assign_on_object_properties",
      code: "const o = { a: 0, b: null, c: 2 }; o.a ||= 7; o.b ??= 8; o.c &&= 9; o.d ??= 10; return [o.a, o.b, o.c, o.d];",
    },

    // Compound assignment & increment/decrement
    {
      name: "compound_arithmetic_assignments",
      code: "let x = 10; x += 5; x -= 3; x *= 2; x /= 4; x %= 4; return x;",
    },
    {
      name: "compound_exponentiation_assignment",
      code: "let x = 2; x **= 3; x **= 2; return x;",
    },
    {
      name: "compound_bitwise_assignments",
      code: "let x = 15; x &= 10; x |= 5; x ^= 3; x <<= 2; x >>= 1; x >>>= 1; return x;",
    },
    {
      name: "prefix_postfix_inc_dec",
      code: "let a = 5; const r1 = a++; const r2 = ++a; const r3 = a--; const r4 = --a; return [r1, r2, r3, r4, a];",
    },
    {
      name: "property_inc_dec",
      code: "const o = { n: 10 }; const a = o.n++; const b = ++o.n; const arr = [1, 2]; const c = arr[1]++; return [a, b, o.n, c, arr[1]];",
    },

    // Ternary & comma
    {
      name: "ternary_precedence_and_right_assoc",
      code: "const f = (x) => x < 0 ? 'neg' : x === 0 ? 'zero' : 'pos'; return [f(-1), f(0), f(5)];",
    },
    {
      name: "comma_operator",
      code: "let x = 1; const y = (x += 2, x *= 3, x + 1); return [x, y];",
    },

    // delete, in, instanceof
    {
      name: "delete_object_and_array",
      code: "const o = { a: 1, b: 2 }; const r1 = delete o.a; const r2 = delete o.missing; const arr = [10, 20, 30]; delete arr[1]; return [r1, r2, 'a' in o, 'b' in o, arr.length, arr[1]];",
    },
    {
      name: "in_operator_own_props_and_array",
      code: "const o = { own: undefined, a: 1 }; const arr = [10, 20]; return ['own' in o, 'a' in o, 'missing' in o, 0 in arr, 1 in arr, 2 in arr, 'length' in arr];",
    },
    {
      name: "in_operator_inherited_via_object_create",
      code: "const proto = { p: 1 }; const o = Object.create(proto); o.own = 2; return ['own' in o, 'p' in o, 'missing' in o];",
    },
    {
      name: "in_operator_non_object_throws",
      expectThrow: true,
      code: "return 'a' in 42;",
    },
    {
      name: "instanceof_basic_and_primitives",
      code: "function Foo() {} const f = new Foo(); return [f instanceof Foo, f instanceof Object, [] instanceof Array, [] instanceof Object, 42 instanceof Number, 'a' instanceof String, null instanceof Object];",
    },
    {
      name: "instanceof_non_callable_rhs_throws",
      expectThrow: true,
      code: "return ({}) instanceof 123;",
    },
    {
      name: "operator_precedence_complex",
      code: "return [1 + 2 << 1, 1 + (2 << 1), 2 * 3 ** 2, 1 | 2 & 0, true || false && false];",
    },
  ],
};
