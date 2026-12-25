// Programs JavaScript refuses before running a single line, next to valid ones that look almost the same.
// A test in `refused` passes when Node and BloodJS both reject the source up front.
const refused = {
  // Names
  let_eval: "let eval = 1;",
  let_arguments: "let arguments = 1;",
  function_named_eval: "function eval() {}",
  parameter_named_arguments: "function f(arguments) {}",
  arrow_parameter_named_eval: "const f = eval => 1;",
  catch_parameter_named_eval: "try {} catch (eval) {}",
  class_named_static: "class static {}",
  assign_eval: "eval = 1;",
  assign_arguments: "function f() { arguments = 1; }",
  compound_assign_arguments: "function f() { arguments += 1; }",
  logical_assign_eval: "eval ||= 1;",
  increment_arguments: "function f() { arguments++; }",
  decrement_eval_prefix: "--eval;",
  destructure_into_eval: "[eval] = [1];",
  destructure_shorthand_arguments: "({ arguments } = {});",
  declare_shorthand_eval: "const { eval } = {};",
  var_public: "var public = 1;",
  let_let: "let let = 1;",
  let_static: "let static = 1;",
  var_yield: "var yield = 1;",
  let_await: "let await = 1;",
  var_enum: "var enum = 1;",
  assign_implements: "implements = 1;",
  read_interface: "const x = typeof interface;",
  shorthand_property_package: "const o = { package };",
  shorthand_property_true: "const o = { true };",
  shorthand_pattern_private: "const { private } = {};",
  import_reserved_name: "import { static } from 'x';",
  extends_reserved_name: "class A extends protected {}",
  with_statement: "with ({}) {}",
  delete_variable: "var x; delete x;",
  delete_variable_in_parentheses: "var x; delete (x);",
  // Import and export
  export_in_block: "{ export const a = 1; }",
  export_in_function: "function f() { export const a = 1; }",
  import_in_block: "{ import 'x'; }",
  import_and_let_same_name: "import { a } from 'x'; let a;",
  // Escapes and characters of names
  escaped_keyword_as_name: String.raw`var v\u0061r = 1;`,
  escaped_keyword_as_shorthand: String.raw`({ v\u0061r });`,
  escaped_keyword: String.raw`n\u0065w Object;`,
  escaped_operator: String.raw`typ\u0065of 1;`,
  escaped_else: String.raw`if (1) {} \u0065lse {}`,
  escaped_async_method: String.raw`({ \u0061sync m() {} });`,
  escaped_getter: String.raw`({ g\u0065t m() {} });`,
  escaped_static: String.raw`class A { st\u0061tic m() {} }`,
  escaped_of: String.raw`for (var x \u006ff []) ;`,
  escaped_let: String.raw`l\u0065t
    a`,
  escape_without_digits: String.raw`var a\u = 1;`,
  escape_with_empty_braces: String.raw`var a\u{} = 1;`,
  escape_of_a_digit_first: String.raw`var \u0030a = 1;`,
  escape_of_a_minus: String.raw`var a\u002d = 1;`,
  escape_beyond_unicode: String.raw`var a\u{110000} = 1;`,
  escaped_surrogates: String.raw`var \ud83d\ude00 = 1;`,
  emoji_in_a_name: "var a😀 = 1;",
  joiner_first_in_a_name: "var \u200da = 1;",
  zero_width_space: "var a\u200b= 1;",
  digit_first_in_a_group_name: "/(?<1a>a)/;",
  emoji_in_a_group_name: "/(?<a😀>a)/;",
  // super
  super_as_name: "var super = 1;",
  super_alone_in_a_method: "({ m() { return super; } });",
  new_super_call: "class A extends Object { constructor() { new super(); } }",
  super_with_private_name: "class A extends Object { #x; m() { return super.#x; } }",
  catch_pattern_and_let_same_name: "try {} catch ([a]) { let a; }",
  string_escape_8: String.raw`'\8';`,
  string_escape_9: String.raw`'\9';`,
  string_escape_1: String.raw`'\1';`,
  string_escape_07: String.raw`'\07';`,
  template_escape_1: "`\\1`;",
  code_point_escape_too_large: String.raw`'\u{110000}';`,
  hex_escape_too_short: String.raw`'\xg';`,
  // Rest elements
  rest_parameter_with_comma: "function f(...a,) {}",
  rest_parameter_not_last: "function f(...a, b) {}",
  rest_parameter_with_default: "function f(...a = []) {}",
  rest_element_with_comma: "let [...a,] = [1];",
  rest_property_with_comma: "let { ...a, } = {};",
  assignment_rest_with_comma: "let a; [...a,] = [1];",
  // 'use strict' beside parameters that are not plain names
  use_strict_with_default: "function f(a = 1) { 'use strict'; }",
  use_strict_with_rest: "function f(...a) { \"use strict\"; }",
  use_strict_with_pattern: "function f({ a }) { 'use strict'; }",
  use_strict_in_arrow: "const f = (a = 1) => { 'use strict'; };",
  use_strict_in_method: "const o = { m(a = 1) { 'use strict'; } };",
  use_strict_second_directive: "function f(a = 1) { 'x'; 'use strict'; }",
  // Names declared twice
  let_twice: "let x; let x;",
  let_and_var: "let x; var x;",
  var_and_let: "var x; let x;",
  const_and_function_in_function: "function f() { const a = 1; function a() {} }",
  parameter_and_let: "function f(a) { let a; }",
  parameter_and_let_with_default: "function f(a, b = 1) { let a = 1; }",
  arrow_parameter_and_let: "const f = a => { let a; };",
  parameters_same_name: "function f(a, a) {}",
  arrow_parameters_same_name: "const f = (a, a) => 1;",
  parameter_and_pattern_same_name: "function f({ a }, a) {}",
  two_patterns_same_name: "function f({ a }, [a]) {}",
  one_pattern_same_name: "function f([a, a]) {}",
  rest_and_pattern_same_name: "function f({ a }, ...a) {}",
  pattern_repeats_a_name: "let [a, a] = [];",
  catch_parameter_and_let: "try {} catch (e) { let e; }",
  catch_parameter_and_function: "try {} catch (e) { function e() {} }",
  catch_pattern_and_var: "try {} catch ([e]) { var e; }",
  block_function_twice: "{ function a() {} function a() {} }",
  block_function_then_let: "{ function a() {} let a; }",
  block_let_then_function: "{ let a; function a() {} }",
  yield_outside_generator: "function f() { yield 1; }",
  yield_in_parameters: "function* g(a = yield) {}",
  yield_in_arrow_in_generator: "function* g() { (() => yield 1)(); }",
  yield_as_arrow_parameter: "function* g() { (yield) => 1; }",
  yield_as_generator_name: "function* yield() {}",
  yield_star_on_new_line: "function* g() { yield\n* 2; }",
  yield_as_operand: "function* g() { 1 + yield 2; }",
  yield_after_unary: "function* g() { void yield; }",
  generator_constructor: "class A { *constructor() {} }",
  generator_property_without_body: "({ *a: 1 });",
  generator_getter: "({ get *a() {} });",
  generator_arrow: "const f = *() => 1;",
  await_in_generator: "function* g() { await 1; }",
  for_await_in_plain_function: "function f() { for await (const x of []); }",
  for_await_in: "async function f() { for await (const x in {}); }",
  for_await_with_three_parts: "async function f() { for await (let i = 0; i < 1; i++); }",
  for_await_without_loop_head: "async function f() { for await (const x); }",
  await_in_async_generator_parameters: "async function* g(a = await 1) {}",
  block_function_and_var: "{ function a() {} var a; }",
  block_function_and_nested_var: "{ function a() {} { var a; } }",
  switch_function_twice: "switch (1) { case 1: function a() {} case 2: function a() {} }",
  switch_let_twice: "switch (1) { case 1: let a; break; case 2: let a; }",
  class_twice: "class A {} class A {}",
  loop_binding_and_var: "for (let i = 0; ;) { var i; }",
  // Loops and jumps
  for_async_of: "let async; for (async of [1]);",
  for_of_with_initializer: "for (let x = 1 of []);",
  for_of_two_bindings: "for (let x, y of []);",
  for_in_two_bindings: "for (let x, y in {});",
  break_outside_loop: "break;",
  continue_outside_loop: "continue;",
  continue_in_switch: "switch (1) { case 1: continue; }",
  break_across_function: "for (;;) { (() => { break; })(); }",
  let_as_branch: "if (1) let x;",
  function_as_loop_body: "while (0) function f() {}",
  class_as_branch: "if (1) class A {}",
  // Assignment targets
  assign_to_sum: "let a, b; a + b = 1;",
  assign_to_number: "1 = 2;",
  assign_to_this: "this = 1;",
  assign_to_null: "null = 1;",
  assign_to_typeof: "let x; typeof x = 1;",
  assign_to_optional: "let a; a?.b = 1;",
  assign_to_object_in_parentheses: "let a; ({ a }) = 1;",
  increment_number: "1++;",
  increment_twice: "let a; ++a++;",
  pattern_with_literal_target: "({ a: 1 } = 1);",
  shorthand_default_outside_pattern: "({ a = 1 });",
  // Declarations without a value
  const_without_value: "const x;",
  loop_const_without_value: "for (const x; ;) {}",
  pattern_without_value: "let [a];",
  // Classes, super and new
  new_target_outside_function: "new.target;",
  super_call_in_base_class: "class A { constructor() { super(); } }",
  super_call_in_method: "({ a() { super(); } });",
  super_member_in_function: "function f() { super.x; }",
  super_call_in_nested_function: "class B {} class A extends B { constructor() { function f() { super(); } } }",
  new_optional_chain: "let a; new a?.b();",
  private_name_not_declared: "class A { m() { this.#b; } }",
  getter_with_parameter: "({ get a(b) {} });",
  setter_without_parameter: "({ set a() {} });",
  setter_with_rest: "({ set a(...b) {} });",
  await_in_plain_function: "function f() { await 1; }",
  // Operators and literals
  nullish_mixed_with_or: "let a, b, c; a ?? b || c;",
  negative_base_of_power: "-1 ** 2;",
  legacy_octal: "010;",
  leading_zero_decimal: "089;",
  separator_twice: "1__0;",
  separator_last: "1_;",
  separator_after_zero: "0_1;",
  binary_digit_2: "0b12;",
  octal_digit_8: "0o8;",
  identifier_after_number: "3in [];",
  member_of_integer: "1.toString();",
  empty_template_expression: "`${}`;",
  empty_parentheses: "();",
  trailing_comma_in_parentheses: "(1, 2,);",
  newline_after_throw: "throw\n1;",
  newline_before_arrow: "let f = ()\n=> 1;",
  call_of_arrow_without_parentheses: "() => {}();",
  arrow_as_operand: "() => {} || 1;",
  regexp_unclosed_group: "/(/;",
  regexp_flag_twice: "/a/gg;",
  regexp_unknown_flag: "/a/x;",
  regexp_across_lines: "/a\n/;",
  string_across_lines: "'a\nb';",
  html_comment: "<!-- x",
};

