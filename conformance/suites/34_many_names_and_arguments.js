// Functions with more names, parameters and arguments than a function has registers.
const T = (name, code) => ({ name, strict: true, code });
const A = (name, code) => ({ name, strict: true, async: true, code });
const R = (n, f) => Array.from({ length: n }, (_, i) => f(i));
const lets = (p, n) => R(n, i => `let ${p}${i} = ${i};`).join(' ');
const names = (p, n) => R(n, i => p + i).join(', ');
const nums = n => R(n, i => i).join(', ');

export default {
  id: "34_many_names_and_arguments",
  title: "Many Names, Parameters and Arguments in One Function",
  spec: "ECMA-262 §10.2.11, §13.3.8, §14.2, §15.1",
  tests: [
    T("three_nested_blocks_of_ninety_names", `${lets('a', 90)} { ${lets('b', 90)} { ${lets('c', 90)} c3 += a5; const f = () => ++c4 + b7 + a89; return [a5 + b6 + c7, a89 + b89 + c89, c3, f(), f(), c4]; } }`),
    T("parameters_vars_lets_and_blocks", `function f(${names('p', 90)}) { ${R(90, i => `var v${i} = ${i};`).join(' ')} ${lets('l', 90)} { ${lets('m', 50)} { ${lets('n', 50)}
      for (let i = 0; i < 2; i++) { let q = i; for (const z of [1]) v1 += z + q; } return [p1, v1, l2, m3, n4, p89 + v89 + l89 + m49 + n49, arguments.length]; } } }
      return f(${nums(90)});`),
    T("forty_nested_blocks_of_forty", `let s = 0; ${R(40, k => `{ ${lets('a' + k + '_', 40)} s += a${k}_39 + a${k >> 1}_3;`).join(' ')} return [s, a0_1 + a39_2]; ${'}'.repeat(40)}`),
    T("thousands_of_names_in_one_scope", `${lets('z', 5000)} const f = () => ++z4998 + z1; return [z0 + z4999, f(), f(), z4998];`),
    T("names_of_a_spilled_block_are_new_each_time", `${lets('a', 90)} { ${lets('b', 60)} const fs = []; for (let i = 0; i < 3; i++) { ${lets('c', 60)} c1 = i; fs.push(() => c1++ + i + a3 + b4); } return [fs.map(f => f()), fs.map(f => f())]; }`),
    T("loop_variables_beyond_the_registers", `${lets('a', 140)} const fs = []; for (let ${R(30, i => `q${i} = ${i}`).join(', ')}; q0 < 3; q0++) fs.push(() => q0 + q29 + a3);
      let t = 0; for (const { ${names('d', 200)} } of [{ d1: 4 }, { d199: 5 }]) t += (d1 ?? 100) + (d199 ?? 1000); return [fs.map(f => f()), t];`),
    T("used_before_the_declaration", `${lets('a', 140)} const out = []; { const early = () => b20; try { early(); } catch (e) { out.push(e.name, e.message); } ${lets('b', 60)} out.push(early()); try { c1 = 1; } catch (e) { out.push(e.name, e.message); } const c1 = 0, c2 = 1, c3 = 2; try { c1 = 2; } catch (e) { out.push(e.name); } }
      return out;`),
    T("switch_try_and_catch", `${lets('a', 90)} const out = []; { ${lets('b', 90)} switch (a1) { case 1: ${lets('c', 90)} out.push(c4 + b1); break; case 2: let zz = 1; } try { ${lets('e', 90)} throw e5; } catch (q) { out.push(q + b2); } finally { ${lets('f', 90)} out.push(f5); } } return out;`),
    T("classes_among_many_names", `${lets('a', 90)} { ${lets('b', 60)} class K { x = a1; #p = b2; static s = 5; get g() { return this.#p + this.x; } } class L extends K { m() { return super.g + b3; } } const { x, ...r } = { x: 1, y: 2 }; return [new L().m(), L.s, x, r, \`\${a1}\${b1}\`]; }`),
    T("generators_with_many_names", `function* g() { ${lets('a', 90)} ${lets('b', 90)} { ${lets('c', 90)} try { b2 = yield a1 + b1 + c1; yield* [c2, b2]; } finally { yield b5; } } } const i = g(); return [i.next(), i.next(9), i.next(), i.return(7), i.next()];`),
    A("async_functions_with_many_names", `${lets('a', 90)} { ${lets('b', 90)} { ${lets('c', 90)} let t = 0; for await (const x of [1, Promise.resolve(2)]) { const [y, z = c3] = [x]; await 0; t += y + z + a1 + b1; } return t; } }`),
    T("three_hundred_arguments", `const f = function () { return [arguments.length, arguments[299]]; }, o = { k: 2, m(...a) { return [a.length, a[299], this.k]; } }, none = null;
      return [f(${nums(300)}), o.m(${nums(300)}), o?.m(${nums(300)}), o.m?.(${nums(300)}), none?.m(${nums(300)}), (o.m)(${nums(300)}), Math.max(${nums(300)}), Math.min(${nums(300)}), String.fromCharCode(${R(300, () => 97).join(', ')}).length, [].concat(${nums(300)}).length, [${nums(300)}].length, new Array(${nums(300)}).length];`),
    T("three_hundred_arguments_of_constructors", `class A { constructor(...a) { this.n = a.length; this.last = a.at(-1); } } class B extends A { #p(...a) { return a.length + this.n; } constructor(...a) { super(${nums(300)}); this.q = this.#p(${nums(301)}); } }
      return [new A(${nums(300)}), new B(1), new Set([${nums(300)}]).size];`),
    T("order_of_evaluation_with_three_hundred_arguments", `const log = [], v = i => { if (i % 100 === 0) log.push(i); return i; }; const o = { get m() { log.push('get'); return (...a) => log.push(a.length); } }; const key = { toString() { log.push('key'); return 'm'; } };
      o.m(${R(300, i => `v(${i})`).join(', ')}); o[key](${R(300, i => `v(${i})`).join(', ')}); new (log.push('new'), Array)(${R(300, i => `v(${i})`).join(', ')}); return log;`),
    T("errors_of_calls_with_three_hundred_arguments", `const o = {}, out = []; let n = 0; for (const f of [() => o.nope(n++, ${nums(300)}), () => new o.x(n++, ${nums(300)}), () => o.a.b(n++, ${nums(300)}), () => n(n++, ${nums(300)})]) { try { f(); } catch (e) { out.push(e.name, e.message); } } return [out, n];`),
    T("three_hundred_parameters", `function f(${names('p', 300)}) { p2 = 5; return [arguments.length, arguments[1], p0, p1, p2, p299, (() => p298)()]; } const g = (${names('p', 300)}, ...r) => { const h = () => ++p2 + p299 + r.length; h(); return [h(), r]; };
      return [f.length, g.length, f(${nums(300)}), f(7), g(${nums(304)}), g(...new Array(299).fill(1), 2)];`),
    T("parameters_with_defaults_and_patterns", `function f(a = () => last, ${R(200, i => `p${i} = ${i ? 'p' + (i - 1) + ' + 1' : 1}`).join(', ')}, { x, y = p199 } = { x: 3 }, last = 9) { var p5; return [a(), p5, p199, x, y]; } function g(${names('a', 260)}, b = 1, c) {} return [f(), f(undefined, 10), f.length, g.length];`),
    T("methods_generators_and_classes_with_many_parameters", `const o = { m(${names('p', 150)}) { return [this === o, p149]; }, set s(v) { } }; function* g(${names('p', 150)}) { yield p1; yield p149; } class A { #z = 4; constructor(${names('p', 150)}) { this.s = p149 + this.#z; } } class B extends A { constructor(${names('p', 150)}) { super(${names('p', 150)}); this.t = p3; } }
      return [o.m(${nums(150)}), [...g(${nums(150)})], new B(${nums(150)}), B.length, o.m.bind(o, 1, 2).length];`),
    A("async_functions_with_many_parameters", `async function f(${names('p', 150)}) { await 0; p3++; await 0; return [p3, p149]; } return f(${nums(150)});`),
    T("long_literals_and_patterns", `const s = 'a', t = (q, ...v) => q.length + v.length; const [${names('d', 300)}] = [1, 2], { ${names('o', 300)}, ...rest } = { o7: 1, z: 2 };
      return [t\`${'${1}'.repeat(300)}\`, \`${'${s}'.repeat(300)}\`.length, (${R(300, () => 's + ').join('')}s).length, d1, d299, o7, rest];`),
    T("nested_calls_among_many_names", `${lets('a', 145)} const f = (x, y = 0, z = 0) => x + y + z, o = { m(x) { return this === o && x; } }; return [${'f(a1, '.repeat(20)}1${')'.repeat(20)}, ${'o.m('.repeat(30)}5${')'.repeat(30)}, ${'a1 + ('.repeat(40)}1${')'.repeat(40)}, JSON.stringify(${'[1, '.repeat(20)}0${']'.repeat(20)}).length, f(${nums(3)}, ${nums(60)})];`),
  ],
};
