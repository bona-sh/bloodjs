export default {
  id: "16_numbers_math_date",
  title: "Numbers, Math, Date & Numeric Algorithms",
  spec: "ECMA-262 §6.1.6, §7.1, §13.6–§13.12, §21.1–§21.4",
  tests: [
    // Integer fast-path boundaries: 2^31, 2^32, 2^53
    {
      name: "increment_across_2_31_in_every_storage_kind",
      code: `let reg = 2147483646; let cap = 2147483646; const bump = () => ++cap; const o = { n: 2147483646 }; const a = [2147483646];
const i32 = new Int32Array([2147483646]), u32 = new Uint32Array([4294967294]);
const out = [];
for (let i = 0; i < 3; i++) { reg++; bump(); o.n++; a[0]++; i32[0]++; u32[0]++; out.push([reg, cap, o.n, a[0], i32[0], u32[0]]); }
return out;`,
    },
    {
      name: "decrement_across_minus_2_31_prefix_and_postfix_values",
      code: `let x = -2147483647; const o = { n: x }; const seen = [];
seen.push(x--, x--, --x, o.n--, --o.n, o.n--, o.n);
let y = -2147483648; y -= 1; y += 1; seen.push(y, y | 0, -y, Math.abs(y));
return seen;`,
    },
    {
      name: "for_loops_that_cross_2_31_and_2_32",
      code: `const run = (lo, hi) => { const seen = []; for (let i = lo; i <= hi; i++) seen.push(i); return seen; };
let c = 0; for (let i = 4294967293; i < 4294967299; i++) c += i % 10;
let d = []; for (let i = -2147483646; i > -2147483652; i -= 2) d.push(i);
let k = 0; for (let i = 2147483640; i <= 2147483655; ++i) if (i % 2) k++;
return [run(2147483645, 2147483650), run(-2147483650, -2147483646), c, d, k];`,
    },
    {
      name: "loop_limit_is_reread_when_body_changes_it",
      code: `let lim = 5, n = 0; for (let i = 0; i < lim; i++) { n++; if (i === 2) lim = 9.5; if (i === 6) lim = "8"; }
const cap = 3; let m = 0; for (let i = 0.5; i <= cap; i++) { m += i; if (m > 2) i += 0.25; }
let q = 0; for (let i = "1"; i <= 3; i++) q = q * 10 + i;
return [n, m, q];`,
    },
    {
      name: "products_at_the_int32_edge_stay_exact",
      code: `const mul = (a, b) => a * b; const out = [];
for (const [a, b] of [[46340, 46340], [46341, 46341], [-46341, 46341], [65536, 32768], [65536, -32768], [65536, 65536], [2147483647, 2147483647], [-2147483648, -2147483648], [-2147483648, -1], [94906267, 94906267]]) out.push(mul(a, b));
return out;`,
    },
    {
      name: "doubling_sequence_through_all_integer_ranges",
      code: `let x = 1, y = -1, z = 3; const marks = {};
for (let i = 1; i <= 70; i++) { x += x; y = y + y; z = z * 2 - 1; if ([30, 31, 32, 52, 53, 54, 63, 64, 70].includes(i)) marks[i] = [x, y, z]; }
return marks;`,
    },
    {
      name: "sums_saturate_at_2_53_like_doubles",
      code: `let n = 9007199254740990; const seen = [n]; for (let i = 0; i < 4; i++) { n++; seen.push(n); } n += 2; seen.push(n); n += 1; seen.push(n);
let m = -9007199254740991; m--; m--; m -= 3; seen.push(m, n === n + 1, 9007199254740992 + 1 + 1, 9007199254740992 + 2);
return seen;`,
    },
    {
      name: "to_int32_of_values_far_outside_the_range",
      code: `const vals = [2 ** 31, 2 ** 32 + 5, 2 ** 53 + 2, 2 ** 63, 2 ** 64 + 2 ** 13, 1e21, -1e21, 1e300, 6442450943.9, -6442450943.9, -2147483649, 2 ** 84 + 2 ** 33 + 2 ** 32];
return vals.map(v => [v | 0, v >>> 0, ~v, v ^ 1, v & 255, v >> 3]);`,
    },
    {
      name: "shift_counts_are_masked_after_conversion",
      code: `const s = (v, n) => [v << n, v >> n, v >>> n];
return [s(-5, 32), s(-5, 33), s(-5, -1), s(1, 31.9), s(1, "4"), s(255, null), s(255, NaN), s(255, 4294967300), s(-1, 4294967295), s("0x10", true), s(3000000000, 1)];`,
    },
    {
      name: "int_min_arithmetic_identities",
      code: `const m = -2147483648, neg = v => -v, div = (a, b) => a / b, mod = (a, b) => a % b;
return [neg(m), neg(neg(m)), div(m, -1), 1 / mod(m, -1), mod(m, 3), ~m, m - 1 | 0, Math.abs(m), Math.imul(m, -1), m * m, -m | 0, -m >>> 0, (m >>> 0) + m];`,
    },
    {
      name: "negative_zero_is_born_on_integer_paths",
      code: `const inv = v => 1 / v; const z = [0, 1, 5].map(n => inv(n * -0)).concat([-5, 0, 5].map(n => inv(0 * n)), [-6, 6].map(n => inv(n % 3)));
let acc = -0; for (let i = 0; i < 3; i++) acc += -0; let k = 0; k = -k; let p = 5; p -= 5; p *= -1;
return [z, inv(acc), inv(acc + 0), inv(k), inv(p), inv(0 / -7), inv(-0 | 0), inv(Math.trunc(-0.7)), inv((-0) ** 3), inv((-0) ** 2)];`,
    },
    {
      name: "negative_zero_in_keys_lookups_and_text",
      code: `const m = new Map([[-0, "zero"]]); const s = new Set([0, -0]); const o = {}; o[-0] = "k"; const a = ["first"];
let sw; switch (-0) { case 0: sw = "hit"; break; default: sw = "miss"; }
return [m.get(0), 1 / [...m.keys()][0], s.size, Object.keys(o), a[-0], sw, String(-0), \`\${-0}\`, JSON.stringify([-0, { a: -0 }]), [-0].includes(0), [0].indexOf(-0), Object.is([-0][0], 0), (-0).toFixed(1), "" + -0, -0 + ""];`,
    },
    {
      name: "integral_doubles_and_ints_are_the_same_key_and_case",
      code: `const m = new Map([[2, "two"], [2147483648, "big"], [NaN, "nan"]]); const half = 4 / 2, big = 2147483647 + 1; const o = { 2: "prop", 2147483648: "bigprop" };
const f = v => { switch (v) { case 2: return "c2"; case 2147483648: return "cbig"; case NaN: return "never"; default: return "none"; } };
return [m.get(half), m.get(Math.sqrt(4)), m.get(big), m.get(0 / 0), m.has("2"), o[half], o[big], [10, 11, 12][half], f(half), f(big), f(NaN), half === 2, new Set([2, 4 / 2, 6 / 3, "2"]).size];`,
    },
    {
      name: "computed_array_indices_that_are_not_plain_ints",
      code: `const a = [10, 20, 30]; const get = i => a[i];
const r = [get(1.5), get(-1), get(0.5 + 0.5), get("1"), get("01"), get(NaN), get(2 ** 31), get(2 ** 32), get(4294967296 + 1), get(-0), get(1e0), get(null), get(true)];
const t = new Int32Array([1, 2, 3]); t[1.5] = 9; t[-1] = 9; t[3] = 9; t["1"] = 7; r.push(t[1.5], t[-1], t[3], [...t]); return r;`,
    },
    {
      name: "update_operators_convert_strings_null_and_bools",
      code: `const o = { s: "5", n: null, u: undefined, b: true, e: "", x: "x", h: "0x10" }; const olds = {};
for (const k of Object.keys(o)) olds[k] = [o[k]++, typeof o[k]]; const a = ["7"]; const v = a[0]--; let t = "9"; t = t++ + ++t; let w = "9"; w += 1; w -= 1;
return [olds, o, v, a, t, w];`,
    },
    {
      name: "one_function_called_with_changing_operand_types",
      code: `const f = (a, b) => a + b * 2 - 1; const g = (a, b) => a - b; const h = (a, b) => (a < b ? a : b) + 0.5; const out = [];
const vals = [1, 2.5, 2147483647, "3", null, undefined, true, "x", [4], NaN, -0, new Date(6)];
for (const a of vals) for (const b of [1, "2", null, 2147483648]) out.push(f(a instanceof Date ? 0 : a, b), g(a, b), h(a instanceof Date ? +a : a, b));
return out;`,
    },
    {
      name: "constant_folding_agrees_with_runtime_evaluation",
      code: `const M = 2147483647, N = -2147483648, H = 0.1; const rt = (a, b) => [a + b, a - b, a * b, a / b, a % b, a & b, a >>> b];
const same = (x, y) => x.every((v, i) => Object.is(v, y[i])); const Z = 0 * -1;
return [same([M + 1, M - 1, M * 1, M / 1, M % 1, M & 1, M >>> 1], rt(M, 1)), same([N + N, N - N, N * N, N / N, N % N, N & N, N >>> N], rt(N, N)), same([H + 0.2, H - 0.2, H * 0.2, H / 0.2, H % 0.2, H & 0.2, H >>> 0.2], rt(H, 0.2)), 1 / Z, -N, -(-N), 1 / (0 / 0), 3 - 2 * 4, 2 * 3 + 4 * 5 - 6 / 4, -M - 2, (M + M) % 10, 0.1 + 0.2 + 0.3, 0.1 + (0.2 + 0.3)];`,
    },
    {
      name: "multiply_add_rounds_twice_not_once",
      code: `const e = 2 ** -30, a = 1 + e, c = -(1 + 2 * e); const K = 1 + 2 ** -30, C = -(1 + 2 ** -29);
const f = (x, y, z) => x * y + z, g = (x, y, z) => z + x * y, h = (x, y, z) => z - x * y; let acc = c; acc += a * a; let s = 0; for (const v of [0.1, 0.2, 0.3]) s += v * 0.1;
return [f(a, a, c), g(a, a, c), h(a, a, -c), a * K + C, C + K * a, acc, s, f(0.1, 10, -1), f(3, 1 / 3, -1), 1 - 49 * (1 / 49)];`,
    },
    {
      name: "nan_never_takes_a_relational_branch",
      code: `const cls = x => { const r = []; if (x < 1) r.push("lt"); else r.push("!lt"); if (x >= 1) r.push("ge"); else r.push("!ge"); if (!(x > 1)) r.push("!gt"); if (!(x <= 1)) r.push("!le"); if (x !== x) r.push("self"); if (x < 5 || x > 5 || x === 5) r.push("ord"); return r.join(); };
let n = 0; for (let i = 0; i < NaN; i++) n++; for (let i = NaN; i <= 3; i++) n++; let w = 3; while (w > 0) { w = w === 1 ? NaN : w - 1; n++; }
return [cls(NaN), cls(undefined), cls("x"), cls(1), cls("1"), cls(null), n, [3, NaN, 1].sort((a, b) => a - b).length];`,
    },
    {
      name: "remainder_sign_fraction_and_floor_modulo",
      code: `const mod = (n, m) => ((n % m) + m) % m; const out = []; for (const n of [-7.5, -7, -3, 0, 4, 7.25]) out.push([n % 3, n % -3, mod(n, 3)]);
const wrap = d => { d = (d + 180) % 360; if (d < 0) d += 360; return d - 180; };
return [out, [540, -190, 180, -180, 725.5].map(wrap), 5 % Infinity, -5 % Infinity, 1e17 % 7, 9007199254740991 % 65537, 0.3 % 0.1, 5.5 % -2, 1e308 % 1e-3 < 1e-3];`,
    },
    {
      name: "exponent_operator_precedence_and_integer_exactness",
      code: `let p = 2; p **= 3; p **= 2; const o = { v: 3 }; o.v **= 4; const pows = []; for (let i = 0; i <= 33; i++) pows.push(3 ** i);
return [2 ** 3 ** 2, (-2) ** 3, -(2 ** 2), 2 ** -2 * 8, p, o.v, pows.slice(28), 7 ** 18, 10 ** 15, (-1) ** 1000001, NaN ** 0, 1 ** NaN, (-8) ** (1 / 3), 2 ** 1023 * 2, 2 ** -1074, 2 ** -1075, (-0) ** -3, (-Infinity) ** 3, 0.5 ** Infinity];`,
    },

    // Formatting
    {
      name: "number_to_string_switches_notation_at_the_limits",
      code: `return [1e20, 123456789012345680000, 999999999999999900000, 1e21, 1.5e21, 1e-6, 0.00000123, 1e-7, 1.5e-7, 123e-20, -1e-7, -1e21, 2 ** 53, 2 ** 64, 2 ** 70, 5e-324, 1.7976931348623157e308, 2.2250738585072014e-308, 0.1 + 0.2, 100 / 3, 4.35 * 100, 1e23, 123456789.12345678].map(String);`,
    },
    {
      name: "shortest_text_round_trips_for_generated_doubles",
      code: `let s = 12345; const next = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648; const bad = []; const sample = [];
for (let i = 0; i < 400; i++) { const x = (next() - 0.5) * Number("1e" + Math.floor(next() * 60 - 30)); const t = String(x); if (Number(t) !== x || parseFloat(t) !== x || JSON.parse(JSON.stringify(x)) !== x || +x.toExponential() !== x || +x.toPrecision(17) !== x) bad.push(t); if (i % 40 === 0) sample.push(t); }
return [bad, sample];`,
    },
    {
      name: "toFixed_uses_the_exact_binary_value",
      code: `const cases = [[0.5, 0], [1.5, 0], [2.5, 0], [-2.5, 0], [1.25, 1], [1.35, 1], [8.575, 2], [10.235, 2], [1.255, 2], [0.045, 2], [0.615, 2], [9.995, 2], [99.995, 2], [999.9999, 3], [-0.0000001, 2], [-0.6, 0], [0.000001, 7], [123456789012345680000, 1], [0.1, 25], [4.35, 20], [1e-10, 5], [2 ** 60, 2]];
return cases.map(([x, d]) => x.toFixed(d));`,
    },
    {
      name: "toPrecision_picks_fixed_or_exponential",
      code: `return [0.000001, 0.0000001, 123456, 0.00012345, 99999, 1e21, 5e-324, 0.1, 35, -1.5].map(x => [1, 2, 5, 21].map(p => x.toPrecision(p)));`,
    },
    {
      name: "toExponential_rounding_and_carry",
      code: `return [(12345).toExponential(), (12345).toExponential(2), (9.99).toExponential(1), (0).toExponential(3), (-0.00015).toExponential(1), (1e-7).toExponential(0), (2 ** 53).toExponential(), (5e-324).toExponential(5), (255).toExponential(0), (1.45).toExponential(1), (0.1).toExponential(30)];`,
    },
    {
      name: "format_digit_arguments_are_converted_and_range_checked",
      code: `const t = f => { try { return f(); } catch (e) { return e.name; } };
return [t(() => (1.5).toFixed("1")), t(() => (1.5).toFixed(NaN)), t(() => (1.5).toFixed(-0.9)), t(() => (1.5).toFixed(-1)), t(() => (1.5).toFixed(101)), t(() => (1.5).toPrecision(0)), t(() => (1.5).toPrecision(101)), t(() => (1.5).toPrecision(undefined)), t(() => NaN.toPrecision(500)), t(() => Infinity.toExponential(-3)), t(() => NaN.toFixed(500)), t(() => (1.5).toExponential(-1)), t(() => (9).toString(1)), t(() => (9).toString(37)), t(() => (9).toString("2")), t(() => (9).toString(8.9)), t(() => (9).toString(null)), t(() => (1e21).toFixed(1000))];`,
    },
    {
      name: "integers_round_trip_through_every_radix",
      code: `const vals = [9007199254740991, 4294967295, 2147483648, 1e15, 37, 1]; const bad = []; let sum = 0;
for (let r = 2; r <= 36; r++) for (const v of vals) { const t = v.toString(r); sum += t.length; if (parseInt(t, r) !== v || parseInt("-" + t.toUpperCase(), r) !== -v) bad.push([v, r, t]); }
return [bad, sum, (9007199254740991).toString(36), (-255).toString(16), (3735928559).toString(2), (2 ** 60).toString(16), (1e21).toString(8)];`,
    },
    {
      name: "dyadic_fractions_in_other_radices",
      code: `return [(0.5).toString(2), (-7.625).toString(2), (255.9375).toString(16), (0.1).toString(2), (0.75).toString(4), (1.5).toString(36), (2 ** -20).toString(16), (1e-5).toString(16).length > 5, (0.5).toString(3).startsWith("0.1111111111")];`,
    },
    {
      name: "number_methods_on_literals_calls_and_borrowed",
      code: `const t = f => { try { return f(); } catch (e) { return e.name; } }; const { toFixed, valueOf } = Number.prototype;
return [5..toFixed(1), 5.0.toFixed(2), (5).toString().length, 1.23.toFixed(1), (-1.5).toFixed(0), -1.5.toFixed(0), toFixed.call(2.345, 1), t(() => toFixed.call("2", 1)), [1, 2.5].map(n => n.toFixed(1)), [3, 1, 2].map(Number.prototype.valueOf.call, Number.prototype.valueOf)];`,
    },
    {
      name: "currency_and_byte_size_formatters",
      code: `const money = (n, d = 2) => { const neg = n < 0; const [i, f] = Math.abs(n).toFixed(d).split("."); return (neg ? "-" : "") + "$" + i.replace(/\\B(?=(\\d{3})+(?!\\d))/g, ",") + (f ? "." + f : ""); };
const bytes = n => { const u = ["B", "KiB", "MiB", "GiB", "TiB", "PiB"]; let i = 0; while (n >= 1024 && i < u.length - 1) { n /= 1024; i++; } return (i ? n.toFixed(n < 10 ? 2 : n < 100 ? 1 : 0) : n) + " " + u[i]; };
return [[0, 999.995, 1000, 1234567.891, -98765432.1, 2 ** 53].map(v => money(v)), money(1e6, 0), [0, 1023, 1024, 1536, 10 * 1024 ** 2, 2 ** 31, 2 ** 32 - 1, 9007199254740991].map(bytes)];`,
    },

    // Parsing
    {
      name: "number_conversion_string_grammar",
      code: `return ["", " \\n\\t ", "12", " 12 ", "+12", "-12", "+-1", "1 2", "1_000", ".", "5.", ".5", "+.5e1", "1e3", "1E+3", "1e", "1e+", "0x1F", "0XfF", "-0x1F", "0x", "0b101", "0B2", "0o17", "017", "Infinity", "-Infinity", "infinity", "Inf", "NaN", "1n", "1,5", "\\u00a07\\ufeff", "1e1000", "-1e-1000", "0.0000001", "١"].map(Number);`,
    },
    {
      name: "parseInt_prefix_radix_and_coercions",
      code: `return [parseInt("0x"), parseInt("-0x1F"), parseInt("0x1F", 10), parseInt("0x1F", 16), parseInt("1F", 16.9), parseInt("z", 36), parseInt("Z", 35), parseInt("129", 8), parseInt("9", 8), parseInt("11", 4294967298), parseInt("11", "0x10"), parseInt("11", -2), parseInt("11", 1), parseInt("11", NaN), parseInt("1e3"), parseInt(1e21), parseInt(5e-7), parseInt(0.00005), parseInt("  +7up"), parseInt("- 7"), parseInt([15, 2]), parseInt("1_0"), 1 / parseInt("-0"), parseInt(-0.9), parseInt("Infinity"), parseInt("Infinity", 36)];`,
    },
    {
      name: "parseFloat_takes_the_longest_valid_prefix",
      code: `return ["1.2.3", "-.5e-2x", "1e", "1e+", "2e3e4", ".", "-", "+.7", "0x10", "Infinityx", "-Infinity ", "+Infinity", "infinity", "1_000", "1e1000", "\\t\\n 3.14 rad", "00012.50", "12px 13", "5.e2", "..5", "4e-400"].map(s => { const v = parseFloat(s); return v === 0 ? 1 / v : v; });`,
    },
    {
      name: "decimal_text_near_halfway_rounds_correctly",
      code: `return ["9007199254740993", "9007199254740993.00000000000000000001", "9007199254740995", "900719925474099300000e-5", "0.1000000000000000055511151231257827021181583404541015625", "2.2250738585072011e-308", "2.4703282292062327e-324", "2.4703282292062328e-324", "1.7976931348623158e308", "1.7976931348623159e308", "179769313486231580793" + "0".repeat(288), "1" + "0".repeat(22), "0." + "0".repeat(323) + "5", "123456789012345678901234567890"].map(s => [Number(s), parseFloat(s), JSON.parse(s)]);`,
    },
    {
      name: "arithmetic_expression_evaluator",
      code: `const ev = src => { const t = src.match(/\\d+(?:\\.\\d+)?(?:e[+-]?\\d+)?|\\*\\*|[-+*\\/%()]/g); let i = 0;
  const atom = () => { const k = t[i++]; if (k === "(") { const v = add(); i++; return v; } if (k === "-") return -unary(); return parseFloat(k); };
  const unary = () => atom(); const pow = () => { const b = unary(); if (t[i] === "**") { i++; return Math.pow(b, pow()); } return b; };
  const mul = () => { let v = pow(); while (["*", "/", "%"].includes(t[i])) { const o = t[i++], r = pow(); v = o === "*" ? v * r : o === "/" ? v / r : v % r; } return v; };
  const add = () => { let v = mul(); while (t[i] === "+" || t[i] === "-") { const o = t[i++], r = mul(); v = o === "+" ? v + r : v - r; } return v; };
  return add(); };
return ["1+2*3", "(1+2)*3", "2**3**2", "-4+10%4", "1/0-1", "1.5e3*2", "0.1+0.2", "2147483647+1", "100000*100000/7", "((((3))))--2", "7-3-2"].map(ev);`,
    },

    // Math
    {
      name: "math_round_edges",
      code: `const neg0 = v => Object.is(v, -0) ? "-0" : v; const f = Math.round;
return [0.49999999999999994, -0.49999999999999994, 0.5, -0.5, -0.50000000000000011, 1.4999999999999998, -1.5, 2147483647.5, -2147483648.5, 4503599627370495.5, -4503599627370495.5, 4503599627370497, 9007199254740991, 1e300, "2.5", null, undefined, -Infinity].map(v => [neg0(f(v)), neg0(Math.round(v))]);`,
    },
    {
      name: "floor_ceil_trunc_results_work_as_indices_and_operands",
      code: `const a = Array.from({ length: 8 }, (_, i) => i * i); const out = [];
for (const x of [0.2, 3.7, 6.99, -0.5, 7.5]) out.push([a[Math.floor(x)], a[Math.ceil(x)], a[Math.trunc(x)], 1 / Math.ceil(x), Math.floor(x) + 2147483647, Math.floor(x) | 0]);
return [out, [2147483647.9, 2147483648.1, -2147483648.9, 4294967295.5, 1e20, -1e-9].map(x => [Math.floor(x), Math.ceil(x), Math.trunc(x)])];`,
    },
    {
      name: "fround_ties_overflow_and_subnormals",
      code: `const f = [16777217, 16777219, 0.1, 1.1, 1e39, -1e39, 3.4028235677973362e38, 3.4028235677973366e38, 1.401298464324817e-45, 7.006492321624085e-46, 7.006492321624086e-46, 5e-324, -0, NaN, "1.5"].map(Math.fround); const t = new Float32Array([16777217, 0.1, 1e39, 7.006492321624085e-46]);
return [f.map(v => Object.is(v, -0) ? "-0" : v), [...t], Math.fround(0.1) + Math.fround(0.2) === Math.fround(0.3), Math.fround(Math.fround(0.1) + Math.fround(0.2)) === Math.fround(0.3)];`,
    },
    {
      name: "clz32_and_imul_convert_like_bit_operators",
      code: `const c = [0, 1, -1, 0.9, 2 ** 31, 2 ** 32, 2 ** 32 + 1, "8", null, NaN, -0.5, 1e21].map(v => Math.clz32(v)); let bad = 0;
let s = 99; for (let i = 0; i < 200; i++) { s = Math.imul(s, 1664525) + 1013904223 | 0; const t = Math.imul(s ^ s >>> 13, 0x5bd1e995); const hi = (s >>> 16) * (t & 0xffff) + (s & 0xffff) * (t >>> 16); if (Math.imul(s, t) !== ((hi << 16 >>> 0) + (s & 0xffff) * (t & 0xffff) | 0)) bad++; if (s && Math.clz32(s) !== 32 - (s >>> 0).toString(2).length) bad++; }
return [c, bad, s, Math.imul(2 ** 32 + 3, "5"), Math.imul(1.9, -1.9), Math.imul(4294967295, 4294967295)];`,
    },
    {
      name: "min_max_zero_signs_nan_and_large_spreads",
      code: `const inv = v => 1 / v; const big = Array.from({ length: 4000 }, (_, i) => (i * 7919) % 4001 - 2000);
return [inv(Math.max(-0, 0)), inv(Math.max(0, -0)), inv(Math.min(0, -0)), inv(Math.min(-0, 0, 5)), inv(Math.max(-0, -0, -5)), Math.max(NaN, Infinity), Math.min("3", [2], null), Math.max("a", 1), Math.min(...big), Math.max.apply(Math, big), big.reduce((a, b) => Math.max(a, b)), Math.max(-Infinity), Math.min(undefined)];`,
    },
    {
      name: "exact_powers_through_cbrt_log2_log10_and_sqrt",
      code: `const bad = []; for (let i = -40; i <= 60; i++) if (Math.log2(2 ** i) !== i) bad.push(["log2", i]); for (let i = 1; i <= 60; i++) { if (Math.cbrt(i * i * i) !== i) bad.push(["cbrt", i]); if (Math.sqrt(i * i * 1e6) !== i * 1000) bad.push(["sqrt", i]); if (Math.hypot(3 * i, 4 * i) !== 5 * i) bad.push(["hypot", i]); }
return [bad, Math.log10(1e15), Math.log10(0.001), Math.cbrt(-27), 1 / Math.cbrt(-0), Math.sqrt(2) ** 2, Math.log(0), Math.log(-1), Math.log1p(-1)];`,
    },
    {
      name: "atan2_and_odd_functions_keep_zero_signs",
      code: `const z = v => Object.is(v, -0) ? "-0" : Math.round(v * 1e6) / 1e6;
return [[0, -0, 1, -1].map(y => [0, -0, 1, -1, Infinity, -Infinity].map(x => z(Math.atan2(y, x)))), ["sin", "tan", "asin", "atan", "sinh", "tanh", "asinh", "atanh", "expm1", "log1p", "cbrt", "sqrt", "trunc", "sign"].map(n => [z(Math[n](-0)), z(Math[n](0))]), z(Math.atan2(NaN, 1)), z(Math.acos(1.0001)), z(Math.acosh(0.99))];`,
    },
    {
      name: "small_argument_functions_keep_their_precision",
      code: `const p = v => v.toPrecision(12); return [p(Math.expm1(1e-10)), p(Math.exp(1e-10) - 1) === p(Math.expm1(1e-10)), p(Math.log1p(1e-10)), p(Math.sinh(1e-5)), p(Math.tanh(1e-9)), p(Math.atanh(1e-9)), p(Math.asinh(-1e-9)), p(Math.asinh(1e200)), p(Math.acosh(1e200)), p(Math.sin(1e6)), p(Math.cos(Math.PI / 2)), p(Math.hypot(1e200, 1e200, 0)), p(Math.exp(700)), Math.exp(710), Math.exp(-746)];`,
    },
    {
      name: "math_functions_as_values_and_under_shadowing",
      code: `const { floor, max } = Math; const fns = { r: Math.round, a: Math.abs }; const g = Math.min; const shadow = (() => { const Math = { floor: x => "mine" + x, PI: 3, sqrt: x => -x }; return [Math.floor(1.5), Math.PI * 2, 1 / Math.sqrt(4)]; })();
return [[1.7, -1.2].map(floor), [[1, 9], [4, 2]].map(p => max(...p)), fns.r(2.5), fns.a(-3), g(2, 1), shadow, ["1", "2", "3"].map(Math.sqrt).length, [4, 9].map(Math.sqrt), [1.5, 2.5].map(Math.floor), Math["cei" + "l"](1.2), Math?.trunc?.(-4.7)];`,
    },

    // Hashes, checksums and ciphers
    {
      name: "string_hash_family_fnv_djb2_sdbm_java",
      code: `const words = ["", "a", "hello world", "The quick brown fox jumps over the lazy dog", "zzzzzzzzzzzzzzzzzzzz"];
const fnv = s => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); } return h >>> 0; };
const fnvShift = s => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h += (h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24); } return h >>> 0; };
const djb2 = s => { let h = 5381; for (const c of s) h = ((h << 5) + h + c.charCodeAt(0)) | 0; return h >>> 0; };
const djbFloat = s => { let h = 5381; for (const c of s) h = (h * 33 + c.charCodeAt(0)) % 4294967296; return h; };
const sdbm = s => { let h = 0; for (let i = 0; i < s.length; i++) h = s.charCodeAt(i) + (h << 6) + (h << 16) - h; return h >>> 0; };
const java = s => { let h = 0; for (let i = 0; i < s.length; i++) h = (31 * h + s.charCodeAt(i)) | 0; return h; };
return words.map(w => [fnv(w), fnv(w) === fnvShift(w), djb2(w), djb2(w) === djbFloat(w), sdbm(w), java(w)]);`,
    },
    {
      name: "crc32_and_adler32_check_values",
      code: `const T = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; T[n] = c >>> 0; }
const crc = s => { let c = -1; for (let i = 0; i < s.length; i++) c = T[(c ^ s.charCodeAt(i)) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; };
const adler = s => { let a = 1, b = 0; for (let i = 0; i < s.length; i++) { a = (a + s.charCodeAt(i)) % 65521; b = (b + a) % 65521; } return ((b << 16) | a) >>> 0; };
return [crc("123456789").toString(16), crc(""), crc("a".repeat(300)), adler("Wikipedia").toString(16), adler("\\u00ff".repeat(600)), T[255], T[128]];`,
    },
    {
      name: "murmur3_and_xxhash32",
      code: `const rotl = (x, r) => (x << r) | (x >>> (32 - r)); const at = (s, i) => s.charCodeAt(i) | s.charCodeAt(i + 1) << 8 | s.charCodeAt(i + 2) << 16 | s.charCodeAt(i + 3) << 24;
const murmur = (s, seed) => { let h = seed, i = 0; for (; i + 4 <= s.length; i += 4) { let k = Math.imul(at(s, i), 0xcc9e2d51); k = Math.imul(rotl(k, 15), 0x1b873593); h = Math.imul(rotl(h ^ k, 13), 5) + 0xe6546b64; }
  let k = 0; for (let j = s.length - 1; j >= i; j--) k = k << 8 | s.charCodeAt(j); if (s.length & 3) h ^= Math.imul(rotl(Math.imul(k, 0xcc9e2d51), 15), 0x1b873593);
  h ^= s.length; h = Math.imul(h ^ h >>> 16, 0x85ebca6b); h = Math.imul(h ^ h >>> 13, 0xc2b2ae35); return (h ^ h >>> 16) >>> 0; };
const P1 = 0x9e3779b1, P2 = 0x85ebca77, P3 = 0xc2b2ae3d, P4 = 0x27d4eb2f, P5 = 0x165667b1;
const xx = (s, seed) => { let i = 0, h; if (s.length >= 16) { const v = [seed + P1 + P2, seed + P2, seed, seed - P1]; for (; i + 16 <= s.length;) for (let l = 0; l < 4; l++, i += 4) v[l] = Math.imul(rotl(v[l] + Math.imul(at(s, i), P2) | 0, 13), P1); h = rotl(v[0], 1) + rotl(v[1], 7) + rotl(v[2], 12) + rotl(v[3], 18); } else h = seed + P5;
  h = h + s.length | 0; for (; i + 4 <= s.length; i += 4) h = Math.imul(rotl(h + Math.imul(at(s, i), P3) | 0, 17), P4); for (; i < s.length; i++) h = Math.imul(rotl(h + s.charCodeAt(i) * P5 | 0, 11), P1);
  h = Math.imul(h ^ h >>> 15, P2); h = Math.imul(h ^ h >>> 13, P3); return (h ^ h >>> 16) >>> 0; };
return ["", "a", "abc", "test", "Hello, world!", "The quick brown fox jumps over the lazy dog"].map(s => [murmur(s, 0), murmur(s, 0x9747b28c), xx(s, 0), xx(s, 2654435761)]);`,
    },
    {
      name: "md5_of_known_messages",
      code: `const md5 = s => { const K = [], R = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21]; for (let i = 0; i < 64; i++) K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 4294967296);
  const b = []; for (let i = 0; i < s.length; i++) b.push(s.charCodeAt(i)); const bits = b.length * 8; b.push(128); while (b.length % 64 !== 56) b.push(0); for (let i = 0; i < 4; i++) b.push(bits >>> 8 * i & 255); b.push(0, 0, 0, 0);
  let H = [0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476];
  for (let o = 0; o < b.length; o += 64) { const M = []; for (let i = 0; i < 16; i++) M[i] = b[o + i * 4] | b[o + i * 4 + 1] << 8 | b[o + i * 4 + 2] << 16 | b[o + i * 4 + 3] << 24; let [A, B, C, D] = H;
    for (let i = 0; i < 64; i++) { let F, g; if (i < 16) { F = B & C | ~B & D; g = i; } else if (i < 32) { F = D & B | ~D & C; g = (5 * i + 1) % 16; } else if (i < 48) { F = B ^ C ^ D; g = (3 * i + 5) % 16; } else { F = C ^ (B | ~D); g = 7 * i % 16; } F = F + A + K[i] + M[g] | 0; A = D; D = C; C = B; const r = R[(i >> 4) * 4 + i % 4]; B = B + (F << r | F >>> 32 - r) | 0; }
    H = [H[0] + A | 0, H[1] + B | 0, H[2] + C | 0, H[3] + D | 0]; }
  return H.map(w => [0, 8, 16, 24].map(k => (w >>> k & 255).toString(16).padStart(2, "0")).join("")).join(""); };
return ["", "abc", "message digest", "1234567890".repeat(8)].map(md5);`,
    },
    {
      name: "sha256_derives_its_constants_and_hashes",
      code: `const frac = x => ((x - Math.floor(x)) * 4294967296) | 0; const primes = []; for (let n = 2; primes.length < 64; n++) if (primes.every(p => n % p)) primes.push(n);
const cb = p => { let r = Math.cbrt(p); return r - (r * r * r - p) / (3 * r * r); }; const K = primes.map(p => frac(cb(p))), IV = primes.slice(0, 8).map(p => frac(Math.sqrt(p))); const rr = (x, n) => x >>> n | x << 32 - n;
const sha = s => { const b = [...s].map(c => c.charCodeAt(0)); const L = b.length * 8; b.push(128); while (b.length % 64 !== 60) b.push(0); b.push(L >>> 24, L >>> 16 & 255, L >>> 8 & 255, L & 255); const H = IV.slice(); const w = new Int32Array(64);
  for (let o = 0; o < b.length; o += 64) { for (let i = 0; i < 64; i++) w[i] = i < 16 ? b[o + 4 * i] << 24 | b[o + 4 * i + 1] << 16 | b[o + 4 * i + 2] << 8 | b[o + 4 * i + 3] : (rr(w[i - 2], 17) ^ rr(w[i - 2], 19) ^ w[i - 2] >>> 10) + w[i - 7] + (rr(w[i - 15], 7) ^ rr(w[i - 15], 18) ^ w[i - 15] >>> 3) + w[i - 16];
    let [a, bb, c, d, e, f, g, h] = H; for (let i = 0; i < 64; i++) { const t1 = h + (rr(e, 6) ^ rr(e, 11) ^ rr(e, 25)) + (e & f ^ ~e & g) + K[i] + w[i] | 0, t2 = (rr(a, 2) ^ rr(a, 13) ^ rr(a, 22)) + (a & bb ^ a & c ^ bb & c) | 0; h = g; g = f; f = e; e = d + t1 | 0; d = c; c = bb; bb = a; a = t1 + t2 | 0; } [a, bb, c, d, e, f, g, h].forEach((v, i) => { H[i] = H[i] + v | 0; }); }
  return H.map(v => (v >>> 0).toString(16).padStart(8, "0")).join(""); };
return [sha(""), sha("abc"), sha("abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq")];`,
    },
    {
      name: "xtea_and_rc4_encrypt_then_decrypt",
      code: `const key = [0x00010203, 0x04050607, 0x08090a0b, 0x0c0d0e0f], D = 0x9e3779b9;
const enc = ([a, b]) => { let s = 0; for (let i = 0; i < 32; i++) { a = a + ((b << 4 ^ b >>> 5) + b ^ s + key[s & 3]) >>> 0; s = s + D >>> 0; b = b + ((a << 4 ^ a >>> 5) + a ^ s + key[s >>> 11 & 3]) >>> 0; } return [a, b]; };
const dec = ([a, b]) => { let s = Math.imul(D, 32) >>> 0; for (let i = 0; i < 32; i++) { b = b - ((a << 4 ^ a >>> 5) + a ^ s + key[s >>> 11 & 3]) >>> 0; s = s - D >>> 0; a = a - ((b << 4 ^ b >>> 5) + b ^ s + key[s & 3]) >>> 0; } return [a, b]; };
const rc4 = (k, m) => { const S = Array.from({ length: 256 }, (_, i) => i); let j = 0; for (let i = 0; i < 256; i++) { j = j + S[i] + k.charCodeAt(i % k.length) & 255; [S[i], S[j]] = [S[j], S[i]]; } let x = 0, y = 0; return m.map(c => { x = x + 1 & 255; y = y + S[x] & 255; [S[x], S[y]] = [S[y], S[x]]; return c ^ S[S[x] + S[y] & 255]; }); };
const c = enc([0x41424344, 0x45464748]); const p = [..."Plaintext"].map(ch => ch.charCodeAt(0)); const r = rc4("Key", p);
return [c, dec(c), r.map(v => v.toString(16).padStart(2, "0")).join(""), rc4("Key", r).join() === p.join()];`,
    },

    // PRNGs
    {
      name: "mulberry32_sfc32_and_splitmix_streams",
      code: `const mulberry = a => () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const sfc = (a, b, c, d) => () => { a |= 0; b |= 0; c |= 0; d |= 0; const t = (a + b | 0) + d | 0; d = d + 1 | 0; a = b ^ b >>> 9; b = c + (c << 3) | 0; c = c << 21 | c >>> 11; c = c + t | 0; return (t >>> 0) / 4294967296; };
const split = a => () => { a |= 0; a = a + 0x9e3779b9 | 0; let t = a ^ a >>> 16; t = Math.imul(t, 0x21f0aaad); t = t ^ t >>> 15; t = Math.imul(t, 0x735a2d97); return (t = t ^ t >>> 15) >>> 0; };
const m = mulberry(0xdeadbeef), s = sfc(1, 2, 3, 4), p = split(-1); for (let i = 0; i < 500; i++) { m(); s(); p(); }
return [m(), m(), s(), s(), p(), p(), mulberry(0)()];`,
    },
    {
      name: "xorshift32_xorshift128_and_period_sample",
      code: `let x = 2463534242; const xs32 = () => { x ^= x << 13; x ^= x >>> 17; x ^= x << 5; return x >>> 0; };
const st = [123456789, 362436069, 521288629, 88675123]; const xs128 = () => { let t = st[3]; const s = st[0]; st[3] = st[2]; st[2] = st[1]; st[1] = s; t ^= t << 11; t ^= t >>> 8; return st[0] = t ^ s ^ s >>> 19; };
const seen = new Set(); let odd = 0; for (let i = 0; i < 1500; i++) { const v = xs32(); seen.add(v); odd += v & 1; } const w = []; for (let i = 0; i < 6; i++) w.push(xs128());
return [seen.size, odd, xs32(), x, w];`,
    },
    {
      name: "linear_congruential_generators_in_double_and_int_form",
      code: `let a = 1; for (let i = 0; i < 1000; i++) a = a * 16807 % 2147483647;
let q = 1; for (let i = 0; i < 1000; i++) { q = 16807 * (q % 127773) - 2836 * Math.floor(q / 127773); if (q <= 0) q += 2147483647; }
let n = 7, m = 7; for (let i = 0; i < 1000; i++) { n = (Math.imul(n, 1664525) + 1013904223) >>> 0; m = ((m >>> 16) * 1664525 % 65536 * 65536 + (m & 65535) * 1664525 + 1013904223) % 4294967296; }
let s = 42; const rolls = []; for (let i = 0; i < 12; i++) { s = (s * 1103515245 + 12345) & 0x7fffffff; rolls.push((s >> 16) % 6 + 1); }
return [a, a === q, n, n === m, rolls, s];`,
    },
    {
      name: "mersenne_twister_reference_output",
      code: `const mt = new Uint32Array(624); let idx = 624; mt[0] = 5489; for (let i = 1; i < 624; i++) mt[i] = Math.imul(1812433253, mt[i - 1] ^ mt[i - 1] >>> 30) + i;
const next = () => { if (idx >= 624) { for (let k = 0; k < 624; k++) { const y = mt[k] & 0x80000000 | mt[(k + 1) % 624] & 0x7fffffff; mt[k] = mt[(k + 397) % 624] ^ y >>> 1 ^ (y & 1 ? 0x9908b0df : 0); } idx = 0; } let y = mt[idx++]; y ^= y >>> 11; y ^= y << 7 & 0x9d2c5680; y ^= y << 15 & 0xefc60000; y ^= y >>> 18; return y >>> 0; };
const first = [next(), next(), next()]; for (let i = 3; i < 999; i++) next(); return [first, next(), mt[0], mt[623]];`,
    },
    {
      name: "shuffle_sample_and_histogram_from_seeded_prng",
      code: `const rnd = (s => () => { s = Math.imul(s ^ s >>> 15, s | 1); s ^= s + Math.imul(s ^ s >>> 7, s | 61); return ((s ^ s >>> 14) >>> 0) / 4294967296; })(987654321); const next = (n => () => { n = n + 0x6D2B79F5 | 0; let t = Math.imul(n ^ n >>> 15, n | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; })(7);
const deck = Array.from({ length: 52 }, (_, i) => i); for (let i = deck.length - 1; i > 0; i--) { const j = Math.floor(next() * (i + 1)); [deck[i], deck[j]] = [deck[j], deck[i]]; }
const h = new Array(10).fill(0); let mean = 0; for (let i = 1; i <= 2000; i++) { const v = next(); h[v * 10 | 0]++; mean += (v - mean) / i; }
return [deck, h, h.reduce((a, b) => a + b), mean, rnd()];`,
    },

    // Bit tricks and wide arithmetic
    {
      name: "popcount_reverse_next_power_and_lowest_bit",
      code: `const pop = v => { v = v - (v >>> 1 & 0x55555555); v = (v & 0x33333333) + (v >>> 2 & 0x33333333); return Math.imul(v + (v >>> 4) & 0x0f0f0f0f, 0x01010101) >>> 24; };
const rev = v => { v = v >>> 1 & 0x55555555 | (v & 0x55555555) << 1; v = v >>> 2 & 0x33333333 | (v & 0x33333333) << 2; v = v >>> 4 & 0x0f0f0f0f | (v & 0x0f0f0f0f) << 4; v = v >>> 8 & 0x00ff00ff | (v & 0x00ff00ff) << 8; return (v >>> 16 | v << 16) >>> 0; };
const np2 = v => v <= 1 ? 1 : 2 ** (32 - Math.clz32(v - 1)); const ctz = v => v ? 31 - Math.clz32(v & -v) : 32;
return [0, 1, 2, 3, 0x80000000, -1, 0xf0f0f0f0, 1023, 1025, 2147483647, 305419896].map(v => [pop(v), rev(v), np2(v >>> 0), ctz(v), (v & v - 1) >>> 0, rev(rev(v)) === v >>> 0]);`,
    },
    {
      name: "gray_code_morton_and_subset_enumeration",
      code: `const gray = n => n ^ n >> 1, un = g => { for (let s = 16; s; s >>= 1) g ^= g >>> s; return g; }; let ok = true; for (let i = 0; i < 300; i++) if (un(gray(i)) !== i || (i && ((gray(i) ^ gray(i - 1)) & (gray(i) ^ gray(i - 1)) - 1))) ok = false;
const part = x => { x &= 65535; x = (x | x << 8) & 0xff00ff; x = (x | x << 4) & 0xf0f0f0f; x = (x | x << 2) & 0x33333333; return (x | x << 1) & 0x55555555; }; const morton = (x, y) => (part(x) | part(y) << 1) >>> 0;
const subs = []; const mask = 0b101101; for (let s = mask; ; s = s - 1 & mask) { subs.push(s); if (!s) break; } let c = 0b0111; const combos = []; while (c < 64) { combos.push(c); const u = c & -c, v = c + u; c = v | (v ^ c) / u >> 2; }
return [ok, gray(1000), morton(3, 5), morton(65535, 65535), morton(65535, 0), subs, combos];`,
    },
    {
      name: "sixty_four_bit_math_from_32_bit_halves",
      code: `const mul64 = ([ah, al], [bh, bl]) => { const a = [al & 65535, al >>> 16, ah & 65535, ah >>> 16], b = [bl & 65535, bl >>> 16, bh & 65535, bh >>> 16], r = [0, 0, 0, 0]; for (let i = 0; i < 4; i++) { let c = 0; for (let j = 0; i + j < 4; j++) { c += a[i] * b[j] + r[i + j]; r[i + j] = c & 65535; c = Math.floor(c / 65536); } } return [(r[3] << 16 | r[2]) >>> 0, (r[1] << 16 | r[0]) >>> 0]; };
const add64 = ([ah, al], [bh, bl]) => { const lo = (al >>> 0) + (bl >>> 0); return [ah + bh + (lo > 0xffffffff ? 1 : 0) >>> 0, lo >>> 0]; }; const hex = p => p.map(v => (v >>> 0).toString(16).padStart(8, "0")).join("");
const P = [0x100, 0x1b3]; let h = [0xcbf29ce4, 0x84222325]; for (const c of "foobar") { h = [h[0], (h[1] ^ c.charCodeAt(0)) >>> 0]; h = mul64(h, P); } let f = [0, 1], g = [0, 0]; for (let i = 0; i < 92; i++) [f, g] = [add64(f, g), f];
return [hex(h), hex(mul64([0xffffffff, 0xffffffff], [0xffffffff, 0xffffffff])), hex(f), f[0] * 4294967296 + f[1]];`,
    },
    {
      name: "varint_zigzag_and_base64_codecs",
      code: `const enc = n => { const o = []; do { let b = n % 128; n = Math.floor(n / 128); if (n) b |= 128; o.push(b); } while (n); return o; }; const dec = a => { let r = 0, m = 1; for (const b of a) { r += (b & 127) * m; m *= 128; } return r; };
const zz = n => (n << 1 ^ n >> 31) >>> 0, uz = n => n >>> 1 ^ -(n & 1); const A = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const b64 = s => { let o = ""; for (let i = 0; i < s.length; i += 3) { const n = s.charCodeAt(i) << 16 | (s.charCodeAt(i + 1) || 0) << 8 | (s.charCodeAt(i + 2) || 0); o += A[n >> 18] + A[n >> 12 & 63] + (i + 1 < s.length ? A[n >> 6 & 63] : "=") + (i + 2 < s.length ? A[n & 63] : "="); } return o; };
const vals = [0, 127, 128, 300, 2 ** 31, 2 ** 32 + 1, 2 ** 53 - 1]; return [vals.map(enc), vals.every(v => dec(enc(v)) === v), [0, -1, 1, 2147483647, -2147483648].map(v => [zz(v), uz(zz(v)) === v]), ["", "f", "fo", "foo", "\\u00ff\\u00fe\\u00fd!"].map(b64)];`,
    },
    {
      name: "bitset_sieve_in_uint32array",
      code: `const N = 6000, bits = new Uint32Array(Math.ceil(N / 32)).fill(0xffffffff); const clr = i => { bits[i >>> 5] &= ~(1 << (i & 31)); }, has = i => (bits[i >>> 5] >>> (i & 31) & 1) === 1; clr(0); clr(1);
for (let i = 2; i * i < N; i++) if (has(i)) for (let j = i * i; j < N; j += i) clr(j); let count = 0, last = 0, sum = 0; for (let i = 0; i < N; i++) if (has(i)) { count++; last = i; sum += i; }
return [count, last, sum, bits[0], bits[1], bits[bits.length - 1]];`,
    },
    {
      name: "ieee754_double_and_float_encoders",
      code: `const enc = (x, eb, mb) => { const bias = 2 ** (eb - 1) - 1, s = x < 0 || Object.is(x, -0) ? 1 : 0; x = Math.abs(x); let e, m; if (x !== x) { e = 2 * bias + 1; m = 2 ** (mb - 1); } else if (x === Infinity) { e = 2 * bias + 1; m = 0; } else if (x < 2 ** (1 - bias)) { e = 0; m = x / 2 ** (1 - bias) * 2 ** mb; } else { e = 0; let y = x; while (y >= 2) { y /= 2; e++; } while (y < 1) { y *= 2; e--; } m = (y - 1) * 2 ** mb; e += bias; }
  let b = s + e.toString(2).padStart(eb, "0") + m.toString(2).padStart(mb, "0"), h = ""; for (let i = 0; i < b.length; i += 4) h += parseInt(b.slice(i, i + 4), 2).toString(16); return h; };
return [1, -2, 0.1, -0, 5e-324, 2.225073858507201e-308, 1.7976931348623157e308, NaN, -Infinity, 9007199254740991].map(v => enc(v, 11, 52)).concat([1, 0.1, -0, 3.4028234663852886e38, 1e-40, 16777216].map(v => enc(Math.fround(v), 8, 23)));`,
    },
    {
      name: "rgb_packing_hsl_and_blend_channels",
      code: `const pack = (r, g, b, a = 255) => (a << 24 | r << 16 | g << 8 | b) >>> 0, un = p => [p >>> 16 & 255, p >>> 8 & 255, p & 255, p >>> 24]; const hex = p => "#" + (p & 0xffffff | 0x1000000).toString(16).slice(1);
const hsl = ([r, g, b]) => { r /= 255; g /= 255; b /= 255; const M = Math.max(r, g, b), m = Math.min(r, g, b), d = M - m, l = (M + m) / 2; const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1)); const h = d === 0 ? 0 : M === r ? ((g - b) / d + 6) % 6 : M === g ? (b - r) / d + 2 : (r - g) / d + 4; return [Math.round(h * 60), Math.round(s * 100), Math.round(l * 100)]; };
const mix = (a, b, t) => { const x = un(a), y = un(b); return pack(...x.map((v, i) => Math.round(v + (y[i] - v) * t))); }; const cs = [pack(255, 0, 0), pack(18, 52, 86), pack(200, 220, 10, 128), pack(127, 127, 127, 0)];
return [cs, cs.map(un), cs.map(hex), cs.map(c => hsl(un(c))), hex(mix(cs[0], cs[1], 0.25)), mix(cs[2], cs[3], 0.5), Array.from(new Uint8Array([256, -1, 255.9, 300.5]))];`,
    },

    // Number theory and arbitrary precision
    {
      name: "gcd_modinv_and_chinese_remainder",
      code: `const eg = (a, b) => { let [x, y, u, v] = [1, 0, 0, 1]; while (b) { const q = Math.floor(a / b); [a, b] = [b, a % b]; [x, u] = [u, x - q * u]; [y, v] = [v, y - q * v]; } return [a, x, y]; }; const inv = (a, m) => { const [g, x] = eg(a, m); return g === 1 ? (x % m + m) % m : null; };
const crt = ps => { const N = ps.reduce((a, [, m]) => a * m, 1); return ps.reduce((s, [r, m]) => s + r * (N / m) * inv(N / m % m, m), 0) % N; }; const gcd = (a, b) => b ? gcd(b, a % b) : a;
return [eg(240, 46), inv(3, 11), inv(6, 9), inv(123456, 1000003), crt([[2, 3], [3, 5], [2, 7]]), crt([[1, 1009], [2, 1013], [3, 1019]]), gcd(2 ** 52, 6 ** 20), gcd(1071, 462), [12, 18, 40].reduce((a, b) => a / gcd(a, b) * b)];`,
    },
    {
      name: "mulmod_modpow_and_miller_rabin_above_2_31",
      code: `const mm = (a, b, m) => { let r = 0; a %= m; while (b > 0) { if (b % 2 >= 1) r = (r + a) % m; a = a * 2 % m; b = Math.floor(b / 2); } return r; }; const pm = (b, e, m) => { let r = 1; b %= m; while (e > 0) { if (e % 2) r = mm(r, b, m); b = mm(b, b, m); e = Math.floor(e / 2); } return r; };
const prime = n => { if (n < 4) return n > 1; if (n % 2 === 0) return false; let d = n - 1, s = 0; while (d % 2 === 0) { d /= 2; s++; } outer(); function outer() {} for (const a of [2, 3, 5, 7, 11]) { if (a % n === 0) continue; let x = pm(a, d, n); if (x === 1 || x === n - 1) continue; let c = true; for (let i = 1; i < s && c; i++) { x = mm(x, x, n); if (x === n - 1) c = false; } if (c) return false; } return true; };
return [pm(2, 100, 1000000007), pm(3, 200, 4294967291), mm(4294967290, 4294967290, 4294967291), [561, 2147483647, 2147483649, 4294967291, 4294967297, 3215031751].map(prime)];`,
    },
    {
      name: "bignum_factorial_power_and_fibonacci",
      code: `const B = 1e7; const mul = (a, k) => { let c = 0; const r = a.map(d => { const t = d * k + c; c = Math.floor(t / B); return t % B; }); while (c) { r.push(c % B); c = Math.floor(c / B); } return r; }; const add = (a, b) => { const r = []; let c = 0; for (let i = 0; i < Math.max(a.length, b.length) || c; i++) { const t = (a[i] || 0) + (b[i] || 0) + c; r.push(t % B); c = t >= B ? 1 : 0; } return r; };
const str = a => a.slice().reverse().map((d, i) => i ? String(d).padStart(7, "0") : String(d)).join(""); let f = [1]; for (let i = 2; i <= 60; i++) f = mul(f, i); let p = [1]; for (let i = 0; i < 200; i++) p = mul(p, 2); let x = [0], y = [1]; for (let i = 0; i < 300; i++) [x, y] = [y, add(x, y)];
return [str(f), str(p), str(x), [...str(f)].reduce((s, d) => s + +d, 0)];`,
    },
    {
      name: "collatz_totients_and_perfect_numbers",
      code: `let best = [0, 0], peak = 0; for (let n = 1; n < 1200; n++) { let x = n, c = 1; while (x !== 1) { x = x & 1 ? 3 * x + 1 : x / 2; if (x > peak) peak = x; c++; } if (c > best[1]) best = [n, c]; }
let x = 113383, top = 0, steps = 0; while (x !== 1) { x = x % 2 ? 3 * x + 1 : x / 2; if (x > top) top = x; steps++; }
const phi = n => { let r = n; for (let p = 2; p * p <= n; p++) if (n % p === 0) { while (n % p === 0) n /= p; r -= r / p; } return n > 1 ? r - r / n : r; }; const perf = []; for (let n = 2; n < 500; n++) { let s = 1; for (let d = 2; d * d <= n; d++) if (n % d === 0) s += d * d === n ? d : d + n / d; if (s === n) perf.push(n); }
return [best, peak, top, steps, [1, 36, 97, 1000000, 2147483646].map(phi), perf];`,
    },
    {
      name: "rational_approximation_by_continued_fractions",
      code: `const cf = (x, n) => { const a = []; for (let i = 0; i < n; i++) { const f = Math.floor(x); a.push(f); if (x === f) break; x = 1 / (x - f); } return a; }; const conv = a => { let [h, k, h1, k1] = [1, 0, 0, 1]; return a.map(q => { [h, h1] = [q * h + h1, h]; [k, k1] = [q * k + k1, k]; return h + "/" + k; }); };
const approx = (x, max) => { let lo = [0, 1], hi = [1, 0]; const t = x; while (true) { const m = [lo[0] + hi[0], lo[1] + hi[1]]; if (m[1] > max) break; if (m[0] / m[1] < t) lo = m; else if (m[0] / m[1] > t) hi = m; else return m; } return Math.abs(lo[0] / lo[1] - t) < Math.abs(hi[0] / hi[1] - t) ? lo : hi; };
return [conv(cf(Math.PI, 8)), cf(Math.sqrt(2), 8), conv(cf(3.245, 4)), approx(Math.PI, 1000), approx(0.333, 100), approx(0.75, 10)];`,
    },

    // Floating-point algorithms
    {
      name: "summation_order_kahan_and_running_statistics",
      code: `const xs = []; for (let i = 1; i <= 1000; i++) xs.push((i % 2 ? 1 : -1) / i + (i % 7) * 1e8); const naive = xs.reduce((a, b) => a + b, 0), back = xs.reduceRight((a, b) => a + b, 0); let s = 0, c = 0; for (const x of xs) { const y = x - c, t = s + y; c = t - s - y; s = t; }
let n = 0, m = 0, M2 = 0; for (const x of [2, 4, 4, 4, 5, 5, 7, 9]) { n++; const d = x - m; m += d / n; M2 += d * (x - m); } let t = 0; for (let i = 0; i < 1000; i++) t += 0.1; let h = 0; for (let i = 1; i <= 2000; i++) h += 1 / i;
return [naive, back, s, m, Math.sqrt(M2 / n), M2 / (n - 1), t, h, [1e100, 1, -1e100].reduce((a, b) => a + b)];`,
    },
    {
      name: "matrix_determinant_inverse_and_power",
      code: `const mul = (a, b, m) => a.map(r => b[0].map((_, j) => r.reduce((s, v, k) => m ? (s + v * b[k][j]) % m : s + v * b[k][j], 0))); const I = n => Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => +(i === j)));
const det = a => { a = a.map(r => r.slice()); let d = 1; const n = a.length; for (let i = 0; i < n; i++) { let p = i; for (let r = i + 1; r < n; r++) if (Math.abs(a[r][i]) > Math.abs(a[p][i])) p = r; if (a[p][i] === 0) return 0; if (p !== i) { [a[p], a[i]] = [a[i], a[p]]; d = -d; } d *= a[i][i]; for (let r = i + 1; r < n; r++) { const f = a[r][i] / a[i][i]; for (let c = i; c < n; c++) a[r][c] -= f * a[i][c]; } } return d; };
const inv = a => { const n = a.length, w = a.map((r, i) => [...r, ...I(n)[i]]); for (let i = 0; i < n; i++) { const p = w[i][i]; for (let c = 0; c < 2 * n; c++) w[i][c] /= p; for (let r = 0; r < n; r++) if (r !== i) { const f = w[r][i]; for (let c = 0; c < 2 * n; c++) w[r][c] -= f * w[i][c]; } } return w.map(r => r.slice(n)); }; let F = I(2), b = [[1, 1], [1, 0]]; for (let e = 1000000; e; e >>= 1) { if (e & 1) F = mul(F, b, 10007); b = mul(b, b, 10007); }
const A = [[4, 7, 2], [3, 6, 1], [2, 5, 3]]; return [det(A), det([[1, 2], [2, 4]]), inv(A), mul(A, inv(A)), F, mul(A, I(3))];`,
    },
    {
      name: "float64_matrix_kernel_with_flat_indices",
      code: `const n = 12, a = new Float64Array(n * n), b = new Float64Array(n * n), c = new Float64Array(n * n), f = new Float32Array(n * n); for (let i = 0; i < n * n; i++) { a[i] = (i * 7 % 13) / 3; b[i] = (i * 5 % 11) - 4.5; }
for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { let s = 0; for (let k = 0; k < n; k++) s += a[i * n + k] * b[k * n + j]; c[i * n + j] = s; f[i * n + j] += s * 0.1; f[i * n + j] -= 1 / 3; }
let tr = 0, sum = 0, fs = 0; for (let i = 0; i < n; i++) tr += c[i * (n + 1)]; for (const v of c) sum += v; for (const v of f) fs += v; return [tr, sum, fs, c[5], f[17], c[n * n - 1]];`,
    },
    {
      name: "root_finding_integration_and_ode",
      code: `const newton = a => { let x = a, i = 0; while (true) { const y = (x + a / x) / 2; if (Math.abs(y - x) < 1e-15 * y || ++i > 60) return [y, i]; x = y; } }; const bis = (f, a, b) => { for (let i = 0; i < 80; i++) { const m = (a + b) / 2; if (f(a) * f(m) <= 0) b = m; else a = m; } return a; };
const simp = (f, a, b, n) => { const h = (b - a) / n; let s = f(a) + f(b); for (let i = 1; i < n; i++) s += f(a + i * h) * (i & 1 ? 4 : 2); return s * h / 3; }; let y = 1; const h = 0.01, g = (t, y) => y - t * t + 1; for (let i = 0; i < 100; i++) { const t = i * h, k1 = g(t, y), k2 = g(t + h / 2, y + h / 2 * k1), k3 = g(t + h / 2, y + h / 2 * k2), k4 = g(t + h, y + h * k3); y += h / 6 * (k1 + 2 * k2 + 2 * k3 + k4); }
return [newton(2), newton(1e10), bis(x => x * x * x - x - 2, 1, 2), simp(x => 1 / (1 + x * x), 0, 1, 100) * 4, simp(x => x * x * x - 2 * x, -1, 3, 10), y];`,
    },
    {
      name: "chaotic_iterations_match_bit_for_bit",
      code: `let x = 0.3; for (let i = 0; i < 2000; i++) x = 3.99 * x * (1 - x); let hx = 0.1, hy = 0.1; for (let i = 0; i < 1000; i++) { const t = 1 - 1.4 * hx * hx + hy; hy = 0.3 * hx; hx = t; } let [a, b, c] = [1, 1, 1]; for (let i = 0; i < 2000; i++) { const da = 10 * (b - a), db = a * (28 - c) - b, dc = a * b - 8 / 3 * c; a += da * 0.005; b += db * 0.005; c += dc * 0.005; }
let u = 0.7; for (let i = 0; i < 500; i++) u = Math.abs(1 - u * 1.9 * u) % 1; return [x, hx, hy, a, b, c, u];`,
    },
    {
      name: "n_body_energy_after_fixed_steps",
      code: `const P = [[0, 0, 0, 0, 0, 0, 39.47841760435743], [4.84143144246472, -1.16032004402742, -0.10362204447112, 0.60632639299583, 2.81198684491626, -0.02521836165988, 0.03769367487038], [8.34336671824458, 4.1247985641243, -0.4035234171143, -1.01077434617879, 1.82566237123041, 0.00841576137658, 0.01128632613196]].map(r => r.slice());
const en = () => { let e = 0; P.forEach((b, i) => { e += 0.5 * b[6] * (b[3] * b[3] + b[4] * b[4] + b[5] * b[5]); for (let j = i + 1; j < P.length; j++) { const q = P[j], dx = b[0] - q[0], dy = b[1] - q[1], dz = b[2] - q[2]; e -= b[6] * q[6] / Math.sqrt(dx * dx + dy * dy + dz * dz); } }); return e; }; const e0 = en();
for (let s = 0; s < 200; s++) { for (let i = 0; i < 3; i++) for (let j = i + 1; j < 3; j++) { const b = P[i], q = P[j], dx = b[0] - q[0], dy = b[1] - q[1], dz = b[2] - q[2], d2 = dx * dx + dy * dy + dz * dz, m = 0.01 / (d2 * Math.sqrt(d2)); b[3] -= dx * q[6] * m; b[4] -= dy * q[6] * m; b[5] -= dz * q[6] * m; q[3] += dx * b[6] * m; q[4] += dy * b[6] * m; q[5] += dz * b[6] * m; } for (const b of P) for (let k = 0; k < 3; k++) b[k] += 0.01 * b[k + 3]; }
return [e0, en(), P[1].slice(0, 3)];`,
    },
    {
      name: "mandelbrot_escape_counts",
      code: `const rows = []; for (let y = -8; y <= 8; y += 2) { let row = ""; for (let x = -16; x <= 6; x++) { const cr = x / 8, ci = y / 8; let zr = 0, zi = 0, n = 0; while (n < 35 && zr * zr + zi * zi <= 4) { const t = zr * zr - zi * zi + cr; zi = 2 * zr * zi + ci; zr = t; n++; } row += n.toString(36); } rows.push(row); } return rows;`,
    },
    {
      name: "fft_round_trip_and_integer_convolution",
      code: `const fft = (re, im, inv) => { const n = re.length; for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } } for (let len = 2; len <= n; len <<= 1) { const an = 2 * Math.PI / len * (inv ? -1 : 1); for (let i = 0; i < n; i += len) for (let k = 0; k < len >> 1; k++) { const c = Math.cos(an * k), s = Math.sin(an * k), p = i + k, q = p + (len >> 1), xr = re[q] * c - im[q] * s, xi = re[q] * s + im[q] * c; re[q] = re[p] - xr; im[q] = im[p] - xi; re[p] += xr; im[p] += xi; } } if (inv) for (let i = 0; i < n; i++) { re[i] /= n; im[i] /= n; } };
const poly = (a, b) => { const n = 32, ar = new Float64Array(n), ai = new Float64Array(n), br = new Float64Array(n), bi = new Float64Array(n); ar.set(a); br.set(b); fft(ar, ai, false); fft(br, bi, false); for (let i = 0; i < n; i++) { const r = ar[i] * br[i] - ai[i] * bi[i]; ai[i] = ar[i] * bi[i] + ai[i] * br[i]; ar[i] = r; } fft(ar, ai, true); return Array.from(ar, v => Math.round(v) + 0); };
const naive = (a, b) => { const r = new Array(32).fill(0); a.forEach((x, i) => b.forEach((y, j) => { r[i + j] += x * y; })); return r; }; const a = [3, 1, 4, 1, 5, 9, 2, 6], b = [2, 7, 1, 8, 2, 8]; return [poly(a, b), poly(a, b).join() === naive(a, b).join()];`,
    },
    {
      name: "fixed_point_money_split_without_losing_cents",
      code: `const split = (total, ws) => { const c = Math.round(total * 100), W = ws.reduce((a, b) => a + b, 0); const raw = ws.map(w => c * w / W), out = raw.map(Math.floor); let left = c - out.reduce((a, b) => a + b, 0); raw.map((r, i) => [r - out[i], i]).sort((a, b) => b[0] - a[0] || a[1] - b[1]).slice(0, left).forEach(([, i]) => out[i]++); return out.map(v => v / 100); };
const bank = (x, d) => { const m = 10 ** d, n = +(x * m).toFixed(8), i = Math.floor(n), f = n - i; return (f > 0.5 - 1e-8 && f < 0.5 + 1e-8 ? (i % 2 === 0 ? i : i + 1) : Math.round(n)) / m; }; const pmt = (p, r, n) => { const i = r / 12; let q = 1; for (let k = 0; k < n; k++) q *= 1 + i; return Math.round(p * i * q / (q - 1) * 100) / 100; };
return [split(100, [1, 1, 1]), split(0.05, [1, 1]), split(99999999.99, [3, 2, 7]), [0.125, 0.375, 2.5, 3.5, 1.005].map(v => bank(v, v > 2 ? 0 : 2)), pmt(250000, 0.045, 360)];`,
    },

    // Date: parsing
    {
      name: "date_parse_iso_profiles",
      code: `return ["2024", "2024-03", "2024-03-15", "2024-03-15T10:20Z", "2024-03-15T10:20:30Z", "2024-03-15T10:20:30.1Z", "2024-03-15T10:20:30.123456Z", "2024-03-15T10:20:30+05:30", "2024-03-15T00:00:00-11:00", "2024-03-15T24:00:00Z", "2024-12-31T24:00Z", "+012345-06-07", "-000001-01-01T00:00:00Z", "0000-01-01T00:00:00Z", "+275760-09-13T00:00:00.000Z", "1969-12-31T23:59:59.999Z"].map(Date.parse);`,
    },
    {
      name: "date_parse_rejects_malformed_text",
      code: `return ["", "x", "2024-13-01", "2024-00-10", "2024-01-32", "2024-03-15T25:00Z", "2024-03-15T24:00:01Z", "2024-03-15T10:60Z", "2024-03-15T10:20:60Z", "2024-03-15T10Z", "2024-03-15T", "+275760-09-13T00:00:00.001Z", "2024-03-15T10:20:30.Z", "Infinity", "null", "Foo 5 2024", "2024-W10-1"].map(s => [Date.parse(s), String(new Date(s)), new Date(s).toJSON()]).filter(r => r.join() !== "NaN,Invalid Date," );`,
    },
    {
      name: "date_parse_reads_its_own_output_and_http_dates",
      code: `const bad = []; for (const t of [0, -1000, 951827696000, 1709210096000, 1735689599000]) { const d = new Date(t); for (const s of [d.toISOString(), d.toUTCString(), d.toString(), d.toJSON()]) if (Date.parse(s) !== t) bad.push([t, s]); }
return [bad, Date.parse("Thu, 01 Jan 1970 00:00:00 GMT"), Date.parse("Sun, 06 Nov 1994 08:49:37 GMT"), Date.parse("Dec 25, 1995 13:30 GMT"), Date.parse("25 December 1995 13:30:00 UTC"), Date.parse("Mon, 25 Dec 1995 13:30:00 GMT+0430"), Date.parse("12/25/1995 1:30 PM GMT"), Date.parse("Dec 25 1995 12:05 AM UTC")];`,
    },

    // Date: calendar arithmetic (UTC, so results do not depend on the host time zone)
    {
      name: "civil_calendar_sweep_against_an_independent_formula",
      code: `const dfc = (y, m, d) => { y -= m <= 2; const era = Math.floor(y / 400), yoe = y - era * 400, doy = Math.floor((153 * (m + (m > 2 ? -3 : 9)) + 2) / 5) + d - 1; return era * 146097 + yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy - 719468; }; const bad = []; let n = 0;
for (let y = -400; y <= 2800; y += 37) for (let m = 1; m <= 12; m++) { const days = dfc(m === 12 ? y + 1 : y, m === 12 ? 1 : m + 1, 1) - dfc(y, m, 1); const d = new Date(0); d.setUTCFullYear(y, m - 1, days); const t = dfc(y, m, days) * 864e5; n++; if (d.getTime() !== t || d.getUTCDate() !== days || d.getUTCMonth() !== m - 1 || d.getUTCFullYear() !== y || d.getUTCDay() !== ((dfc(y, m, days) + 4) % 7 + 7) % 7) bad.push([y, m, days, d.getTime()]); }
return [n, bad];`,
    },
    {
      name: "date_utc_carries_overflowing_and_negative_fields",
      code: `const iso = (...a) => new Date(Date.UTC(...a)).toISOString(); return [iso(2024, 0, 0), iso(2024, 1, 30), iso(2023, 1, 29), iso(2024, 14, 1), iso(2024, -1, 1), iso(2024, -13, 31), iso(2024, 0, 1, 25), iso(2024, 0, 1, 0, -1), iso(2024, 0, 1, 0, 0, 86400), iso(2024, 0, 1, 0, 0, 0, -1), iso(2024, 0, 366), iso(2024, 0, -365), iso(2024), iso(2024, 5), iso("2024", "5", "7"), iso(2024, 1.9, 3.9, 4.9), iso(2000, 0, 1, -24 * 365)];`,
    },
    {
      name: "date_utc_two_digit_years_and_missing_values",
      code: `return [Date.UTC(99, 0), Date.UTC(0, 0), Date.UTC(100, 0), Date.UTC(-1, 0), Date.UTC("70", 0), Date.UTC(), Date.UTC(NaN), Date.UTC(2024, undefined), Date.UTC(2024, null), Date.UTC(2024, 0, Infinity), Date.UTC(275760, 8, 13), Date.UTC(275760, 8, 13, 0, 0, 0, 1), Date.UTC(-271821, 3, 20), Date.UTC(-271821, 3, 19, 23, 59, 59, 999), new Date(Date.UTC(5, 6)).getUTCFullYear(), new Date(99, 5, 15, 12).getFullYear(), new Date(100, 5, 15, 12).getFullYear()];`,
    },
    {
      name: "utc_setters_return_time_and_accept_extra_fields",
      code: `const d = new Date("2024-01-31T10:20:30.456Z"), log = []; const s = r => log.push([r === d.getTime(), d.toISOString()]); s(d.setUTCMonth(1)); s(d.setUTCMonth(1, 29)); s(d.setUTCFullYear(2023)); s(d.setUTCFullYear(2020, 1, 29)); s(d.setUTCDate(0)); s(d.setUTCDate(-30)); s(d.setUTCHours(48, 5, 6, 7)); s(d.setUTCMinutes(-5)); s(d.setUTCMinutes(90, 61)); s(d.setUTCSeconds(3600, 1)); s(d.setUTCMilliseconds(-1)); s(d.setUTCMilliseconds("250")); s(d.setTime(1e12)); s(d.setUTCHours(1.9)); return log;`,
    },
    {
      name: "invalid_dates_stay_invalid_until_reset",
      code: `const t = f => { try { return f(); } catch (e) { return e.name; } }; const d = new Date(NaN); const r = [d.setUTCMonth(3), d.setUTCDate(1), d.setUTCHours(5), d.getUTCDay(), t(() => d.toISOString()), d.toJSON(), JSON.stringify({ d }), String(d), d.setUTCFullYear(2024), t(() => d.toISOString())];
const e = new Date(5); r.push(e.setUTCHours(), e.getTime(), e.setTime(7), e.setUTCSeconds("x"), t(() => e.toISOString()), e.setTime(), isNaN(e), new Date(undefined).getTime(), new Date(null).getTime(), new Date(true).getTime(), new Date("").getTime()); return r;`,
    },
    {
      name: "time_values_are_truncated_and_clipped",
      code: `const z = v => Object.is(v, -0) ? "-0" : v; return [1.9, -1.9, -0.5, 8.64e15, 8.64e15 + 1, -8.64e15, -8.64e15 - 1, 1e300].map(v => z(new Date(v).getTime())).concat([new Date(8.64e15).toISOString(), new Date(-8.64e15).toISOString(), new Date(8.64e15).setUTCMilliseconds(1), new Date(-8.64e15).setUTCDate(19), new Date(253402300800000).toISOString(), new Date(-62167219200001).toISOString()]);`,
    },
    {
      name: "add_months_clamps_and_steps_back",
      code: `const add = (iso, n) => { const d = new Date(iso + "T12:00:00Z"), day = d.getUTCDate(); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() + n); d.setUTCDate(Math.min(day, new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate())); return d.toISOString().slice(0, 10); };
const bill = []; for (let i = 0; i < 14; i++) bill.push(add("2023-12-31", i)); return [bill, add("2024-02-29", 12), add("2024-02-29", 48), add("2024-03-31", -1), add("2024-01-15", -25), add("1999-08-31", 1206)];`,
    },
    {
      name: "iso_week_numbers_around_new_year",
      code: `const week = s => { const d = new Date(s + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7)); const y = d.getUTCFullYear(); return y + "-W" + String(Math.ceil(((d - Date.UTC(y, 0, 1)) / 864e5 + 1) / 7)).padStart(2, "0"); }; const out = {}; for (let y = 2018; y <= 2027; y++) out[y] = [y + "-01-01", y + "-01-04", y + "-12-28", y + "-12-31"].map(week); return out;`,
    },
    {
      name: "business_days_holidays_and_calendar_grid",
      code: `const day = 864e5, hol = new Set(["2024-12-25", "2024-12-26", "2025-01-01"]); const key = d => d.toISOString().slice(0, 10); const addBiz = (s, n) => { const d = new Date(s); while (n > 0) { d.setUTCDate(d.getUTCDate() + 1); if (d.getUTCDay() % 6 && !hol.has(key(d))) n--; } return key(d); };
const count = (a, b) => { let c = 0; for (let t = Date.parse(a); t <= Date.parse(b); t += day) { const d = new Date(t); if (d.getUTCDay() % 6 !== 0 && !hol.has(key(d))) c++; } return c; }; const grid = (y, m) => { const first = new Date(Date.UTC(y, m, 1)).getUTCDay(), n = new Date(Date.UTC(y, m + 1, 0)).getUTCDate(); const cells = Array(first).fill("  ").concat(Array.from({ length: n }, (_, i) => String(i + 1).padStart(2))); const rows = []; while (cells.length) rows.push(cells.splice(0, 7).join(" ")); return rows; };
return [addBiz("2024-12-20", 5), addBiz("2024-12-24", 1), count("2024-12-01", "2025-01-31"), grid(2024, 1), grid(2026, 1)];`,
    },
    {
      name: "easter_and_friday_the_13th",
      code: `const easter = y => { const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = b >> 2, e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30, i = c >> 2, k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451), n = h + l - 7 * m + 114; return new Date(Date.UTC(y, Math.floor(n / 31) - 1, n % 31 + 1)); };
let sundays = true; for (let y = 1900; y < 2100; y++) if (easter(y).getUTCDay() !== 0) sundays = false; const f13 = []; for (let m = 0; m < 36; m++) { const d = new Date(Date.UTC(2023, m, 13)); if (d.getUTCDay() === 5) f13.push(d.toUTCString().slice(5, 16)); } return [sundays, [1961, 2000, 2024, 2038].map(y => easter(y).toISOString().slice(5, 10)), f13];`,
    },
    {
      name: "durations_ages_and_relative_time",
      code: `const dur = ms => { const s = Math.trunc(ms / 1000), p = n => String(n).padStart(2, "0"); return (ms < 0 ? "-" : "") + Math.abs(Math.trunc(s / 3600)) + ":" + p(Math.abs(Math.trunc(s / 60) % 60)) + ":" + p(Math.abs(s % 60)); }; const age = (b, n) => { b = new Date(b); n = new Date(n); let y = n.getUTCFullYear() - b.getUTCFullYear(); const m = n.getUTCMonth() - b.getUTCMonth(); if (m < 0 || m === 0 && n.getUTCDate() < b.getUTCDate()) y--; return y; };
const rel = (a, b) => { const d = (new Date(b) - new Date(a)) / 1000; for (const [u, n] of [["year", 31536000], ["month", 2592000], ["day", 86400], ["hour", 3600], ["minute", 60], ["second", 1]]) if (Math.abs(d) >= n) { const v = Math.round(d / n); return v + " " + u + (Math.abs(v) === 1 ? "" : "s"); } return "now"; };
return [dur(3661000), dur(-5999), dur(new Date("2024-03-01") - new Date("2024-02-28")), age("2000-02-29", "2024-02-28"), age("2000-02-29", "2024-02-29"), age("1990-12-31", "2024-01-01"), rel("2024-01-01", "2025-06-01"), rel("2024-01-01T00:00:00Z", "2023-12-31T22:00:00Z"), rel("2024-01-01", "2024-01-01")];`,
    },
    {
      name: "local_fields_round_trip_and_overflow",
      code: `const f = d => [d.getFullYear(), d.getMonth(), d.getDate(), d.getDay(), d.getHours(), d.getMinutes(), d.getSeconds(), d.getMilliseconds()]; const a = new Date(2024, 1, 29, 13, 45, 50, 123), b = new Date(a); b.setMonth(b.getMonth() + 12); const c = new Date(a.getTime()); c.setDate(c.getDate() + 366); c.setHours(12, 0, 0, 0); const e = new Date(2024, 0, 31, 12); e.setMonth(1); const g = new Date(2024, 5, 15, 12); g.setFullYear(2025, 0, 10); g.setMinutes(75); g.setSeconds(-1); g.setMilliseconds(1500);
return [f(a), f(b), f(c), f(e), f(g), a.getTime() === new Date(...f(a).slice(0, 3), ...f(a).slice(4)).getTime(), new Date(2024, 5, 15, 12) - new Date(2024, 5, 14, 12)];`,
    },
    {
      name: "dates_as_operands_sort_keys_and_json",
      code: `const ds = ["2024-03-01", "2023-12-31", "2024-02-29T12:00:00Z"].map(s => new Date(s)); const sorted = [...ds].sort((a, b) => a - b).map(d => d.toISOString()); const min = new Date(Math.min(...ds)), avg = new Date(ds.reduce((s, d) => s + +d, 0) / 3); const o = JSON.parse(JSON.stringify({ at: ds[0], list: [ds[1], null] }), (k, v) => typeof v === "string" && /^\\d{4}-/.test(v) ? new Date(v) : v); const by = new Map(ds.map(d => [d.getTime(), d.getUTCDate()]));
return [sorted, min.toISOString(), avg.toISOString(), o.at instanceof Date, o.at.getTime() === ds[0].getTime(), o.list[1], ds[0] > ds[1], ds[0] == new Date(ds[0]), +ds[0] === +new Date(ds[0]), by.get(Date.parse("2024-03-01")), typeof (ds[0] + 1), ds[0] - 1, ds[0] / 864e5, JSON.stringify(ds)];`,
    },
    {
      name: "julian_day_excel_serial_and_unix_seconds",
      code: `const jd = d => d / 864e5 + 2440587.5, fromJd = j => new Date(Math.round((j - 2440587.5) * 864e5)), serial = d => Math.round((d - Date.UTC(1899, 11, 30)) / 864e5), epoch = s => { const d = new Date(0); d.setUTCSeconds(s); return d.toISOString(); };
return [jd(new Date(0)), jd(new Date("2000-01-01T12:00:00Z")), fromJd(2460000.25).toISOString(), serial(new Date("2024-01-01")), serial(new Date("1970-01-01")), epoch(1700000000), epoch(-1), epoch(2147483648), epoch(4294967296), Math.floor(new Date("2038-01-19T03:14:08Z") / 1000) | 0];`,
    },

    // Async
    {
      name: "numbers_survive_awaits_across_int_boundaries",
      async: true,
      code: `let n = 2147483645; const o = { n: -2147483646 }; const step = async v => v + 1; const seen = []; for (let i = 0; i < 5; i++) { n = await step(n); o.n -= await 1; seen.push([n, o.n, n | 0]); } const parts = await Promise.all([0.1, 0.2, -0, NaN, 2 ** 53].map(async (v, i) => (await v) * (i + 1))); return [seen, parts.map(v => Object.is(v, -0) ? "-0" : v), await Promise.all([1, 2, 3].map(async v => v ** 21))];`,
    },
    {
      name: "retry_backoff_with_virtual_clock_and_seeded_jitter",
      async: true,
      code: `let clock = Date.UTC(2024, 1, 28, 23, 59, 59), seed = 1; const rnd = () => (seed = seed * 48271 % 2147483647) / 2147483647; const sleep = async ms => { clock += ms; }; const log = []; const call = async (f, max) => { for (let i = 0; ; i++) try { return await f(i); } catch (e) { if (i >= max) throw e; const ms = Math.min(30000, 2 ** i * 1000) * (0.5 + rnd() / 2); log.push(Math.round(ms)); await sleep(Math.round(ms)); } };
const v = await call(async i => { if (i < 6) throw new Error("busy"); return i; }, 8); const err = await call(async () => { throw new RangeError("down"); }, 2).catch(e => e.name); return [v, err, log, new Date(clock).toISOString()];`,
    },
    {
      name: "hypot_two_args_does_not_overflow_or_underflow",
      code: "const h = (a, b) => Math.hypot(a, b); const c = (v, w) => Math.abs(v / w - 1) < 1e-12; return [c(h(3e200, 4e200), 5e200), c(h(3e-200, 4e-200), 5e-200), h(0, 1e200), h(1.7976931348623157e308, 0), h(5e-324, 0)];",
    },
    {
      name: "hypot_two_args_infinity_beats_nan",
      code: "const h = (a, b) => Math.hypot(a, b); return [h(Infinity, NaN), h(NaN, -Infinity), h(undefined, Infinity), h(NaN, 1)];",
    },
    {
      name: "tiny_numbers_in_binary_and_hex_keep_all_digits",
      code: "const min = (5e-324).toString(2); return [(2 ** -300).toString(16), (0.001).toString(2), (1.5 * 2 ** -80).toString(4), min.length, min.slice(-3)];",
    },
    {
      name: "radix_fraction_last_digit_is_rounded",
      code: "return [(0.1).toString(36), (0.8094).toString(12), (0.7389).toString(12), (0.3185).toString(15), (0.1237).toString(3), (0.4666).toString(3)];",
    },
    {
      name: "large_radix_strings_round_once",
      code: "return [parseInt('1100010010000000001011110000000001000000001110111110011101000', 2), parseInt('100000000000008001', 16), Number('0x100000000000008001'), Number('0b1100010010000000001011110000000001000000001110111110011101000'), Number('0o150300000500701133204100')];",
    },
    {
      name: "large_radix_literals_round_once",
      code: "return [0x10000007006c94800a3700b, 0x1b00d80800000080400, 0x100009d88508008044516, 0o11101446006000003020001001];",
    },
    {
      name: "epoch_milliseconds_as_a_date_field",
      code: "const d = new Date(0); d.setUTCMilliseconds(1700000000123); const e = new Date(0); const r = e.setUTCSeconds(0, 1700000000123); return [d.getTime(), r, Date.UTC(1970, 0, 1, 0, 0, 0, 1700000000123)];",
    },
    {
      name: "date_utc_truncates_the_year_before_the_1900_rule",
      code: "return [Date.UTC(99.5, 0), Date.UTC(-0.5, 0), new Date(99.9, 5, 15, 12).getFullYear()];",
    },
    {
      name: "negative_years_print_with_at_least_four_digits",
      code: "return [new Date(-62198755200000).toUTCString(), new Date(Date.UTC(-44, 2, 15)).toUTCString(), new Date(Date.UTC(-12345, 5, 1)).toUTCString()];",
    },
    {
      name: "mail_and_log_timestamps_with_offsets_parse",
      code: "return ['Tue, 05 Mar 2024 10:20:30 +0200', 'Tue, 5 Mar 2024 10:20:30 -0800', '2024-03-15 10:20:30 +0200', '2024-03-15 10:20:30 UTC', 'Tue, 05 Mar 2024 10:20:00 EST', 'Tue, 05 Mar 2024 10:20:00 PDT'].map(s => Date.parse(s));",
    },
    {
      name: "unpadded_and_dashed_dates_parse",
      code: "return ['2024-3-5', '2024-3-15 08:49:37', '2024.03.15', '15-Mar-2024'].map(s => { const d = new Date(s); return [d.getFullYear(), d.getMonth(), d.getDate(), d.getHours()]; });",
    },
    {
      name: "iso_fraction_longer_than_nine_digits",
      code: "return ['2024-03-15T10:20:30.1234567890Z', '2024-03-15T10:20:30.999999999999Z'].map(s => Date.parse(s));",
    },
    {
      name: "iso_rejects_one_digit_hours_comma_and_year_minus_zero",
      code: "return [Date.parse('2024-03-15T7:20:00Z'), Date.parse('2024-03-15T10:20:30,5Z'), Date.parse('-000000-01-01T00:00:00Z')];",
    },
    {
      name: "date_constructor_and_setters_use_valueOf",
      code: "const m = { valueOf() { return 1700000000000; } }; const five = { valueOf() { return 5; } }; const boom = { valueOf() { throw new RangeError('no'); } }; const t = f => { try { return String(f()); } catch (e) { return e.name; } }; return [new Date(m).getTime(), new Date({ toString() { return '2024-01-01'; } }).getTime(), Date.UTC({ valueOf() { return 2024; } }, 0), new Date(0).setUTCHours(five), new Date(0).setTime(five), t(() => new Date(boom)), t(() => Date.UTC(2024, boom)), t(() => new Date(0).setUTCDate(boom))];",
    },
    {
      name: "number_methods_reject_other_receivers",
      code: "const t = f => { try { return f(); } catch (e) { return e.name; } }; const { toString, valueOf } = Number.prototype; return [toString.call(255, 16), t(() => toString.call('x')), t(() => toString.call({})), t(() => valueOf.call({})), t(() => valueOf.call('7'))];",
    },
    {
      name: "math_constants_and_functions_are_not_enumerable",
      code: "const seen = []; for (const k in Math) seen.push(k); return [seen, Object.keys(Math), JSON.stringify({ Math }), { ...Math }];",
    },
    {
      name: "numeric_and_date_builtins_report_length",
      code: "return [Date.length, Date.UTC.length, Math.max.length, Math.atan2.length, Math.floor.length, parseInt.length, Number.length, (1).toFixed.length];",
    },
    {
      name: "number_formatting_counts_towards_max_steps",
      mode: "bloodjs_limit",
      bloodjsArgs: ["--max-steps", "200000"],
      timeoutMs: 5000,
      code: "let s; while (true) { s = 1.7e308.toString(3); }",
      expectError: ["StepBudgetExceeded"],
    },
    {
      name: "exact_digit_formatting_counts_towards_max_steps",
      mode: "bloodjs_limit",
      bloodjsArgs: ["--max-steps", "2000000"],
      timeoutMs: 5000,
      code: "let s; while (true) { s = 5e-324.toPrecision(100); }",
      expectError: ["StepBudgetExceeded"],
    },
    {
      name: "radix_digits_above_two_to_the_53rd",
      code: "return [[16439944880143744, 12], [186456015257082370, 27], [2 ** 60, 3], [2 ** 56 + 16, 16], [1e21, 36], [-9.479043968001545e23, 29], [1.7976931348623157e308, 7]].map(([v, r]) => v.toString(r));",
    },
    {
      name: "radix_rounding_carries_into_the_integer_part",
      code: "return [(0.9999999999999999).toString(3), (1 - 2 ** -53).toString(10), (0.99999999999999989).toString(36), (15.999999999999998).toString(16), (8.999999999999998).toString(9), (5e-324).toString(36), (2.2250738585072014e-308).toString(5).length];",
    },
    {
      name: "loose_dates_in_every_common_order",
      code: "return ['March 7, 2024 5:06 PM', '7 March 2024 17:06', '3/7/2024, 5:06:07 pm', '3-7-24', '7-Mar-24', 'Mar 2024', '12:30 3/7/2024', '3/7/2024 12:05 am', '2024/3/7 10:20:30.5', '3/7/2024, 5:06:07\u202fPM', '13:00 pm 3/7/2024', 'x 2024', '2024 x', '32/1/2024'].map(s => { const d = new Date(s); return [d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes(), d.getSeconds(), d.getMilliseconds()]; });",
    },
    {
      name: "strict_iso_dates_refuse_near_misses",
      code: "return ['2024-02-30T00:00Z', '2024-13-01', '2024-02-32', '+275760-09-13T00:00:00.001Z', '+275760-09-13', '2024-03-15T24:00Z', '2024-03-15T24:00:01Z', '2024-03-15T10:20:30.Z', '-000001-01-01'].map(s => Date.parse(s));",
    },
    {
      name: "date_setters_convert_every_argument_in_order",
      code: "const log = [], v = n => ({ valueOf() { log.push(n); return n; } }); const d = new Date(0); d.setUTCHours(v(1), v(2), v(3), v(4)); const r = [d.getTime(), Date.UTC(v(2024), v(5), v(6))]; const e = new Date([2024, 3, 1]); return [r, log, e.getFullYear(), new Date([0]).getFullYear(), new Date(new Date(5)).getTime()];",
    },
    {
      name: "borrowed_number_methods_keep_their_identity",
      code: "const { toFixed } = Number.prototype; const t = f => { try { return f(); } catch (e) { return e.name; } }; return [(1).toFixed === toFixed, toFixed.name, toFixed.call(2.345, 1), t(() => toFixed.call('2')), t(() => toFixed.call([2])), t(() => toFixed()), Object.getPrototypeOf(1) === Number.prototype];",
    },
    {
      name: "arrays_convert_to_numbers",
      code: "const f = v => [+v, v * 2, v - 1, v < 5, v == 5, isNaN(v), Math.max(v, 1)]; return [[], [5], ['0x10'], [[3]], [null], [1, 2], ['x'], new Uint8Array([5]), new Float64Array([1.5]), new Uint8Array(0), new Uint8Array(2)].map(f);",
    },
    ...[
      ["number_to_text_radix_2", "s = 1.7e308.toString(2)"],
      ["array_to_number", "s = +a"],
      ["array_less_than", "s = a < 'x'"],
      ["array_loosely_equal", "s = a == 'x'"],
      ["array_to_text", "s = a + ''"],
      ["typed_array_to_text", "s = t + ''"],
      ["typed_array_less_than", "s = t < 'x'"],
      ["array_in_a_math_call", "s = Math.sqrt(a)"],
      ["json_of_a_long_array", "s = JSON.stringify(a)"],
      ["json_key_list", "s = JSON.stringify({}, keys)"],
      ["json_that_fails_late", "try { JSON.stringify(ring); } catch (e) { s = e; }"],
    ].map(([name, step]) => ({
      name: "steps_are_charged_for_" + name,
      mode: "bloodjs_limit",
      bloodjsArgs: ["--max-steps", "500000", "--max-mem", "268435456"],
      timeoutMs: 5000,
      code: `const a = Array(2000).fill(1.2345678901234567e-300), t = new Float64Array(a), keys = Array.from({ length: 5000 }, (_, i) => 'k' + i), ring = [a]; ring.push(ring); let s; while (true) { ${step}; }`,
      expectError: ["StepBudgetExceeded"],
    })),
  ],
};
