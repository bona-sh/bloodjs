export default {
  id: "12_strings_regex_deep",
  title: "Strings, Template Literals & RegExp (deep)",
  spec: "ECMA-262 §12.9, §21.1.3, §22.1, §22.2, §B.1.2",
  tests: [
    // Captures in repeated groups, backreferences and backtracking order
    {
      name: "regexp_captures_reset_on_each_repetition",
      code: "const show = m => m && Array.from(m);\nreturn [show(/(z)((a+)?(b+)?(c))*/.exec('zaacbbbcac')), show(/(?:(a)|b)*/.exec('ab')), show(/(?:(a)|(b)|(c)){2}?/.exec('abc')), show(/((?=(b))|a)+/.exec('ab')), show(/(?:(?<l>[a-z])|(?<d>\\d))+/.exec('a1b')), show(/((\\w)\\2)+/.exec('aabbc'))];",
    },
    {
      name: "regexp_empty_iterations_do_not_loop_or_overwrite",
      code: "const show = m => m && Array.from(m);\nreturn [show(/(a*)*/.exec('b')), show(/(|a){2,3}/.exec('aa')), show(/(?:a*?)*?b/.exec('aab')), show(/(a?)*?$/.exec('aa')), show(/(a*){2,}/.exec('aa')), show(/(\\s*)+x/.exec('  x')), show(/(?:){3}c/.exec('abc'))];",
    },
    {
      name: "regexp_alternation_order_beats_length",
      code: "const show = m => m && Array.from(m);\nreturn [show(/(a|ab)(c|bcd)(d*)/.exec('abcd')), show(/(a|ab)(bc|c)?$/.exec('abc')), show(/((a)|(ab))((c)|(bc))/.exec('abc')), show(/(?:x|xy|xyz)(z?)$/.exec('xyz')), show(/(|a)+/.exec('aa'))];",
    },
    {
      name: "regexp_backreference_to_open_forward_and_unmatched_group",
      code: "const show = m => m && Array.from(m);\nreturn [show(/(a\\1)/.exec('aa')), show(/(\\2)(\\1)/.exec('aaa')), show(/\\k<x>(?<x>a)/.exec('aa')), show(/(?<x>a)(?<y>b)?\\k<y>c/.exec('ac')), show(/(?:(\\d+)|(\\w+))-\\1/.exec('ab-')), show(/(a){0}\\1b/.exec('ab')), show(/^(?:(a)\\1?|b\\1)+$/.exec('aab'))];",
    },
    {
      name: "regexp_backreference_shrinks_capture_to_match",
      code: "return [/(\\d+)\\s\\1/.exec('12 12 2')[0], /(\\d+)\\s\\1/.exec('123 23')[0], /^(.+)\\1+$/.exec('ababab')[1], /^(.+?)\\1+$/.exec('aaaaaa')[1], 'Mississippi'.match(/(ss).*?\\1/)[0], /(\\w+) \\1/i.exec('The the end')[0], /^(1?|(11+?)\\2+)$/.test('1111111'), /^(1?|(11+?)\\2+)$/.test('111111111')];",
    },
    {
      name: "regexp_ten_plus_groups_and_two_digit_backreference",
      code: "const re = /(a)(b)(c)(d)(e)(f)(g)(h)(i)(j)\\10\\1/;\nconst m = re.exec('--abcdefghijja');\nreturn [m.index, m.length, m[10], re.test('abcdefghija0'), 'abcdefghijja'.replace(re, '$10|$1|$11|$010|$01|$100')];",
    },
    {
      name: "regexp_lookahead_is_atomic_and_keeps_captures",
      code: "const show = m => m && [m.index, ...m];\nreturn [show(/(?=(a+))a*b\\1/.exec('baaabac')), show(/(?=(a+))\\1a/.exec('aaa')), show(/(.*?)a(?!(a+)b\\2c)\\2(.*)/.exec('baaabaac')), show(/(?!(?!(a)))a/.exec('a')), show(/(?:(?=(\\w))a)+/.exec('aab')), show(/(?=(?<w>\\w+))\\k<w>:/.exec('ab abc:'))];",
    },
    {
      name: "regexp_quantified_lookahead_without_unicode_flag",
      code: "return [/(?=a)*b/.exec('b')[0], /(?=a){0}b/.exec('b')[0], /(?!x)+y/.exec('y')[0], /^(?=(\\w))?a/.exec('a')[1] === undefined];",
    },
    {
      name: "regexp_counted_groups_give_back_iterations",
      code: "const show = m => m && Array.from(m);\nreturn [show(/^(?:ab?){2,3}b$/.exec('ababb')), show(/^(\\w{2})+(\\w{3})$/.exec('abcdefg')), show(/(a{1,2}){2}(a*)/.exec('aaaaa')), show(/(a{1,2}?){2}(a*?)$/.exec('aaaaa')), show(/x{0}y{0,0}z/.exec('xyz')), show(/^(?:\\d{1,3}(?:,|$)){2,3}$/.exec('1,23,456'))];",
    },

    // Lookbehind
    {
      name: "lookbehind_captures_run_right_to_left",
      code: "const show = m => m && [m.index, ...m];\nreturn [show(/(?<=(\\d+)(\\d+))$/.exec('1053')), show(/(?<=^(\\w+?)(\\d*))$/.exec('ab12')), show(/(?<=([ab]+)([bc]+))$/.exec('abc')), show(/(?<=(\\w){3})x/.exec('abcx')), show(/(?<=(\\w)+?)x/.exec('abcx')), show(/(?<=a(.)(.))x/.exec('abcx'))];",
    },
    {
      name: "lookbehind_backreference_direction",
      code: "const show = m => m && [m.index, ...m];\nreturn [show(/(?<=\\1(.))./.exec('aab')), show(/(?<=(.)\\1)b/.exec('aab')), show(/(?<=(?:\\2(.)|(.))x)y/.exec('axy')), show(/(?<=(\\w)-)\\1/.exec('a-b b-b')), show(/(?<!\\1(\\w))c/.exec('aac'))];",
    },
    {
      name: "lookbehind_variable_length_nested_and_negative",
      code: "const show = m => m && [m.index, ...m];\nreturn [show(/(?<!(^|[ab]))\\w{2}/.exec('abcdef')), show(/(?<=a|bc)d/.exec('bcd')), show(/(?<!abc)\\w\\w\\w/.exec('abcdef')), show(/(?<=(?<!x)a)b/.exec('xab ab')), show(/(?<=(?=\\d{2})\\d)\\d/.exec('a7 42')), show(/(?<=^\\s*)#.*/.exec('   # hi'))];",
    },
    {
      name: "lookbehind_with_named_groups_and_global_replace",
      code: "const prices = 'USD 12, EUR 7, USD 305';\nreturn [prices.replace(/(?<=(?<cur>USD) )\\d+/g, '<$<cur>:$&>'), [...prices.matchAll(/(?<=(?<c>[A-Z]{3}) )\\d+/g)].map(m => m.groups.c + m[0]), prices.split(/(?<=,) /), 'aaaa'.match(/(?<=a)a(?=a)/g).length];",
    },
    {
      name: "lookbehind_sees_text_before_lastIndex",
      code: "const re = /(?<=(ab)*)c?/y;\nre.lastIndex = 4;\nconst m = re.exec('ababcab');\nconst g = /(?<=,|^)[^,]*/g;\ng.lastIndex = 2;\nreturn [m[0], m[1], m.index, re.lastIndex, g.exec('a,b,,c')[0], g.lastIndex];",
    },

    // Classes, escapes and Annex B leniency
    {
      name: "regexp_class_dash_bracket_and_caret_positions",
      code: "const all = '-]^[\\\\az09_';\nreturn ['[a-]', '[-a]', '[\\\\w-z]', '[\\\\]\\\\-]', '[^\\\\^\\\\[]', '[a^]', '[\\\\d-x]', '[]', '[^]', '[[]', '[\\\\\\\\]'].map(p => (all.match(new RegExp(p, 'g')) || []).join(''));",
    },
    {
      name: "regexp_literal_braces_when_not_a_quantifier",
      code: "return ['a{,2}', 'a{1', 'x{y}', '{', '}', ']', 'a{1,b}'].map(p => { const m = new RegExp(p).exec('a{,2} a{1 x{y} a{1,b}]'); return m && m[0] + '@' + m.index; });",
    },
    {
      name: "regexp_invalid_escapes_are_identity_without_unicode_flag",
      code: "return [/\\x4/.test('x4'), /\\u{3}/.test('uuu'), /\\u12/.test('u12'), /\\p/.test('p'), /\\q\\-\\_/.test('q-_'), /[\\b]/.test('\\b'), /\\u{61}/u.test('a'), /[\\u{61}-\\u{63}]+/u.exec('xabcd')[0], /\\c/.test('\\\\c')];",
    },
    {
      name: "regexp_ignore_case_ranges_crossing_letter_case",
      code: "const src = 'AZaz_[^`@{';\nreturn ['[Z-a]', '[^_-z]', '[@-Z]', '[a-f]', '[^A-Z]', '\\\\w', '[^\\\\W_]'].map(p => (src.match(new RegExp(p, 'gi')) || []).join(''));",
    },
    {
      name: "regexp_whitespace_and_line_terminator_sets",
      code: "const ws = ['\\t', '\\v', '\\f', ' ', '\\u00a0', '\\ufeff', '\\u1680', '\\u2003', '\\u2028', '\\u202f', '\\u3000', '\\u200b', '\\u180e', '\\u0085'];\nreturn [ws.map(c => /\\s/.test(c) ? 1 : 0).join(''), ws.map(c => c.trim() === '' ? 1 : 0).join(''), ['\\n', '\\r', '\\u2028', '\\u2029', '\\v'].map(c => /./.test(c) ? 1 : 0).join(''), 'a\\r\\nb\\u2028c'.match(/^\\w$/gm), 'a\\r\\nb'.replace(/$/gm, '|')];",
    },
    {
      name: "regexp_multiline_anchors_on_blank_lines",
      code: "const s = 'x\\n\\ny\\n';\nreturn [s.replace(/^/gm, '> '), s.replace(/$/gm, ';'), s.match(/^$/gm).length, [...s.matchAll(/^.*$/gm)].map(m => m.index), s.split(/^/m), /^$/m.exec(s).index];",
    },
    {
      name: "regexp_word_boundary_next_to_non_ascii",
      code: "return ['café au lait'.match(/\\b\\w+\\b/g), 'naïve'.split(/\\b/), 'über'.search(/\\b/), /\\Bé\\B/.test('aéb'), /\\bé/.test('aéb')];",
    },
    {
      name: "regexp_constructor_accepts_regexp_and_overrides_flags",
      code: "const re = /a(b)?/gi;\nre.lastIndex = 3;\nconst copy = new RegExp(re), over = new RegExp(re, 'm');\nreturn [copy.flags, copy.lastIndex, copy === re, over.flags, over.source, over.global, over.multiline, RegExp('x', 'y').sticky, RegExp('x').flags, re.lastIndex, /a/.constructor === RegExp];",
    },
    {
      name: "regexp_bad_patterns_throw_catchable_syntax_errors",
      code: "return ['(', ')', '[', 'a**', '+', '(?', '(?:a', '(?<a', '(?<1a>x)', '(?<a>x)(?<a>y)', '(?<a>x)\\\\k<b>', '[b-a]', 'a{2,1}', '\\\\', '^*', '(?<=a)*', 'a|*'].map(p => { try { new RegExp(p); return p; } catch (e) { return e instanceof SyntaxError && e.name === 'SyntaxError' ? 1 : e.name; } });",
    },
    {
      name: "regexp_unicode_flag_rejects_loose_syntax",
      code: "return ['\\\\u{110000}', '\\\\u{}', '\\\\1', '(?=a)*', '\\\\x1', '\\\\u12', '\\\\k<a>', '[\\\\d-z]?(' ].map(p => { try { new RegExp(p, 'u'); return p; } catch (e) { return e.name; } });",
    },
    {
      name: "regexp_invalid_flags_throw",
      code: "return ['gg', 'x', 'G', 'gig', ' g', 'g,i'].map(f => { try { return RegExp('a', f).flags; } catch (e) { return e.name; } });",
    },
    {
      name: "string_match_and_search_compile_string_patterns",
      code: "const err = f => { try { return f(); } catch (e) { return e.name; } };\nreturn ['a.c'.match('.')[0], 'a.c'.search('c'), [...'a.c'.matchAll('.')].length, 'abc'.match()[0], 'abc'.match(undefined).index, 'x null'.match(null).index, 'a1'.search(1), err(() => 'x'.match('(')), err(() => 'x'.search('[')), err(() => 'x'.matchAll('+'))];",
    },
    {
      name: "regexp_octal_escapes",
      code: "return [/\\12/.test('\\n'), /\\101/.test('A'), /^\\07$/.test('\\x07'), /^[\\101]$/.test('A'), /^[\\1]$/.test('\\x01')];",
    },
    {
      name: "regexp_control_letter_escapes",
      code: "return [/\\cJ/.test('\\n'), /[\\cI\\cM]/.test('\\r'), /^\\cj$/.test('\\n')];",
    },
    {
      name: "regexp_k_escape_without_named_groups",
      code: "return [/\\k<a>/.test('k<a>'), /\\k/.test('k')];",
    },
    {
      name: "regexp_double_quantifier_is_rejected",
      code: "return ['a{2}{3}', '{1}', 'a|{2}', '({1})', 'a{2}{3}?'].map(p => { try { new RegExp(p); return 'accepted'; } catch (e) { return e.name; } });",
    },
    {
      name: "regexp_unicode_flag_rejects_identity_escapes_and_lone_brackets",
      code: "return ['\\\\-', '\\\\a', '{', '}', ']', 'a{1', '\\\\01', '\\\\c', '[\\\\w-a]'].map(p => { try { new RegExp(p, 'u'); return 'accepted'; } catch (e) { return e.name; } });",
    },
    {
      name: "regexp_unicode_ignore_case_folds_beyond_latin1",
      code: "return [/σ/iu.test('Σ'), /я/iu.test('Я'), /[а-я]+/iu.exec('ПРИвет')?.[0], /ő/iu.test('Ő'), /ß/iu.test('ẞ'), /(ж)\\1/iu.test('жЖ')];",
    },
    {
      name: "regexp_word_class_with_unicode_ignore_case",
      code: "return [/\\w/iu.test('\\u017f'), /[^\\W]/iu.test('\\u212a'), /\\w/iu.test('é')];",
    },
    {
      name: "regexp_group_name_unicode_escape",
      code: "return /(?<a\\u0062>.)/.exec('x').groups.ab;",
    },
    {
      name: "regexp_long_literal_pattern",
      code: "const w = 'abcdefghij'.repeat(170);\nreturn new RegExp(w).test('x' + w);",
    },
    {
      name: "regexp_deeply_nested_groups",
      code: "return new RegExp('('.repeat(70) + 'a' + ')'.repeat(70)).exec('a').length;",
    },
    {
      name: "regexp_source_escapes_slash_newline_and_empty",
      code: "const r = new RegExp('a/b');\nreturn [r.source, String(r), new RegExp('').source, String(new RegExp('')), new RegExp('\\n').source, new RegExp('[/]\\\\/').source];",
    },
    {
      name: "regexp_flags_are_in_canonical_order",
      code: "return [/a/ig.flags, /a/yg.flags, new RegExp('a', 'ysmig').flags, String(/a/yi), /a/gi.flags];",
    },
    {
      name: "regexp_called_as_function_returns_same_object",
      code: "const re = /a/g; return [RegExp(re) === re, new RegExp(re) === re];",
    },
    {
      name: "regexp_literal_early_error_unterminated_group",
      mode: "syntax_error",
      code: "function never() { return /(/; }",
    },
    {
      name: "regexp_literal_early_error_bad_flags",
      mode: "syntax_error",
      code: "function never() { return /a/gg; }",
    },
    {
      name: "regexp_octal_and_backreference_digits_mix",
      code: "const m = (p, s) => new RegExp(p).exec(s)?.[0];\nreturn [m('(a)\\\\1', 'aa'), m('(a)\\\\2', 'a\\x02'), m('(a)\\\\10', 'a\\b'), m('\\\\400', ' 0'), m('\\\\8', '8'), m('[\\\\8\\\\400]+', '0 8'), m('\\\\0', '\\0'), m('\\\\08', '\\x008'), m('(?<n>a)\\\\7', 'a\\x07')];",
    },
    {
      name: "regexp_control_escape_fallbacks",
      code: "const m = (p, s) => new RegExp(p).exec(s)?.[0];\nreturn [m('\\\\c1', '\\\\c1'), m('[\\\\c1]', '\\x11'), m('[\\\\c_]', '\\x1f'), m('[\\\\c]+', 'c\\\\'), m('\\\\é', 'é')];",
    },
    {
      name: "regexp_class_set_is_no_range_end",
      code: "return ['[\\\\w-a-z]', '[a-\\\\w-z]', '[\\\\d-]', '[+--]', '[\\\\s-\\\\d]'].map(p => (' -019azAZ+,'.match(new RegExp(p, 'g')) || []).join(''));",
    },
    {
      name: "regexp_ignore_case_without_unicode_flag_uses_upper_case",
      code: "return [/é/i.test('É'), /[а-я]+/i.exec('ПРИвет')[0], /σ/i.test('ς'), /ß/i.test('ẞ'), /k/i.test('\\u212a'), /\\u017f/i.test('s'), /[^é]/i.test('É'), /(ж)\\1/i.test('жЖ'), /ı/i.test('I'), /[Α-Ω]/i.test('ϑ')];",
    },
    {
      name: "regexp_unicode_ignore_case_matches_characters_of_other_lengths",
      code: "return ['Kk\\u212a'.match(/k/giu), 'sS\\u017f'.match(/[r-t]/giu), /(k)\\1$/iu.test('k\\u212a'), /(?<=\\1(\\u212a))x/iu.test('kKx'), /\\b\\u017f/iu.test(' \\u017f'), /\\b\\u017f/i.test(' \\u017f'), /[^\\u212a]/iu.test('k')];",
    },
    {
      name: "regexp_source_reads_back_as_the_same_pattern",
      code: "return ['a/b', '\\\\/', '[/]/', '[\\\\]/]/', '\\\\\\\\/', '\\\\\\n', '[\\n]', '\\r\\u2028\\u2029', ''].map(p => { const r = new RegExp(p, 'g'); return [r.source, String(r), new RegExp(r.source).source === r.source]; });",
    },
    {
      name: "regexp_group_repeats_ten_thousand_times",
      code: "const s = 'ab'.repeat(10000);\nreturn [/^(?:a|b)*$/.test(s), /^(?:(a)|(b))+$/.exec(s).slice(1), /^(ab)*?$/.exec(s)[1], s.replace(/(?:ab|x)+/, '-')];",
    },

    // lastIndex, exec loops and match objects
    {
      name: "regexp_lastIndex_only_used_by_global_and_sticky",
      code: "const plain = /b/, g = /b/g;\nplain.lastIndex = 2; g.lastIndex = 2;\nreturn [plain.exec('abab').index, plain.lastIndex, g.exec('abab').index, g.lastIndex, g.test('abab'), g.lastIndex, plain.test('ab'), plain.lastIndex];",
    },
    {
      name: "regexp_lastIndex_past_end_fails_and_resets",
      code: "const out = [];\nfor (const flags of ['g', 'y', 'gm']) { const re = new RegExp('$', flags); re.lastIndex = 2; out.push(re.test('ab'), re.lastIndex); re.lastIndex = 3; out.push(re.test('ab'), re.lastIndex); }\nreturn out;",
    },
    {
      name: "regexp_sticky_does_not_search_ahead",
      code: "const re = /foo/y;\nconst a = [re.test('foofoo bar foo'), re.lastIndex, re.test('foofoo bar foo'), re.lastIndex, re.test('foofoo bar foo'), re.lastIndex];\nconst ml = /^b/my; ml.lastIndex = 2;\nreturn [a, ml.exec('a\\nb').index, ml.lastIndex, /b/y.test('ab'), 'ab'.search(/b/y)];",
    },
    {
      name: "regexp_sticky_match_and_replace_advance_lastIndex",
      code: "const re = /b/y, out = [];\nre.lastIndex = 1;\nout.push('abb'.match(re).index, re.lastIndex, 'abb'.replace(re, 'x'), re.lastIndex, 'abb'.replace(re, 'x'), re.lastIndex);\nreturn out;",
    },
    {
      name: "regexp_sticky_tokenizer",
      code: "const re = /\\s*(?:(\\d+(?:\\.\\d+)?)|([a-z_]\\w*)|(==|[-+*\\/()=]))/iy;\nconst lex = src => { const out = []; re.lastIndex = 0; while (re.lastIndex < src.length) { const at = re.lastIndex, m = re.exec(src); if (!m) return [out, 'bad char at ' + at]; out.push(m[1] !== undefined ? +m[1] : m[2] ? 'id:' + m[2] : m[3]); } return out; };\nreturn [lex('x1 = 3.5*(foo + 12)==y'), lex('a + $')];",
    },
    {
      name: "regexp_empty_match_loop_with_manual_advance",
      code: "const re = /x*/g, s = 'axxb', out = [];\nlet m;\nwhile ((m = re.exec(s))) { out.push([m.index, m[0], re.lastIndex]); if (m[0] === '') re.lastIndex++; }\nreturn [out, re.lastIndex, s.match(re), s.replace(re, '-')];",
    },
    {
      name: "regexp_literal_in_loop_and_function_makes_fresh_objects",
      code: "const make = () => /a/g, x = make(), y = make(), out = [];\nx.lastIndex = 1;\nfor (let i = 0; i < 3; i++) { const re = /a/g; out.push(re.test('aa'), re.lastIndex); }\nreturn [x === y, y.lastIndex, out];",
    },
    {
      name: "regexp_match_object_shape_and_destructuring",
      code: "const m = /(?<k>\\w+)=(?<v>\\w+)?/.exec(' ab= cd');\nconst { index, input, groups: { k, v = 'none' }, 1: first, length } = m;\nconst [, a, b = 'dflt'] = m;\nreturn [Object.keys(m), index, input, k, v, first, length, a, b, JSON.stringify(m), Object.keys(m.groups), JSON.stringify(m.groups), 'zz'.match(/z/).groups === undefined];",
    },
    {
      name: "regexp_groups_object_has_no_prototype",
      code: "const g = /(?<constructor>x)|(?<toString>y)/.exec('x').groups;\nreturn [g.constructor, g.toString === undefined, 'valueOf' in g, 'hasOwnProperty' in g, 'y'.replace(/(?<constructor>x)|(?<toString>y)/, '[$<toString>$<constructor>]')];",
    },
    {
      name: "regexp_input_is_coerced_to_string",
      code: "return [/undefined/.test(), /null/.exec(null)[0], /^12$/.test(12), /,/.exec([1, 2]).input, /object/.exec({}).index, /^t/.test(true), /^x$/.test({ toString() { return 'x'; } }), /NaN|-?0/.exec(-0)[0]];",
    },
    {
      name: "regexp_throwing_input_leaves_lastIndex",
      code: "const re = /a/g; re.lastIndex = 1;\nlet name; try { re.test({ toString() { throw new RangeError('q'); } }); } catch (e) { name = e.name; }\nreturn [name, re.lastIndex, re.test('aa'), re.lastIndex];",
    },
    {
      name: "string_match_replace_search_split_treatment_of_lastIndex",
      code: "const probe = f => { const re = /b/g; re.lastIndex = 3; const r = f(re); return [r, re.lastIndex]; };\nreturn [probe(re => 'abab'.match(re)), probe(re => 'abab'.replace(re, 'x')), probe(re => 'abab'.replaceAll(re, 'x')), probe(re => 'abab'.search(re)), probe(re => 'abab'.split(re)), probe(re => 'aaaa'.match(re))];",
    },
    {
      name: "regexp_methods_as_values",
      code: "const digit = /\\d/, t = digit.test.bind(digit);\nreturn [['1', 'a', '2'].filter(RegExp.prototype.test, digit), ['1', 'a'].map(x => t(x)), RegExp.prototype.exec.call(/b(c)/, 'abc')[1], typeof /a/, /a/ == /a/, JSON.stringify({ r: /a/, l: [/b/g] })];",
    },
    {
      name: "matchAll_starts_at_lastIndex",
      code: "const re = /\\d/g; re.lastIndex = 2;\nreturn [[...'1a2b3'.matchAll(re)].map(m => m[0]), re.lastIndex];",
    },
    {
      name: "match_with_global_sticky_flags",
      code: "return ['XXb'.match(/X/gy), 'aXX'.match(/X/gy)];",
    },
    {
      name: "regexp_lastIndex_inside_surrogate_pair",
      code: "const re = /./gu; re.lastIndex = 1;\nreturn [re.exec('😀b')[0], re.lastIndex];",
    },
    {
      name: "matchAll_lastIndex_edges",
      code: "const at = (re, i) => { re.lastIndex = i; return [...'😀b'.matchAll(re)].map(m => m.index); };\nreturn [at(/./gu, 1), at(/$/g, 3), at(/$/g, 4), at(/b/gy, 2), at(/b/gy, 0)];",
    },

    // replace / replaceAll
    {
      name: "replace_dollar_patterns_with_missing_groups",
      code: "const s = 'abc';\nreturn [s.replace(/(a)(z)?/, '[$2|$3|$0|$00|$01|$1$1|$12|$]'), s.replace(/b/, \"$`-$'-$&-$$-$$$&\"), s.replace(/(?<=a)b/, \"[$`|$'|$&]\"), s.replace(/a/, '$1$2'), 'aa'.replace(/a/g, \"$'-\")];",
    },
    {
      name: "replace_named_group_templates",
      code: "const re = /(?<first>a)(?<opt>q)?/;\nreturn ['abc'.replace(re, '[$<first>$<opt>$<nope>]'), 'abc'.replace(re, '$<first'), 'abc'.replace(re, '$<>x'), 'abc'.replace(/(a)/, '$<first>'), 'abc'.replace('b', '$<x>$1')];",
    },
    {
      name: "replace_string_pattern_expands_only_context_patterns",
      code: "return ['abcb'.replace('b', \"($&|$`|$'|$$|$1|$)\"), 'abcb'.replaceAll('b', \"<$`|$'>\"), 'a.b.c'.replaceAll('.', '$$'), 'x+x'.replace('+', '$&$&'), 'aaa'.replaceAll('aa', '[$&]')];",
    },
    {
      name: "replace_callback_arguments",
      code: "const log = [];\n'x1y22'.replace(/([a-z])(\\d)(\\d)?/g, (...a) => { log.push(a); return ''; });\n'k=v'.replace(/(?<k>\\w)=(?<v>\\w)/, (...a) => { const g = a.pop(); log.push([a.length, g.k + g.v, typeof a[a.length - 1]]); });\n'aba'.replaceAll('a', (...a) => { log.push(a); return ''; });\nreturn log;",
    },
    {
      name: "replace_callback_result_is_stringified_and_not_expanded",
      code: "return ['x'.replace(/x/, () => '$&$1'), 'x'.replace('x', () => '$$'), 'x'.replace(/x/, () => undefined), 'x'.replace(/x/, () => null), 'x'.replace(/x/, () => [1, [2]]), 'x'.replace(/x/, () => ({ toString() { return 'T'; }, valueOf() { return 'V'; } })), 'x'.replace(/x/, () => -0)];",
    },
    {
      name: "replace_callback_reentrancy_and_this",
      strict: true,
      code: "const re = /\\w/g, seen = [];\nconst out = 'abc'.replace(re, function (m) { seen.push(this === undefined, re.lastIndex); re.lastIndex = 0; return m + 'zz'.replace(/z/g, () => m.toUpperCase()) + re.test('q'); });\nreturn [out, seen, re.lastIndex, 'abc'.replace(/b/g, function () { return arguments.length; })];",
    },
    {
      name: "replace_callback_throw_escapes_and_stops",
      code: "let calls = 0, name;\ntry { 'abc'.replace(/./g, m => { calls++; if (m === 'b') throw new RangeError('x'); return m; }); } catch (e) { name = e.name; }\nreturn [calls, name, 'abc'.replace(/x/, () => { throw 1; })];",
    },
    {
      name: "replace_missing_or_odd_replacement_values",
      code: "return ['abc'.replace('b'), 'abc'.replace(/b/, undefined), 'abc'.replace(/b/, null), 'abc'.replace(/b/, 7), 'aundefinedb'.replace(undefined, '-'), 'a1b1'.replaceAll(1, 2), 'a,b'.replace([','], ';'), 'abc'.replace('b', { toString() { return '[$&]'; } })];",
    },
    {
      name: "replace_empty_pattern_positions",
      code: "return ['abc'.replaceAll('', '-'), ''.replaceAll('', 'x'), ''.replace('', 'y'), 'abc'.replace('', '^'), 'abc'.replace(/(?:)/g, '.'), 'abc'.replace(/$/, '!'), 'abc'.replaceAll('', (m, i) => i), 'aéb'.replace(/(?=)/g, '|')];",
    },
    {
      name: "replace_offsets_count_utf16_units",
      code: "return ['😀a😀b'.replace(/[ab]/g, (m, i) => i), '😀a😀a'.replaceAll('a', (m, i) => i), 'é日😀x'.replace('x', (m, i) => i), [...'aéb😀c'.matchAll(/[bc]/g)].map(m => m.index), 'éa'.search('a'), '日本😀!'.search(/!/)];",
    },
    {
      name: "replace_html_escape_and_mini_markdown",
      code: "const esc = s => s.replace(/[&<>\"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '\"': '&quot;', \"'\": '&#39;' }[c]));\nconst md = s => esc(s).replace(/^(#{1,3}) (.*)$/gm, (_, h, t) => `<h${h.length}>${t}</h${h.length}>`).replace(/\\*\\*(.+?)\\*\\*/g, '<b>$1</b>').replace(/\\*(.+?)\\*/g, '<i>$1</i>').replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\\[([^\\]]+)\\]\\(([^)]+)\\)/g, '<a href=\"$2\">$1</a>');\nreturn md('# T & \"q\"\\n## Sub\\n**bold *in* it** and `a<b` [x](y?z=1&w)');",
    },
    {
      name: "replace_template_engine_with_paths_and_filters",
      code: "const data = { user: { name: 'ada', tags: ['x', 'y'] }, n: 0 };\nconst filters = { up: s => s.toUpperCase(), len: v => v.length };\nconst render = t => t.replace(/\\{\\{\\s*([\\w.]+)\\s*(?:\\|\\s*(\\w+)\\s*)?\\}\\}/g, (m, path, f) => { const v = path.split('.').reduce((o, k) => o?.[k], data); return v === undefined ? m : f ? filters[f](v) : v; });\nreturn render('Hi {{ user.name | up }}! {{user.tags}} {{user.tags|len}} {{n}} {{ user.nope.x }} {{ user.tags.1 }} {n}');",
    },
    {
      name: "replace_with_global_and_sticky_flags",
      code: "const re = /a(.)/gy; re.lastIndex = 2;\nreturn ['abacba'.replace(re, '<$1>'), re.lastIndex, 'abacba'.replaceAll(re, (m, x, i) => x + i), 'xab'.replace(re, '-')];",
    },

    // split
    {
      name: "split_captures_and_undefined_pieces",
      code: "return ['A<B>bold</B>and<CODE>coded</CODE>'.split(/<(\\/)?([^<>]+)>/), 'ab'.split(/(-)?/), 'a1b2'.split(/(\\d)/), 'a1b2'.split(/(\\d)/, 3), 'a-b'.split(/(?:(-)|(\\+))/), 'x'.split(/(x)/)];",
    },
    {
      name: "split_empty_matches_and_empty_input",
      code: "return ['abc'.split(/(?:)/), ''.split(/x/), ''.split(/(?:)/), ''.split(/$/), 'aXbX'.split(/X*/), 'ab'.split(/$/), 'ab'.split(/^/), 'aaa'.split(/a/), 'a  b'.split(/ */), 'camelCaseHTTP'.split(/(?=[A-Z])/)];",
    },
    {
      name: "split_limit_is_to_uint32",
      code: "const s = 'a,b,c';\nreturn [s.split(',', -1), s.split(',', 4294967297), s.split(',', 1.9), s.split(',', NaN), s.split(',', '2'), s.split(',', undefined).length, s.split(undefined, 0), s.split(undefined, 1), s.split(/,/, 2), s.split('', 3)];",
    },
    {
      name: "split_csv_with_quotes",
      code: "const row = l => l.split(/,(?=(?:[^\"]*\"[^\"]*\")*[^\"]*$)/).map(c => c.replace(/^\"([\\s\\S]*)\"$/, '$1').replace(/\"\"/g, '\"'));\nreturn [row('1,\"a,b\",\"say \"\"hi\"\"\",,x'), row('\"\",\",\"'), 'k: v: w'.split(/:\\s*(.*)/s), ' a  b '.split(/\\s+/), 'a;b,c d'.split(/[;, ]/)];",
    },
    {
      name: "split_ignores_sticky_flag",
      code: "return ['a-b-c'.split(/-/y), 'a1b2'.split(/\\d/gy), 'a, b'.split(/,\\s*/y)];",
    },

    // Real-world parsing patterns
    {
      name: "pattern_number_grouping_and_case_styles",
      code: "const group = s => s.replace(/\\B(?=(\\d{3})+(?!\\d))/g, ',');\nconst camel = s => s.replace(/[-_\\s]+(\\w)/g, (_, c) => c.toUpperCase());\nconst snake = s => s.replace(/([a-z\\d])([A-Z])/g, '$1_$2').replace(/([A-Z]+)([A-Z][a-z])/g, '$1_$2').toLowerCase();\nreturn [group('1234567'), group('123'), group('-1000000'), group((1234567.5).toFixed(0)), camel('foo_bar-baz  qux'), snake('parseHTTPResponseCode2Go')];",
    },
    {
      name: "pattern_url_parser",
      code: "const re = /^(?<scheme>\\w+):\\/\\/(?:(?<user>[^:@\\/]+)(?::(?<pass>[^@\\/]*))?@)?(?<host>[^:\\/?#]+)(?::(?<port>\\d+))?(?<path>[^?#]*)(?:\\?(?<query>[^#]*))?(?:#(?<hash>.*))?$/;\nconst p = u => { const g = u.match(re)?.groups; return g && { ...g, port: Number(g.port ?? 80), query: Object.fromEntries((g.query ?? '').split('&').filter(Boolean).map(kv => kv.split('=').map(decodeURIComponent))) }; };\nconst a = p('https://u:p@ho.st:8443/a/b?x=1&y=%C3%A9#top'), b = p('http://h');\nreturn [a.scheme, a.user, a.pass, a.host, a.port, a.path, a.query, a.hash, b.user === undefined, b.port, b.path, b.query, p('nope') === undefined];",
    },
    {
      name: "pattern_json_tokenizer_and_validator",
      code: "const src = '{\"a\\\\\"b\": [1, -2.5e3, true, null], \"u\": \"\\\\u00e9\"}';\nconst toks = src.match(/\"(?:\\\\.|[^\"\\\\])*\"|-?\\d+(?:\\.\\d+)?(?:e[+-]?\\d+)?|true|false|null|[{}\\[\\],:]/gi);\nconst rest = src.replace(/\"(?:\\\\.|[^\"\\\\])*\"/g, '').replace(/[-\\d.e\\s\\[\\]{},:]|true|null/g, '');\nreturn [toks, rest, toks.filter(t => t[0] === '\"').map(t => JSON.parse(t))];",
    },
    {
      name: "pattern_anchored_validators",
      code: "const ip = /^(?:(?:25[0-5]|2[0-4]\\d|1?\\d?\\d)(?:\\.(?!$)|$)){4}$/, pw = /^(?=.*[A-Z])(?=.*\\d)(?!.*\\s).{6,}$/, mail = /^[a-z0-9]+(?:[._+-][a-z0-9]+)*@(?:[a-z0-9-]+\\.)+[a-z]{2,}$/i;\nreturn [['192.168.1.255', '256.1.1.1', '1.2.3', '1.2.3.4.'].map(x => ip.test(x)), ['Abcde1', 'abcde1', 'Abc de1', 'A1b'].map(x => pw.test(x)), ['John.doe+1@mail.example.COM', 'a..b@c.de', 'a@b'].map(x => mail.test(x))];",
    },
    {
      name: "pattern_regex_escape_round_trip",
      code: "const esc = s => s.replace(/[.*+?^${}()|[\\]\\\\\\/]/g, '\\\\$&');\nconst nasty = ['a.b*c', '$^', '(x|y)', '[z]\\\\', 'a/b?', '{1}'];\nreturn nasty.map(s => { const re = new RegExp('^' + esc(s) + '$'); return re.test(s) && !re.test(s + 'x') && ('<' + s + '>').replace(new RegExp(esc(s), 'g'), '') === '<>'; });",
    },
    {
      name: "pattern_run_length_codec",
      code: "const enc = s => s.replace(/(.)\\1*/gs, (m, c) => (m.length > 1 ? m.length : '') + c), dec = s => s.replace(/(\\d+)(\\D)/g, (_, n, c) => c.repeat(n));\nconst s = 'WWWWWWWWWWWWBWWaé\\n\\n\\nzz';\nreturn [enc(s), dec(enc(s)) === s, enc(''), dec('10a2 b')];",
    },
    {
      name: "pattern_log_parsing_reduce_and_sort",
      code: "const log = '2024-01-02 ERROR [db] timeout after 30ms\\n2024-01-02 INFO [web] ok\\n2024-01-03 ERROR [web] 500 after 7ms\\ngarbage';\nconst re = /^(?<d>\\d{4}-\\d\\d-\\d\\d) (?<lvl>[A-Z]+) \\[(?<src>\\w+)\\] (?<msg>.*?)(?: after (?<ms>\\d+)ms)?$/gm;\nconst rows = [...log.matchAll(re)].map(({ groups: g, index }) => ({ ...g, ms: g.ms === undefined ? null : +g.ms, index }));\nreturn [rows, rows.filter(r => r.lvl === 'ERROR').sort((a, b) => a.ms - b.ms).map(r => `${r.src}:${r.ms}`).join()];",
    },
    {
      name: "pattern_async_replace_with_matchAll",
      async: true,
      code: "const lookup = async k => { await null; if (k === 'bad') throw new Error('no ' + k); return k.toUpperCase(); };\nconst expand = async s => { let out = '', at = 0; for (const m of s.matchAll(/%(\\w+)%/g)) { out += s.slice(at, m.index) + await lookup(m[1]).catch(e => `<${e.message}>`); at = m.index + m[0].length; } return out + s.slice(at); };\nreturn Promise.all([expand('é %a%, %bad%😀%b%.'), expand('plain'), expand('%x%')]);",
    },
    {
      name: "pattern_shared_global_regex_across_awaits",
      async: true,
      code: "const re = /\\d/g, log = [];\nconst step = async (tag, s) => { while (re.test(s)) { log.push(tag + re.lastIndex); await null; } log.push(tag + 'end'); };\nawait step('a', '1x2');\nawait step('b', '34');\nreturn [log, re.lastIndex];",
    },

    // Unicode
    {
      name: "unicode_flag_matches_whole_code_points",
      code: "return [/^.$/u.test('😀'), '😀x'.match(/./gu), /[😀-😂]+/u.exec('a😁😂')[0], '😀é'.split(/(?:)/u), /\\ud83d\\ude00/u.test('😀'), /\\u{1F600}{2}/u.exec('x😀😀').index, 'a😀b'.replace(/[^a-z]/gu, '_'), /(?<=😀)b/u.exec('a😀b').index, /^[^x]$/u.test('😀')];",
    },
    {
      name: "unicode_literals_in_patterns_and_names",
      code: "return ['naïve café'.match(/[a-zà-ÿ]+/g), /日(本|語)+/.exec('x日本語')[1], /(?<été>a)\\k<été>/.exec('aa').groups['été'], '«a» «bé»'.match(/(?<=«)[^»]+(?=»)/g), /é{2}/.test('éé'), 'aéb'.replace(/é/, \"[$`$'$&]\"), /[é-ü]+/.exec('aèêëz')[0]];",
    },
    {
      name: "unicode_exec_loop_lastIndex_units",
      code: "const re = /(\\d)|(é)/g, s = '😀1é😀2', out = [];\nlet m;\nwhile ((m = re.exec(s))) out.push([m.index, re.lastIndex, m[1] ?? m[2]]);\nreturn [out, s.lastIndexOf('😀'), s.indexOf('é'), s.length];",
    },
    {
      name: "string_code_point_iteration_vs_units",
      code: "const s = 'a😀é日';\nreturn [s.length, [...s], Array.from(s, c => c.codePointAt(0)), Array.from({ length: s.length }, (_, i) => s.charCodeAt(i)), s.codePointAt(2), s.at(-1), s.slice(3), s.substring(4, 3), s.substr(-2, 1), Object.keys(s).length];",
    },
    {
      name: "string_from_code_point_and_char_code_pairs",
      code: "const err = v => { try { return String.fromCodePoint(v); } catch (e) { return e.name; } };\nreturn [String.fromCharCode(0xD83D, 0xDE00) === '😀', String.fromCharCode(65601, '66', null).length, String.fromCharCode(65601), String.fromCodePoint(0x1F600, 97), [-1, 1.5, 0x110000, 'x', Infinity].map(err), String.fromCodePoint('0x41')];",
    },
    {
      name: "string_combining_marks_are_separate",
      code: "const s = 'e\\u0301';\nreturn [s.length, s === 'é', s.split('').length, s.toUpperCase() === 'E\\u0301', /^.$/.test(s), /^.\\u0301$/.test(s), [...'👩‍💻'].length, '👩‍💻'.length];",
    },
    {
      name: "string_case_mapping_that_changes_length",
      code: "return ['straße'.toUpperCase(), 'ŉ'.toUpperCase(), 'ﬃ'.toUpperCase(), 'ΐ'.toUpperCase().length, 'İ'.toLowerCase().length, 'ǅ'.toUpperCase() + 'ǅ'.toLowerCase(), 'ÿµı'.toUpperCase(), 'ΟΔΟΣ ΣΑΣ Σ'.toLowerCase(), '𐐨'.toUpperCase() === '𐐀', 'ⅷ'.toUpperCase(), 'ẞ'.toLowerCase(), 'Ω'.toLowerCase() === 'ω'];",
    },

    // String methods with odd arguments
    {
      name: "string_position_arguments_are_coerced",
      code: "const s = 'abcdef';\nreturn [s.slice(null, 2), s.slice('4'), s.slice(-Infinity, 1), s.slice(2, NaN), s.substring(NaN, 2), s.substring('3', 1), s.substring(2, -1), s.at('1'), s.at(-1.9), s.charAt(true), s.charAt(1.9), s.charCodeAt(), s.substr(-3, 2), s.substr(1, -1), s.at(NaN), s.charAt(-1)];",
    },
    {
      name: "string_search_positions_and_empty_needles",
      code: "const s = 'abcabc';\nreturn [s.indexOf('', 10), s.lastIndexOf(''), s.lastIndexOf('', 2), s.indexOf('c', -5), s.lastIndexOf('a', -5), s.lastIndexOf('abc', 2), s.lastIndexOf('c', NaN), s.includes('', 99), s.startsWith('', 9), s.endsWith('c', 3), s.endsWith('', -1), 'undefined'.indexOf(), 'nullx'.startsWith(null), 'a1'.includes(1)];",
    },
    {
      name: "string_search_methods_reject_regexp",
      code: "return ['includes', 'startsWith', 'endsWith'].map(m => { try { return 'a'[m](/a/); } catch (e) { return e.name; } });",
    },
    {
      name: "string_pad_and_repeat_coercions",
      code: "const err = f => { try { return f(); } catch (e) { return e.name; } };\nreturn ['ab'.padStart(7, 'xyz'), 'ab'.padEnd(7, 'xyz'), 'ab'.padStart(5, ''), 'ab'.padEnd(5, null), 'ab'.padStart('4', 0), 'ab'.padEnd(4, undefined), 'ab'.repeat('2'), 'ab'.repeat(1.9), 'ab'.repeat(undefined), 'ab'.repeat(-0.5), err(() => 'ab'.repeat(Infinity)), ''.repeat(4), 'é'.padStart(3, '日本')];",
    },
    {
      name: "string_objects_as_values_use_toString_then_valueOf",
      code: "const o = { toString() { return 's'; }, valueOf() { return 'v'; } }, w = { toString() { return {}; }, valueOf() { return 7; } };\nconst err = f => { try { return f(); } catch (e) { return e.name; } };\nreturn [`${o}`, '' + o, String(o), 'x'.concat(o, null, undefined, [2, [3]], true), `${w}`, String(w), [o, w].join('-'), err(() => `${{ toString() { return {}; }, valueOf() { return {}; } }}`), 'asb'.split(o), 'asb'.indexOf(o)];",
    },
    {
      name: "string_index_and_length_are_read_only",
      strict: true,
      code: "const err = f => { try { f(); return 'ok'; } catch (e) { return e.name; } };\nconst s = 'abc';\nreturn [err(() => { s[0] = 'x'; }), err(() => { s.length = 1; }), err(() => { s.foo = 1; }), s, s.foo === undefined, s[1.5] === undefined, s[-1] === undefined, s['01'] === undefined, s['1'], 'length' in [s], s.hasOwnProperty('length'), s.hasOwnProperty(3), Object.keys(s), { ...s }];",
    },
    {
      name: "string_comparison_by_code_unit",
      code: "return ['a' < 'B', 'Z' < 'a', 'ab' < 'abc', '' < 'a', '10' < '9', '10' < 9, 'é' < 'z', '日' > 'é', ['b', 'a', 'C', 'é', 'e', 10, 9, 1, ''].sort(), 'a' == new Date(NaN), [1] == '1', '\\n' == 0];",
    },
    {
      name: "string_compound_assignment_evaluation_order",
      code: "let s = 'a'; const f = () => { s = 'b'; return 'c'; };\ns += f();\nlet t = 'a'; t += t += t;\nconst o = { s: 'x' }; o.s += o.s += 1;\nlet n = '5'; const old = n++;\nreturn [s, t, o.s, n, old, '3' - '1' + '2', 1 + +'1', 'b' + -'a', '5' * '2' + '1'];",
    },
    {
      name: "string_built_in_large_loop_keeps_content",
      code: "let s = '', u = '';\nfor (let i = 0; i < 1500; i++) { s += i % 7; u += i % 100 ? 'x' : 'é'; if (i % 500 === 0) s = s.slice(0); }\nlet h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;\nreturn [s.length, h, s.slice(-9), u.length, u.split('é').length, u.indexOf('é', 101), u.lastIndexOf('é'), u.replace(/x+/g, '').length];",
    },

    // Templates and lexing
    {
      name: "template_nested_templates_braces_and_comments",
      code: "const f = xs => `<${xs.map((x, i) => `${i ? `, ` : ''}${x > 1 ? `{${x}}` : `$\\{${x}`}`).join('')}>`;\nreturn [f([1, 2, 3]), `${\"}\" + '`'}${/[}`]/.test('}')}`, `${/* } */ { a: { b: '}' } }.a.b}`, `${(() => { return `${'}'}`; })()}`, `$${1}$$ {} $`, `\\`\\${x}\\\\${1}\\\\`];",
    },
    {
      name: "template_values_are_stringified_like_string",
      code: "return `${null}|${undefined}|${-0}|${[1, [2, null]]}|${{}}|${1e21}|${1e-7}|${true}|${/a\\/b/gi}|${new TypeError('m')}|${[]}|${(1, 2)}`;",
    },
    {
      name: "template_line_continuations_and_escapes",
      code: "const a = `x\\\ny`, b = 'x\\\ny', c = `x\ny`;\nreturn [a, b, a === b, c.length, `\\u{1F600}\\x41\\u0042\\0`.length, '\\u2028'.length, \"\\'\\\"\\\\\\b\\f\\v\".length, `a\\r\\nb`.length];",
    },
    {
      name: "template_evaluation_order_and_side_effects",
      code: "const log = [], t = n => ({ toString() { log.push('s' + n); return n; } }), v = n => { log.push('e' + n); return t(n); };\nconst r = `${v('a')}-${v('b')}`;\nlet i = 0; const c = `${i++}${i++}${i}`;\nreturn [r, log, c, `${i}` in { 2: 1 }, `a` + `b` === `ab`];",
    },
    {
      name: "lexer_regex_versus_division",
      code: "const g = 2, o = { v: 8 }, a = [16];\nlet i = 8, hit = 0;\nconst post = i-- / 2 / g;\nif (true) /x/.test('x') && hit++;\n{ hit++ } /x/g.test('x') && hit++;\nconst fn = x => /=>/.test(x), chained = (() => 8)() / 2 / 1;\nreturn [o.v / 4 / g, a[0] /4/ g, post, i, hit, fn('=>'), chained, typeof /a/, !/a/.test('b'), +/a/.test('a'), 4 / 2 /* c */ / 1, 'x' in { x: /x/ } ? /y/.source : /z/.source, [/[/]\\/[\\]/]/.source, /\\/\\*/.source].length];",
    },

    // Number and string conversion
    {
      name: "number_from_string_grammar",
      code: "return ['', ' 12\\n', '0b11', '0o17', '0xfF', '-0x1', '1_0', '1e3', '.5', '5.', '.', '+.5e-1', 'Infinity', '-Infinity', 'infinity', '1 2', '0x', '1e', '\\u00a07\\ufeff', '--1', '1n', '00012', '1e1000', '-0'].map(Number);",
    },
    {
      name: "parseInt_and_parseFloat_prefix_rules",
      code: "return [['0x1F', '12px', '', '-0', '0b1', '1e3', ' \\n+7', '٣', '-', '9007199254740993'].map(s => parseInt(s)), parseInt('z', 36), parseInt(null, 36), parseInt('19', 8), parseInt('10', 1), parseInt('10', 37), parseInt('0x10', 16), parseInt('0x10', 10), parseInt('123', 2 ** 32 + 10), parseInt(1e21), parseInt(0.0000005), ['.5.5', '-.5e-2x', 'Infinityx', '1e+', '0x10', '-0', '-.', '1_000'].map(s => parseFloat(s)), ['1', '2', '3'].map(parseInt)];",
    },
    {
      name: "number_to_string_switches_notation",
      code: "return [1e21, 1e20, 123456789012345680000, 1e-6, 1e-7, 1.5e-9, 5e-324, 1.7976931348623157e308, -1e-7, 0.1 + 0.2, 1 / 3, 4.35, 2 ** 53, -(2 ** 31), 1.10].map(x => [String(x), `${x}` === x + '', Number(String(x)) === x]);",
    },
    {
      name: "number_to_string_radix_integers_and_dyadic_fractions",
      code: "const err = r => { try { return (1).toString(r); } catch (e) { return e.name; } };\nreturn [(255).toString(16), (-255).toString(2), (35).toString(36), (2 ** 53).toString(7), (0.5).toString(2), (-7.625).toString(2), (255).toString(undefined), (25).toString('36'), (255).toString(10.9), [0, 1, 37, null, NaN].map(err), (-0).toString(2), NaN.toString(2), (-Infinity).toString(16)];",
    },
    {
      name: "number_string_hex_color_and_binary_round_trip",
      code: "const rgb = h => /^#?([a-f\\d]{2})([a-f\\d]{2})([a-f\\d]{2})$/i.exec(h).slice(1).map(x => parseInt(x, 16)), hex = a => '#' + a.map(n => n.toString(16).padStart(2, '0')).join('');\nconst bits = s => Array.from(s, c => c.codePointAt(0).toString(2).padStart(8, '0')).join(' '), text = b => b.split(' ').map(x => String.fromCodePoint(parseInt(x, 2))).join('');\nreturn [rgb('0AfF07'), hex(rgb('#0AfF07')), bits('Hi é'), text(bits('Hi é😀'))];",
    },
    {
      name: "uri_encoding_of_unicode_and_malformed_input",
      code: "const err = s => { try { return decodeURIComponent(s); } catch (e) { return e.name; } };\nreturn [encodeURIComponent('é😀 &/'), encodeURIComponent(\"-_.!~*'()\"), encodeURI('a b/é?x=1&y=#z'), decodeURI('%23%20%C3%A9'), ['%', '%C3%28', '%ED%A0%80', '%F0%9F%98%80', '%e9', '+%2B'].map(err)];",
    },
    {
      name: "index_with_array_key",
      code: "const i = [1], a = [7, 8], t = new Uint8Array([4, 5]), before = ['abc'[i], a[i], t[i], { 1: 9 }[i]];\na[i] = 6; t[i] = 3;\nreturn [before, a, t[1], Object.keys(a)];",
    },
    {
      name: "string_relational_compare_is_by_utf16_unit",
      code: "const a = '\\uFFFF', b = '😀';\nreturn [a < b, a > b, a <= b, 'ﬁ' >= b, [b, a].sort()[0] === b];",
    },
    {
      name: "json_parse_accepts_unpaired_surrogate_escape",
      code: "return JSON.parse('\"a\\\\ud800b\"').length;",
    },
    {
      name: "final_sigma_skips_punctuation_and_marks",
      code: "return ['ΟΣ:Α'.toLowerCase(), \"ΑΣ'Σ\".toLowerCase(), 'Α\\u0301Σ'.toLowerCase(), 'ßΣ'.toLowerCase(), 'ΑΣ.'.toLowerCase()];",
    },
    {
      name: "string_method_call_on_non_string_receiver",
      code: "return [String.prototype.slice.call(12345, 1, 3), String.prototype.replace.call(123, /2/, 'x'), String.prototype.toUpperCase.call(true), String.prototype.split.call(1.5, '.')];",
    },
    {
      name: "string_raw_called_as_function",
      code: "return String.raw({ raw: ['a', 'b', 'c'] }, 1, 2);",
    },
    {
      name: "small_fraction_to_string_radix",
      code: "return [(2 ** -60).toString(2), (2 ** -60).toString(16), (1e-7).toString(2), (2 ** -70 + 2 ** -90).toString(2)];",
    },
    {
      name: "power_of_two_radix_parsing_rounds_once",
      code: "return [parseInt('0x45511080690192889'), Number('0x45511080690192889'), parseInt('1' + '0'.repeat(52) + '1101', 2), Number('0b1' + '0'.repeat(52) + '1101')];",
    },
    {
      name: "string_methods_convert_or_refuse_their_receiver",
      code: "const t = f => { try { return f(); } catch (e) { return e.name; } }; const P = String.prototype, up = ''.toUpperCase; return [P.trim.call({ toString() { return ' x '; } }), P.concat.call([1, 2], 'z'), t(() => P.trim.call(null)), t(() => P.slice.call(undefined, 1)), t(() => P.toString.call(1)), t(() => P.valueOf.call({})), t(() => P.trim.call({ toString() { throw new RangeError(); } })), { up, toString() { return 'o'; } }.up(), ''.slice === P.slice, up.name, Object.getPrototypeOf('') === P];",
    },
    {
      name: "string_raw_edge_cases",
      code: "const t = f => { try { return f(); } catch (e) { return e.name; } }; return [String.raw({ raw: 'abc' }, '-', '+', '!'), String.raw({ raw: [] }, 1), String.raw({ raw: { length: 2, 0: 'p', 1: 'q' } }, { toString() { return '/'; } }), String.raw({ raw: ['a', 'b'] }), t(() => String.raw()), t(() => String.raw({}))];",
    },
    {
      name: "sort_and_compare_long_common_prefixes",
      code: "const p = 'é'.repeat(100), l = ['\uE000', '😀', 'z', '', '\uFFFD', '一', '\u{10FFFF}'].map(x => p + x); return [l.slice().sort().map(x => x.slice(100)), l.map(x => l.map(y => x < y ? 1 : 0).join('')), p + 'a' < p, p <= p];",
    },
    ...[
      ["upper_case", "'é'.repeat(2000)", "s = l.toUpperCase()"],
      ["lower_case_sigma", "'Σ'.repeat(2000)", "s = l.toLowerCase()"],
      ["compare", "'a'.repeat(4000)", "s = l + 'b' < l + 'c'"],
    ].map(([name, text, step]) => ({
      name: "steps_are_charged_for_long_text_" + name,
      mode: "bloodjs_limit",
      bloodjsArgs: ["--max-steps", "300000"],
      timeoutMs: 3000,
      code: `const l = ${text}; let s; while (true) { ${step}; }`,
      expectError: ["StepBudgetExceeded"],
    })),

    // RegExp work counts towards the limits
    {
      name: "regexp_global_match_with_many_groups",
      code: "return 'a'.repeat(8000).match(new RegExp('a|' + '()|'.repeat(1000) + 'z', 'g')).length;",
    },
    {
      name: "regexp_step_cost_does_not_grow_with_groups",
      mode: "bloodjs_limit",
      bloodjsArgs: ["--max-steps", "1000000"],
      expectError: "StepBudgetExceeded",
      timeoutMs: 2000,
      code: "// 1 million steps must take milliseconds with 20,000 capture groups too\nnew RegExp('^(?:a*a*b|' + '()|'.repeat(20000) + 'z)').test('a'.repeat(4000));",
    },
    {
      name: "regexp_backtracking_stacks_count_as_memory",
      mode: "bloodjs_limit",
      bloodjsArgs: ["--max-mem", "4194304"],
      expectError: "MemoryLimitExceeded",
      code: "/^(?:a|b)*$/.test('ab'.repeat(200000));",
    },
    {
      name: "regexp_matchAll_results_count_as_memory",
      mode: "bloodjs_limit",
      bloodjsArgs: ["--max-mem", "4194304"],
      expectError: "MemoryLimitExceeded",
      code: "'a'.repeat(8000).matchAll(new RegExp('a|' + '()|'.repeat(1000) + 'z', 'g')).length;",
    },
    {
      name: "regexp_replace_template_stops_at_memory_limit",
      mode: "bloodjs_limit",
      bloodjsArgs: ["--max-mem", "4194304"],
      expectError: "MemoryLimitExceeded",
      code: "'a'.repeat(1000000).replace(/$/, '$`'.repeat(3000)).length;",
    },
    {
      name: "regexp_match_stops_at_deadline",
      mode: "bloodjs_limit",
      bloodjsArgs: ["--deadline-ms", "50", "--max-steps", "3000000000"],
      expectError: "TimeoutExceeded",
      timeoutMs: 2000,
      code: "/^(?:a*a*b|z)/.test('a'.repeat(100000));",
    },

    // Reported bugs. baseline.json lists the ones that are still open.
    {
      name: "regexp_lastIndex_keeps_assigned_value",
      code: "const re = /a/g, out = [];\nfor (const v of [-1, '1', 1.5, 2 ** 32]) { re.lastIndex = v; out.push(re.lastIndex, re.test('aaa'), re.lastIndex); }\nreturn out;",
    },
    {
      name: "regexp_expando_property",
      code: "const re = /a/; re.note = 'n'; return re.note;",
    },
    {
      name: "regexp_surrogate_pair_ranges_without_unicode_flag",
      code: "const s = 'a😀b';\nreturn [s.replace(/[\\uD800-\\uDBFF][\\uDC00-\\uDFFF]/g, '_'), s.replace(/[\\uD800-\\uDFFF]/g, ''), s.replace(/\\ud83d\\ude00/g, '_'), /[\\uD83C-\\uDBFF]/.test(s)];",
    },
    {
      name: "regexp_dot_and_classes_count_utf16_units_without_unicode_flag",
      code: "return [/^.$/.test('😀'), /^..$/.test('😀'), '😀x'.match(/[^x]/g).length, 'x😀y'.replace(/[^\\x00-\\x7F]/g, '?'), /^[^]{1,2}$/.test('😀a')];",
    },
    {
      name: "string_surrogate_halves_can_be_joined",
      code: "const s = 'a😀b'; let byCode = '';\nfor (let i = 0; i < s.length; i++) byCode += String.fromCharCode(s.charCodeAt(i));\nreturn [byCode === s, '\\ud83d' + '\\ude00' === '😀', new Set(['\\ud83d', '\\ude00']).size, `${'\\ud83d'}\\ude00`.length, '\\ud83d'.charCodeAt(0)];",
    },
    {
      name: "encodeURIComponent_lone_surrogate_throws",
      code: "try { return encodeURIComponent('\\ud800'); } catch (e) { return e.name; }",
    },
    {
      name: "replace_converts_pattern_before_replacement",
      code: "const log = [];\n'abc'.replace({ toString() { log.push('pattern'); return 'b'; } }, { toString() { log.push('replacement'); return 'x'; } });\nreturn log;",
    },
  ],
};
