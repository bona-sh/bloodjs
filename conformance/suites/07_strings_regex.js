export default {
  id: "07_strings_regex",
  title: "Strings, Template Literals & RegExp",
  spec: "ECMA-262 §22.1–§22.2",
  tests: [
    // String basics & char codes
    {
      name: "string_index_charAt_charCodeAt",
      code: "const s = 'AbC'; return [s.length, s[1], s[9], s.charAt(1), s.charAt(9), s.charCodeAt(0), s.charCodeAt(9)];",
    },
    {
      name: "string_fromCharCode",
      code: "return String.fromCharCode(65, 98, 67);",
    },
    {
      name: "string_codePointAt_and_fromCodePoint",
      code: "const s = String.fromCodePoint(65, 0x1F600); return [s.length, s.codePointAt(0), s.codePointAt(1)];",
    },
    {
      name: "string_slice_vs_substring",
      code: "const s = 'abcdef'; return [s.slice(1, 4), s.slice(-3), s.slice(4, 1), s.slice(1, -1), s.substring(1, 4), s.substring(4, 1), s.substring(-2, 3)];",
    },
    {
      name: "string_indexOf_lastIndexOf_includes",
      code: "const s = 'banana'; return [s.indexOf('na'), s.indexOf('na', 3), s.indexOf('x'), s.lastIndexOf('na'), s.lastIndexOf('na', 3), s.includes('nan'), s.includes('nan', 3)];",
    },
    {
      name: "string_startsWith_endsWith_with_positions",
      code: "const s = 'hello world'; return [s.startsWith('hello'), s.startsWith('world', 6), s.endsWith('world'), s.endsWith('hello', 5), s.endsWith('x')];",
    },
    {
      name: "string_case_and_trim_variants",
      code: "const s = ' \\t\\n Hello World \\r\\n '; return ['AbC'.toUpperCase(), 'AbC'.toLowerCase(), s.trim(), s.trimStart(), s.trimEnd()];",
    },
    {
      name: "string_padStart_and_padEnd",
      code: "return ['5'.padStart(3, '0'), '5'.padStart(3), 'abc'.padStart(2, '0'), 'a'.padStart(5, '123'), '5'.padEnd(3, '0'), 'a'.padEnd(5, 'xy')];",
    },
    {
      name: "string_repeat_basic",
      code: "return ['ab'.repeat(0), 'ab'.repeat(3), ''.repeat(5)];",
    },
    {
      name: "string_repeat_negative_throws_rangeerror",
      expectThrow: true,
      code: "return 'a'.repeat(-1);",
    },
    {
      name: "string_split_string_limit_and_regex",
      code: "return ['a,b,c'.split(','), 'a,b,c'.split(',', 2), 'abc'.split(''), 'abc'.split('z'), 'a1b22c333d'.split(/\\d+/)];",
    },
    {
      name: "string_replace_string_and_patterns",
      code: "return ['foo bar foo'.replace('foo', 'baz'), 'foo bar'.replace('bar', '[$&]'), 'a-b'.replace(/([a-z])-([a-z])/, '$2:$1')];",
    },
    {
      name: "string_replace_global_regex_and_function_replacer",
      code: "const r1 = 'a1b2c3'.replace(/\\d/g, 'X'); const r2 = 'a1b2c3'.replace(/([a-z])(\\d)/g, (m, l, d) => l.toUpperCase() + (Number(d) * 2)); return [r1, r2];",
    },
    {
      name: "string_replaceAll_string_and_global_regex",
      code: "return ['a-b-a-c'.replaceAll('a', 'X'), 'a1b2c3'.replaceAll(/\\d/g, '#')];",
    },
    {
      name: "string_replaceAll_non_global_regex_throws_typeerror",
      expectThrow: true,
      code: "return 'abc'.replaceAll(/a/, 'x');",
    },
    {
      name: "string_match_basic_and_global",
      code: "const m1 = 'abc123def'.match(/([a-z]+)(\\d+)/); const m2 = 'a1 b2 c3'.match(/[a-z]\\d/g); const m3 = 'abc'.match(/\\d+/); return [m1[0], m1[1], m1[2], m1.index, m2, m3];",
    },
    {
      name: "string_search_regex",
      code: "return ['hello 42'.search(/\\d+/), 'hello'.search(/\\d+/)];",
    },
    {
      name: "string_at_method",
      code: "return ['abc'.at(0), 'abc'.at(-1), 'abc'.at(5)];",
    },

    // Template literals
    {
      name: "template_literal_interpolation_nested_multiline",
      code: "const a = 3, b = 4; const s = `sum=${a + b}, nested=${`[${a * b}]`}\nline2`; return s;",
    },
    {
      name: "template_literal_self_assignment_aliasing",
      code: "let s = 'hi'; s = `${s}! ${s}`; s = `(${s})`; return s;",
    },

    // RegExp core & flags
    {
      name: "regexp_literal_and_constructor",
      code: "const r1 = /abc/i; const r2 = new RegExp('a\\\\d+b', 'g'); return [r1.test('ABC'), r1.source, r1.flags, r2.test('x a123b y'), r2.flags];",
    },
    {
      name: "regexp_flag_i_case_insensitive",
      code: "return [/hello/i.test('HeLLo'), /hello/.test('HeLLo'), /[a-z]+/i.exec('123AbC456')[0]];",
    },
    {
      name: "regexp_flag_m_multiline",
      code: "const s = 'first\\nsecond\\nthird'; return [/^second/.test(s), /^second/m.test(s), /first$/m.test(s), s.match(/^[a-z]+/gm)];",
    },
    {
      name: "regexp_flag_s_dotAll",
      code: "return [/a.b/.test('a\\nb'), /a.b/s.test('a\\nb'), /a.b/s.dotAll];",
    },
    {
      name: "regexp_flag_g_exec_lastIndex_loop",
      code: "const re = /\\d+/g; const out = []; let m; while ((m = re.exec('a12 b345 c6')) !== null) { out.push([m[0], m.index, re.lastIndex]); } out.push(re.lastIndex); return out;",
    },
    {
      name: "regexp_flag_y_sticky",
      code: "const re = /\\d+/y; re.lastIndex = 2; const m1 = re.exec('ab123cd'); const idx1 = re.lastIndex; const m2 = re.exec('ab123cd'); const idx2 = re.lastIndex; return [m1 ? m1[0] : null, idx1, m2, idx2];",
    },
    {
      name: "regexp_char_classes_and_boundaries",
      code: "return [/\\d+/.exec('ab42cd')[0], /\\D+/.exec('12xy34')[0], /\\w+/.exec('--hi_9--')[0], /\\s+/.test('a\\tb'), /\\bcat\\b/.test('the cat sat'), /\\bcat\\b/.test('category'), /[^0-9]+/.exec('123abc456')[0]];",
    },
    {
      name: "regexp_quantifiers_greedy_and_bounds",
      code: "return [/a{2,4}/.exec('aaaaa')[0], /a{2,4}/.test('a'), /^a{3}$/.test('aaa'), /^a{3}$/.test('aaaa'), /a+b?c*/.exec('aaaccc')[0]];",
    },
    {
      name: "regexp_lazy_quantifiers",
      code: "const s = '<a>1</a><b>2</b>'; return [/<.+?>/.exec(s)[0], /<.+>/.exec(s)[0], /a+?/.exec('aaaa')[0], /a{2,4}?/.exec('aaaaa')[0], /a??b/.exec('ab')[0]];",
    },
    {
      name: "regexp_capturing_and_non_capturing_groups",
      code: "const m = /(?:foo|bar)-(\\d+)-([a-z]+)/.exec('bar-42-xyz'); return [m[0], m[1], m[2], m.length];",
    },
    {
      name: "regexp_backreferences",
      code: "const m1 = /([a-z]+)-\\1/.exec('foo-foo'); const m2 = /([a-z]+)-\\1/.exec('foo-bar'); const m3 = /(['\"])(.*?)\\1/.exec(\"say 'hello' now\"); return [m1 ? m1[0] : null, m2, m3 ? [m3[0], m3[1], m3[2]] : null];",
    },
    {
      name: "regexp_positive_and_negative_lookahead",
      code: "return [/foo(?=bar)/.exec('foobar')[0], /foo(?=bar)/.exec('foobaz'), /foo(?!bar)/.exec('foobaz')[0], /foo(?!bar)/.exec('foobar')];",
    },
    {
      name: "regexp_positive_and_negative_lookbehind",
      code: "return [/(?<=\\$)\\d+/.exec('price $42')[0], /(?<=\\$)\\d+/.exec('price 42'), /(?<!\\$)\\b\\d+/.exec('$10 25')[0]];",
    },
    {
      name: "regexp_named_capture_groups",
      code: "const m = /(?<year>\\d{4})-(?<month>\\d{2})-(?<day>\\d{2})/.exec('2026-12-23'); return [m[0], m[1], m.groups.year, m.groups.month, m.groups.day];",
    },
    {
      name: "regexp_named_backreference",
      code: "const re = /(?<q>['\"])(?<body>.*?)\\k<q>/; const m = re.exec('x \"abc\" y'); return [m[0], m.groups.q, m.groups.body];",
    },
    {
      name: "regexp_alternation_precedence_and_empty_match",
      code: "return [/^(cat|dog)$/.test('dog'), /^(cat|dog)$/.test('catdog'), 'ab'.match(/a*/g)];",
    },
    {
      name: "regexp_test_advances_and_resets_lastIndex",
      code: "const re = /a/g; return [re.test('aba'), re.lastIndex, re.test('aba'), re.lastIndex, re.test('aba'), re.lastIndex];",
    },
  ],
};