const T = (name, code) => ({ name, strict: true, code });

export default {
  id: "17_early_errors",
  title: "Early Errors & Their Valid Lookalikes",
  spec: "ECMA-262 §5.2.1, §12, §13.1.1, §14.2.1, §14.15.1, §15.1.1, §15.2.1, §16.2.1",
  tests: [
    ...Object.entries(refused).map(([name, code]) => ({ name: `refuses_${name}`, mode: "syntax_error", code })),
    T("reserved_words_are_fine_as_property_names", `
      const o = { eval: 1, arguments: 2, static: 3, yield: 4, enum: 5, public: 6, let: 7, await: 8, class: 9, with: 10 };
      const { eval: a, static: b, class: c } = o; class K { static static() { return "s"; } static eval = 1; }
      return [o.eval + o.arguments + o.static + o.yield + o.enum + o.public + o.let + o.await + o.class + o.with, a, b, c, K.static(), K.eval];`),
    T("contextual_words_are_fine_as_names", `
      let of = 1, from = 2, async = 3, get = 4, set = 5, as = 6; const o = { of, from, async, get, set, as };
      for (of of [7]); for (async in { k: 1 }); return [o, of, async];`),
    T("catch_parameter_may_be_repeated_by_var_or_shadowed_deeper", `
      let r; try { throw 1; } catch (e) { var e; { let e = 2; r = e; } r += e; } return r;`),
    T("functions_and_vars_may_repeat_in_a_function_body", `
      function f(a) { var a; function g() { return 1; } function g() { return 2; } var h = 3; var h; return [a, g(), h]; } return f(5);`),
    T("static_block_is_a_function_body", `
      const r = []; class A { static { var a = 1; function g() { return a; } r.push(g()); } } return r;`),
    T("same_name_in_a_nested_block_is_fine", `
      const r = []; let a = 0; { function a() { return 1; } r.push(a()); { let a = 2; r.push(a); } } r.push(a);
      switch (1) { case 1: { let b = 3; r.push(b); } case 2: { let b = 4; r.push(b); } } return r;`),
    T("use_strict_with_plain_parameters", `
      function f(a, b) { "use strict"; return a + b; } const g = a => { 'use strict'; return a; };
      function h(a = 1) { "use " + "strict"; return a; } return [f(1, 2), g(3), h()];`),
    T("delete_of_members_and_other_values", `
      const o = { a: 1, b: 2 }; return [delete o.a, delete o["b"], delete o.missing, delete 1, Object.keys(o).length];`),
    T("shorthand_undefined_nan_and_infinity", `
      const o = { undefined, NaN, Infinity }; return [Object.keys(o), o.undefined === undefined, o.NaN !== o.NaN, o.Infinity];`),
    T("names_like_the_parsers_own_temporaries", `
      var __d0 = "x", __d1 = "y"; const { a, b = __d1 } = { a: __d0 }; const f = ({ c }, [d]) => [__d0, __d1, c, d];
      class __d2 { me() { return __d2.name; } } return [a, b, f({ c: 1 }, [2]), new __d2().me()];`),
    T("debugger_does_nothing", `let x = 1; debugger; if (x) debugger
      x++; return x;`),
    T("trailing_commas_where_allowed", `
      function f(a, b,) { return [a, b]; } const [x, , y,] = [1, 2, 3,]; const { p, } = { p: 4, }; return [f(1, 2,), x, y, p];`),
    T("escapes_in_names", String.raw`
      var \u0061b = 1, a\u{63} = 2, a\u0030 = 3; const o = { v\u0061r: 4, \u{69}f: 5, g\u0065t: 6, \u0061sync: 7 };
      class A { static #\u0061 = 8; static st\u0061tic = 9; static g() { return this.#a; } } const { \u0061sync, v\u0061r: d } = o;
      l\u006fop: for (;;) { break loop; } function f\u{000000066}() {} return [ab, ac, a0, Object.keys(o), o.\u0069f, A.g(), A.static, async, d, ff.name];`),
    T("names_in_all_scripts", `
      var ℘ = 1, ก = 2, 𠮷 = 3, 𝒜b = 4, a\u200cb = 5, a\u200d = 6, e\u0301 = 7, ℮ = 8, אב = 9, नमस्ते = 10; class A { static #ℼ = 11; static g() { return this.#ℼ; } }
      return [℘ + ก + 𠮷 + 𝒜b, a\u200cb, a\u200d, e\u0301, ℮, אב, नमस्ते, A.g(), typeof ab, "aa".replace(/(?<ก℘>a)\\k<ก℘>/, "[$<ก℘>]")];`),
    T("all_spaces_of_the_standard", `
      return\u00a0[1,\u1680 2,\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200a 3,\u202f 4,\u205f 5,\u3000 6,\ufeff 7];`),
    T("pattern_targets_that_are_members_of_literals", `
      const r = []; const p = x => { r.push(x); return {}; };
      [{ set x(v) { r.push(v); } }.x, [].y, p("a").z] = [1, 2, 3]; ({ a: { set x(v) { r.push(v); } }["x"] } = { a: 4 });
      for ({ set x(v) { r.push(v); } }.x of [5, 6]); return r;`),
    T("computed_pattern_key_and_rest", `
      const k = { toString() { return "a"; } }; const { [k]: a, ...r } = { a: 1, b: 2 }; let c, s; ({ [k]: c, ...s } = { a: 3, b: 4 }); return [a, r, c, s];`),
    T("catch_pattern_does_not_see_the_block", `
      let x = "outside"; try { throw []; } catch ([a = () => x]) { let x = "inside"; return [a(), x]; }`),
    T("in_between_question_mark_and_colon_of_a_loop_head", `
      const o = { a: 1 }; const r = []; for (let i = 0 ? 1 : 2; i < 4; i++) r.push(i); for (let i = 1 ? "a" in o : 0; i; i = false) r.push(i); return r;`),
    T("symbol_equals_object_that_gives_it", `
      const s = Symbol("a"), o = { [Symbol.toPrimitive]: () => s }; return [s == o, o == s, s != o, Symbol("a") == o, o == "a"];`),
    T("static_prototype_accessor_is_refused", `
      const r = []; for (const f of [() => class { static get ["prototype"]() {} }, () => class { static set ["proto" + "type"](v) {} }]) { try { f(); r.push("no"); } catch (e) { r.push(e.name); } } return r;`),
    T("wrong_result_of_a_derived_constructor_passes_its_catch", `
      class B {} class A extends B { constructor() { super(); try { return 0; } catch (e) { return {}; } } } try { new A(); return "no"; } catch (e) { return e.name; }`),
    T("escapes_that_look_like_octal", String.raw`return ["\0", "\0a", "\x31", "\u{31}", "a\
b"];`),
  ],
};
