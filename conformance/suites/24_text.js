export default {
  id: "24_text",
  title: "Unicode Text, RegExp Properties & Tagged Templates",
  spec: "ECMA-262 §13.2.8, §13.3.11, §21.1.3.4, §22.1.3, §22.2, §B.2.1",
  tests: [
    {
      name: "property_general_categories_long_and_short",
      code: "const s = 'aB1 _ǅʰª٣Ⅷ½-»€+\\u0301\\u200b\\u00ad漢';\nreturn ['L', 'Lu', 'Ll', 'Lt', 'Lm', 'Lo', 'LC', 'M', 'Mn', 'N', 'Nd', 'Nl', 'No', 'P', 'Pc', 'Pd', 'Pf', 'S', 'Sc', 'Sm', 'Z', 'Zs', 'C', 'Cf', 'Letter', 'Uppercase_Letter', 'gc=Lu', 'General_Category=Decimal_Number', 'punct', 'digit'].map(p => p + ':' + (s.match(new RegExp('\\\\p{' + p + '}', 'gu')) || []).join(''));",
    },
    {
      name: "property_scripts_and_extensions",
      code: "const s = 'aαжאب漢あアー한、।ก';\nreturn ['Latin', 'Grek', 'Cyrillic', 'Hebr', 'Arabic', 'Han', 'Hiragana', 'Kana', 'Hangul', 'Common', 'Zyyy', 'Thai', 'Devanagari'].map(p => [p, (s.match(new RegExp('\\\\p{Script=' + p + '}', 'gu')) || []).join(''), (s.match(new RegExp('\\\\p{scx=' + p + '}+', 'gu')) || []).join('|')]);",
    },
    {
      name: "property_binary",
      code: "const s = 'aZ9_ \\u00a0é٣😀❤©#·Ⅷ漢\\u200d\\u{1F1E6}\\u{1F3FB}';\nreturn ['Alphabetic', 'White_Space', 'Uppercase', 'Lowercase', 'ID_Start', 'ID_Continue', 'IDS', 'XIDC', 'Emoji', 'Emoji_Presentation', 'Extended_Pictographic', 'Emoji_Modifier', 'Regional_Indicator', 'ASCII', 'Any', 'Assigned', 'Ideographic', 'Hex_Digit', 'AHex', 'Math', 'Dash'].map(p => { const out = []; let i = 0; for (const c of s) { if (new RegExp('^\\\\p{' + p + '}$', 'u').test(c)) out.push(i); i++; } return p + ':' + out; });",
    },
    {
      name: "property_unknown_names_are_syntax_errors",
      code: "return ['lu', 'Latin', 'Script', 'Script=', 'sc=latin', '', 'Lu ', ' Lu', 'gc=', 'gc=Latin', 'Emoji=Yes', 'InGreek', 'IsGreek', 'Block=Basic_Latin', 'Line_Break', 'foo', 'ASCII=1', 'General_Category', 'L_', 'any'].map(p => { try { new RegExp('\\\\p{' + p + '}', 'u'); return 'ok'; } catch (e) { return e.name; } }).concat(['\\\\p', '\\\\pL', '\\\\p{Lu', '[\\\\p]', '[\\\\p{Lu}-z]', '[a-\\\\p{Lu}]'].map(p => { try { new RegExp(p, 'u'); return 'ok'; } catch (e) { return e.name; } }));",
    },
    {
      name: "property_without_u_is_plain_text",
      code: "return [/\\p{Lu}/.test('p{Lu}'), /\\p{Lu}/.test('A'), /[\\p{Lu}]+/.exec('xLup}{')[0], /\\P/.test('P'), /p{2}/.test('pp')];",
    },
    {
      name: "property_negated_and_in_classes",
      code: "const s = 'ab1 Ωж-€漢9';\nreturn [/\\P{L}+/gu, /[\\p{L}\\p{N}]+/gu, /[^\\p{L}\\p{N}]+/gu, /[\\P{L}a]+/gu, /[^\\P{L}a]+/gu, /[\\p{Nd}\\-]+/gu, /[\\p{L}-]+/gu, /[^\\p{Any}]/gu, /[\\P{Any}]/gu].map(re => s.match(re));",
    },
    {
      name: "property_with_ignore_case",
      code: "const s = 'aAſKkßẞΣςσ1ǆǅǄ';\nreturn [/\\p{Lu}+/giu, /\\p{Ll}+/giu, /\\p{Lt}+/giu, /\\P{Lu}+/giu, /[^\\p{Lu}]+/giu, /[^\\P{Lu}]+/giu, /[\\P{Ll}]+/giu, /\\p{Script=Latin}+/giu, /\\p{ASCII}+/giu].map(re => s.match(re));",
    },
    {
      name: "property_words_in_text",
      code: "return ['Žluťoučký kůň, příliš ďábelské ódy!'.match(/\\p{L}+/gu), 'naïve café – déjà vu'.replace(/\\b|\\p{L}+/gu, m => m && m[0].toUpperCase() + m.slice(1)), 'Привет, 世界 123'.split(/[^\\p{L}\\p{N}]+/u), 'x\\u{1F600}y\\u2764'.replace(/\\p{Extended_Pictographic}/gu, '*')];",
    },
    {
      name: "indices_flag",
      code: "const m = /(?<y>\\d{4})-(?<m>\\d\\d)(x)?/d.exec('😀 2024-05');\nreturn [m.indices, Object.keys(m), m.indices.groups, Array.isArray(m.indices), /a/d.exec('a').indices.groups === undefined, 'indices' in /a/.exec('a'), /a/d.hasIndices, /a/.hasIndices, /a/dgi.flags, new RegExp('b', 'yd').flags];",
    },
    {
      name: "indices_flag_in_matchall_and_match",
      code: "return [[...'a1b22'.matchAll(/[a-z](\\d+)/dg)].map(m => m.indices), 'xay'.match(/a/d).indices, 'xaya'.match(/a/dg)];",
    },
    {
      name: "named_groups_object",
      code: "const m = /(?<b>x)|(?<a>y)/.exec('y'); return [Object.keys(m.groups), m.groups.a, m.groups.b === undefined, Object.getPrototypeOf(m.groups) === null, 'y'.replace(/(?<b>x)|(?<a>y)/, (...args) => JSON.stringify(args.at(-1)))];",
    },
    {
      name: "sticky_flag",
      code: "const y = /a/y, out = [];\ny.lastIndex = 1; out.push(y.test('ba'), y.lastIndex, y.test('ba'), y.lastIndex);\nreturn [out, 'aab'.replace(/a/gy, '-'), 'baa'.replace(/a/gy, '-'), 'a,b'.split(/,/y), 'ba'.search(/a/y), 'aaba'.match(/a/gy), /b/y.sticky, 'ab'.replace(/b/y, '-')];",
    },
    {
      name: "tagged_template_strings_and_values",
      code: "const tag = (s, ...v) => [s, s.raw, v];\nreturn [tag`a${1}b\\n${2}c`, tag``, tag`${1}${2}`, tag`\\``, tag`\\${x}`, tag`$ {x} $`, tag`a\\\nb`, tag`outer ${tag`in${1}`} end`];",
    },
    {
      name: "tagged_template_invalid_escapes",
      code: "const tag = s => [s.map(x => x === undefined), s.raw];\nreturn [tag`\\unicode ${1} \\xerxes ${2} \\u{110000} ${3} \\1 ${4} \\u{12 ${5} ok`, tag`\\0`, tag`\\01`, tag`\\8`, ...['\\\\u', '\\\\xz', '\\\\1', '\\\\u{}'].map(e => { try { return new RegExp(e).source.length; } catch (x) { return x.name; } })];",
    },
    {
      name: "tagged_template_cached_and_frozen",
      code: "const same = s => s, f = () => same`x`, g = n => same`y${n}`;\nconst d = Object.getOwnPropertyDescriptor(f(), 'raw');\nlet errs = []; for (const act of [s => { 'use strict'; s[0] = 1; }, s => s.push(1), s => s.raw.push(1)]) { try { act(f()); errs.push('no'); } catch (e) { errs.push(e.name); } }\nreturn [f() === f(), g(1) === g(2), same`x` === same`x`, Object.isFrozen(f()), Object.isFrozen(f().raw), [d.writable, d.enumerable, d.configurable], Object.keys(f()), Array.isArray(f()), Array.isArray(f().raw), errs, [1, 2].map(() => same`loop`).every((s, i, a) => s === a[0])];",
    },
    {
      name: "tagged_template_this_of_member_and_call_tags",
      code: "const o = { n: 5, m(s, x) { return [this === o, s[0], x]; }, make(k) { return (s, x) => [k, s[0], x]; }, get g() { return s => s.raw[0]; } };\nclass A { static t(s) { return this === A && s.raw.length; } m(s) { return s[0]; } }\nclass B extends A { m(s) { return 'B' + super.m`sup` + s[0]; } }\nreturn [o.m`a${1}`, o['m']`b${2}`, o.make(7)`c${3}`, o.g`q\\n`, A.t`x${1}`, new B().m`k`, (0, o.make)(1)`d`, (s => () => s[0])`e`()];",
    },
    {
      name: "tagged_template_with_new_and_chains",
      code: "const mk = s => class { constructor(q) { this.v = s[0] + q; } }, twice = a => b => a[0] + b[0];\nreturn [new mk`z`(3).v, new (mk`y`)(4).v, twice`a``b`, twice`a``b`.length, typeof mk`w`];",
    },
    {
      name: "tagged_template_evaluation_order",
      code: "const out = [], h = x => { out.push(x); return x; }, tag = (s, ...v) => { out.push('call'); return v; };\n(h('tag'), tag)`${h(1)}${h(2)}`;\ntry { undefined`${h(\"arg\")}`; } catch (e) { out.push(e.name); }\ntry { ({}).x`${h(\"arg2\")}`; } catch (e) { out.push(e.name); }\nreturn out;",
    },
    {
      name: "tagged_template_in_async_and_closures",
      code: "const tag = (s, ...v) => s.raw.join('|') + v.join();\nconst f = async x => tag`a${await x}b${await Promise.resolve(2)}`;\nreturn Promise.all([f(1), f(3)]).then(r => [r, (() => (() => tag`deep${9}`)())()]);",
    },
    {
      name: "string_raw",
      code: "return [String.raw`a\\n${1 + 1}\\u00e9\\\\`, String.raw({ raw: 'abc' }, 1, 2, 3), String.raw({ raw: ['x', 'y'] }, 0), String.raw({ raw: [] }, 1), String.raw({ raw: { length: 2, 0: 'p', 1: 'q' } }, '-')];",
    },
    {
      name: "normalize_forms",
      code: "const hex = s => [...s].map(c => c.codePointAt(0).toString(16)).join(' ');\nreturn ['é', 'e\\u0301', 'ﬁ', 'Å', '한글', '\\u1112\\u1161\\u11ab', '\\ufdfa', '½', 'ệ', 'e\\u0323\\u0302', 'e\\u0302\\u0323', '\\u0344', '\\u0958', '\\u{1D15E}', '\\u2126', '\\uff76\\uff9e', 'q\\u0307\\u0323', '\\u0f73', 'a\\u0315\\u0300\\u05ae\\u0300b', '\\u1e9b\\u0323', '', 'plain'].map(s => ['NFC', 'NFD', 'NFKC', 'NFKD'].map(f => hex(s.normalize(f))));",
    },
    {
      name: "normalize_argument",
      code: "return ['A\\u030a'.normalize() === 'Å', 'A\\u030a'.normalize(undefined).length, ...['nfc', '', null, 'NFX'].map(f => { try { return 'a'.normalize(f); } catch (e) { return [e.name, e.message]; } }), String.prototype.normalize.call(12), 'a'.normalize({ toString: () => 'NFD' })];",
    },
    {
      name: "locale_compare_letters",
      code: "return [['b', 'B', 'a', 'A', 'á', 'Á', 'à', 'ä', 'ab', 'Ab', 'z', 'é', 'e', 'E', 'f', 'ñ', 'n', 'o', 'ö', 'ß', 'ss', 'st', 'æ', 'ae', 'af'].sort((a, b) => a.localeCompare(b)), ['résumé', 'resume', 'Resume', 'résume', 'Résumé', 'resumes'].sort((a, b) => a.localeCompare(b)), 'a'.localeCompare('b'), 'b'.localeCompare('a'), 'a'.localeCompare('a'), 'a\\u0301'.localeCompare('á'), ''.localeCompare('a'), 'a'.localeCompare()];",
    },
    {
      name: "locale_compare_words_and_punctuation",
      code: "return [['co-op', 'coop', 'co op', 'CO-OP', 'co_op', 'file10', 'file2', 'File1', '_x', '-x', '10', '9', 'x', '#1', '$1', '(a)', ' a'].sort((a, b) => a.localeCompare(b))];",
    },
    {
      name: "locale_compare_options",
      code: "return [['base', 'accent', 'case', 'variant'].map(sensitivity => ['a', 'A', 'á', 'b'].map(x => 'a'.localeCompare(x, 'en', { sensitivity }))), ['a10', 'a2', 'a01', 'a1', 'b1'].sort((a, b) => a.localeCompare(b, undefined, { numeric: true })), (() => { try { 'a'.localeCompare('b', 'en', { sensitivity: 'x' }); } catch (e) { return e.name; } })()];",
    },
    {
      name: "number_to_locale_string",
      code: "return [0, -0, 1234, 1234567.891, -1234.5, 0.0005, 0.00049, 1.005, 999.9996, 1e21, 1e-7, 123456789012345680000, NaN, Infinity, -Infinity, -0.0001].map(x => [x.toLocaleString(), x.toLocaleString('en-US', { maximumFractionDigits: 0 }), x.toLocaleString('en-US', { minimumFractionDigits: 2 }), x.toLocaleString(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 }), x.toLocaleString('en-US', { minimumFractionDigits: 5 })]);",
    },
    {
      name: "number_to_locale_string_rounds_half_away_from_zero",
      code: "return [2.5, -2.5, 3.5, 0.5, 1.45, 8.345, 9.995, 99.5].map(x => [0, 1, 2].map(maximumFractionDigits => x.toLocaleString('en-US', { maximumFractionDigits })));",
    },
    {
      name: "number_to_locale_string_option_errors",
      code: "return [{ minimumFractionDigits: 3, maximumFractionDigits: 2 }, { maximumFractionDigits: 101 }, { minimumFractionDigits: -1 }, { maximumFractionDigits: NaN }, { maximumFractionDigits: '2' }, { minimumFractionDigits: 2.9 }, { maximumFractionDigits: 100 }, null, 5].map(o => { try { return (1.005).toLocaleString('en-US', o); } catch (e) { return e.name; } });",
    },
    {
      name: "escape_and_unescape",
      code: "return [escape('az09@*_+-./ ü€😀%'), unescape('%FC%u20AC%uD83D%uDE00%zz%u12%25'), ['%', '%4', '%41', '%u0041%', '%U0041'].map(unescape), escape(), unescape(null), escape.length];",
    },
    {
      name: "atob_and_btoa",
      code: "const all = String.fromCharCode(...Array(256).keys());\nconst h = f => { try { return f(); } catch (e) { return e.name; } };\nreturn [['', 'a', 'ab', 'abc', '\\xff\\xfe\\x00', 12, null].map(x => btoa(x)), btoa(all), atob(btoa(all)) === all, h(() => btoa('€')), h(() => atob()), ['', 'YQ==', 'YQ', 'YWI=', ' YW Jj\\n', 'YR==', 'a', 'YQ=', 'YWJj=', '=', 'ab=c', 'YQ===', '!!!!', '_-==', '/+/+'].map(x => h(() => escape(atob(x))))];",
    },
    {
      name: "locale_case",
      code: "return ['straße ŉ ﬃ'.toLocaleUpperCase(), 'ΑΣ İ'.toLocaleLowerCase('en'), 'abc'.toLocaleUpperCase('en-US'), 'ABC'.toLocaleLowerCase(undefined), ''.toLocaleUpperCase.length];",
    },
    {
      name: "code_units_of_whole_characters",
      code: "const s = 'aé漢😀b';\nreturn [s.length, [0, 1, 2, 3, 5, 6, -1, NaN].map(i => [s.charCodeAt(i), s.codePointAt(i)]), [0, 1, 2, 5, 6, -1, -4, -6, -7].map(i => s.at(i) ?? null), [[0, 3], [3, 5], [1, -1], [-3, -1], [5], [2, 1], [-100, 100]].map(a => s.slice(...a)), s.substring(5, 3), s.indexOf('b'), s.indexOf('😀'), s.lastIndexOf('a', -1), [...s].length];",
    },
  ],
};
