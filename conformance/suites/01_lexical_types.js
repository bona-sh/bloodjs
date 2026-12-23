export default {
  id: "01_lexical_types",
  title: "Lexical Grammar & Primitive Types",
  spec: "ECMA-262 §11–§12, §6.1",
  tests: [
    // Numeric literals
    {
      name: "decimal_and_float_literals",
      code: "return [0, 42, 3.14, .5, 5., 1e5, 1.5e-2, 2E+3];",
    },
    {
      name: "hex_literals",
      code: "return [0x0, 0xff, 0X1A, 0xdeadbeef];",
    },
    {
      name: "octal_literals",
      code: "return [0o0, 0o755, 0O10, 0o77];",
    },
    {
      name: "binary_literals",
      code: "return [0b0, 0b101010, 0B1111, 0b10000000];",
    },
    {
      name: "numeric_separators_decimal",
      code: "return [1_000_000, 1_2.3_4, 1_0e1_0];",
    },
    {
      name: "numeric_separators_radix",
      code: "return [0xff_ff, 0b1010_0101, 0o7_5_5];",
    },

    // String & escape sequences
    {
      name: "string_basic_escapes",
      code: `const s = "a\\nb\\rc\\td\\\\e\\'f\\"g"; return [s.length, s.charCodeAt(1), s.charCodeAt(3), s.charCodeAt(5), s.charCodeAt(7)];`,
    },
    {
      name: "string_null_escape",
      code: `const s = "a\\0b"; return [s.length, s.charCodeAt(1)];`,
    },
    {
      name: "string_hex_escape",
      code: `return "\\x41\\x62\\x7a";`,
    },
    {
      name: "string_unicode_bmp_escape",
      code: `return "\\u0041\\u00e9\\u03b1";`,
    },
    {
      name: "string_unicode_codepoint_escape",
      code: `const s = "\\u{41}\\u{1F600}"; return [s.length, s.charCodeAt(0), s.charCodeAt(1), s.charCodeAt(2)];`,
    },
    {
      name: "string_line_continuation",
      code: "const s = 'hello \\\nworld'; return s;",
    },
    {
      name: "string_single_and_double_quotes",
      code: `return ['"hi"', "'hi'", "", ''].join("|");`,
    },

    // Special numbers: NaN, -0, Infinity
    {
      name: "nan_self_inequality_variable",
      code: "const x = NaN; return [typeof x, x === x, x !== x, x == x, x != x];",
    },
    {
      name: "nan_propagation",
      code: "return [0 / 0, NaN + 1, NaN * 0, Infinity - Infinity, Infinity / Infinity];",
    },
    {
      name: "negative_zero_identity",
      code: "const nz = -0; return [nz === 0, nz == 0, 1 / nz, 1 / 0, nz];",
    },
    {
      name: "negative_zero_arithmetic",
      code: "return [-1 * 0, 0 / -1, -0 + 0, -0 + -0, -0 - 0];",
    },
    {
      name: "infinity_arithmetic",
      code: "return [1 / 0, -1 / 0, Infinity + 1, Infinity * -2, 1 / Infinity, 1 / -Infinity];",
    },

    // typeof & void
    {
      name: "typeof_all_types",
      code: "return [typeof undefined, typeof null, typeof true, typeof 42, typeof NaN, typeof 's', typeof {}, typeof [], typeof function() {}];",
    },
    {
      name: "typeof_undeclared_identifier",
      code: "return typeof __bloodjs_definitely_undeclared_ident__;",
    },
    {
      name: "typeof_class_and_arrow",
      code: "class C {} const f = () => 1; return [typeof C, typeof f];",
    },
    {
      name: "void_operator",
      code: "let x = 0; const r = void (x = 42); return [r, x, void 0, void 'abc'];",
    },

    // Automatic Semicolon Insertion (ASI)
    {
      name: "asi_return_newline",
      code: "function f() {\n  return\n  42\n}\nreturn f();",
    },
    {
      name: "asi_statements_across_lines",
      code: "let a = 1\nlet b = 2\nlet c = a + b\nreturn c",
    },
    {
      name: "asi_postfix_increment_newline",
      code: "let a = 1\nlet b = 1\na\n++\nb\nreturn [a, b]",
    },
    {
      name: "asi_before_closing_brace",
      code: "function f(x) { if (x) { return 1 } return 2 } return [f(true), f(false)]",
    },
    {
      name: "asi_break_continue_newline",
      code: "let sum = 0;\nfor (let i = 0; i < 5; i++) {\n  if (i === 2) {\n    continue\n  }\n  if (i === 4) {\n    break\n  }\n  sum += i\n}\nreturn sum;",
    },
    {
      name: "asi_multiline_expression_continuation",
      code: "const v = 1 +\n  2 +\n  3\nreturn v",
    },

    // Comments
    {
      name: "comments_single_and_multiline",
      code: "const a = 1 // line comment\n  + /* inline block */ 2\n  /* multi\n     line */\n  + 3;\nreturn a;",
    },
    {
      name: "comments_token_separator",
      code: "return 10/*c*/+/*c*/20/*c*/*/*c*/2;",
    },
    {
      name: "comments_inside_strings_ignored",
      code: `return ["// not a comment", "/* also not */", "a /* b */ c"].join("|");`,
    },
    {
      name: "comments_multiline_acts_as_line_terminator_for_asi",
      code: "function f() { return /*\n*/ 42; } return f();",
    },

    // Strict mode
    {
      name: "strict_mode_this_is_undefined",
      strict: true,
      code: "function f() { return this; } return f();",
    },
    {
      name: "strict_mode_undeclared_assignment_throws",
      strict: true,
      expectThrow: true,
      code: "__undeclared_strict_var__ = 1;",
    },
    {
      name: "strict_mode_function_scoped_directive",
      code: `function strictFn() { "use strict"; return this; } return strictFn();`,
    },
    {
      name: "strict_mode_octal_0o_allowed",
      strict: true,
      code: "return 0o77 + 0O10;",
    },

    // Identifiers & keywords as property names
    {
      name: "reserved_words_as_property_names",
      code: "const o = { if: 1, for: 2, return: 3, class: 4, null: 5, true: 6 }; return [o.if, o.for, o.return, o.class, o.null, o.true];",
    },
    {
      name: "dollar_and_underscore_identifiers",
      code: "const $ = 10, _ = 20, $_1 = 30; return $ + _ + $_1;",
    },
  ],
};
