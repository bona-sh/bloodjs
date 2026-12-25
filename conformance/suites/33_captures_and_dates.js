// Which variables live in cells because an inner function mentions them, what an operand is worth when a later one
// changes its variable, and methods of dates that properties hide.
const T = (name, code) => ({ name, strict: true, code });
const each = `const run = f => { try { return f(); } catch (e) { return 'threw ' + e.name; } };`;

export default {
  id: "33_captures_and_dates",
  title: "Captured Variables, Operands & Methods of Dates",
  spec: "ECMA-262 §8.3, §13.15, §15, §21.4",
  tests: [
    T("an_operand_keeps_its_value_when_a_later_one_assigns_its_variable", `const out = [];
      { let x = 1; out.push(x + ([x] = [5], x)); }
      { let x = 1; out.push(x + x++, x - (x = 7), x * ({ x } = { x: 3 }).x, x); }
      { let x = 2; out.push(x ** x + (x **= 3) + x); }
      { let o = { x: 1 }; out.push(o.x + (o = { x: 5 }).x + o.x); }
      { let a = 1, b = 2; [a, b] = [b, a]; out.push(a - b, a * b + (a = 10) * b); }
      { let i = 5, s = ''; while (i-- > 0) s += i + (i % 2 ? '' : 'e'); out.push(s); }
      return out;`),
    T("an_operand_keeps_its_value_when_a_function_assigns_its_variable", `const out = [];
      { let x = 1; class K { f = (x = 5); } out.push(x + new K().f + x); }
      { let x = 1; class K { static ['a']() { x = 7; return 1; } } out.push(x + K.a() + x); }
      { let x = 1; out.push(x + (() => { for ([x] of [[3]]); return 1; })() + x); }
      { let x = 1; out.push(x + (() => { for (x in { k: 1 }); return 1; })() + x); }
      { let x = 1; out.push(x + (() => { ({ a: { b: x = 9 } } = { a: {} }); return 1; })() + x); }
      { let x = 1; out.push(x + (() => { [...x] = [1, 2]; return 1; })() + x); }
      { let x = 1; out.push(x + (() => { x &&= 0; return 1; })() + x); }
      { let x = null; out.push(x ?? 1, (() => { x ??= 6; return x; })(), x); }
      const f = (x, y = x + (() => x = 5)() + x) => [x, y]; out.push(f(1));
      const g = x => { const call = h => h(); return x + call(() => x = 4) + x; }; out.push(g(1));
      return out;`),
    T("constants_and_a_math_object_of_the_script", `const f = () => { const Math = { PI: 2, sqrt: () => 7, floor: x => x + 100 }; return [Math.PI * 2, Math.sqrt(4), Math.floor(1.5)]; };
      return [f(), Math.sqrt(4), 1 / 0, -1 / 0, 1 / -0, 0 / 0, 2 * 3 + 4 - 1, 'a' + 1 + 2, 1 + 2 + 'a', 2 - '1' * 3];`),
    T("super_in_keys_fields_and_arrow_functions", `class A { k() { return 'k'; } static k() { return 'sk'; } }
      class B extends A {
        k() { return 'bk'; } keys() { return Object.keys({ [super.k()]: 1, [super.k() + 1]: super.k() }); }
        method() { return { [super.k()]() { return 1; } }.k(); } deep(...a) { return (() => () => super.k() + arguments.length + a.length)()(); }
        f = () => super.k(); static s = super.k() + '!'; static { this.z = (() => super.k())(); }
      }
      const b = new B(); return [b.keys(), b.method(), b.deep(1, 2), b.f(), B.s, B.z];`),
    T("every_scope_has_variables_of_its_own", `const fs = [];
      switch (1) { case 1: let a = 1; fs.push(() => a++); case 2: const b = a; fs.push(() => a + b); { let a = 50; fs.push(() => a); } }
      for (let i = 0, j = 9; i < 2; i++, j--) fs.push(() => [i, j]);
      for (const { a, b = () => a } of [{ a: 1 }, { a: 2 }]) fs.push(b);
      for (var i of [1, 2]) { let i2 = i; { let i3 = i2 * 2; fs.push(() => { i3++; return [i, i2, i3]; }); } }
      l: for (let i = 0; ; i++) { for (const j of [1, 2]) { if (i * j > 3) break l; if (i) fs.push(() => i + j); } }
      return [fs.map(f => f()), fs.map(f => f())];`),
    T("names_of_functions_parameters_and_members", `const out = [];
      { function f(a, b = () => a) { var a = 3; return [a, b(), arguments.length]; } out.push(f(1)); }
      { const f = function g(n) { return n ? g(n - 1) : typeof g; }; out.push(f(3)); }
      { const f = () => v; try { f(); } catch (e) { out.push(e.name, (v => f)(1) === f); } let v = 1; out.push(f()); }
      { let n = 0; const o = { get ['g' + n]() { return () => ++n; }, set s(v) { n = v; } }; o.g0(); o.s = n + 5; out.push(n, o.g0()); }
      { class C { #p = 1; static make() { return new C(); } q = (() => this.#p)(); ['r'] = () => [this.q]; } out.push(C.make().r()); }
      { let a = 1; const { [a++]: z = a, ...rest } = { 2: 9, 3: 8 }; out.push(z, rest, a); }
      { let x = 1; try { out.push((() => { try { return x + (() => { throw 1; })(); } catch { x = 2; return x; } finally { x = 3; } })(), x); } finally { x = 4; } }
      return out;`),
    T("functions_nested_deeply", `let total = 0; ${Array.from({ length: 24 }, (_, i) => `(() => { let v${i} = ${i}; total += v${i};`).join(" ")}
      total += v0 + v12 + v23; v7 = 1000; ${Array.from({ length: 24 }, (_, i) => `total += v${23 - i}; })();`).join(" ")} return total;`),
    T("properties_hide_the_methods_of_a_date", `${each}
      const d = change => { const e = new Date(5); change(e); return e; }; const out = [];
      out.push(d(e => { e.getTime = () => 'own'; }).getTime(), d(e => { e.valueOf = () => 7; }) * 2, d(e => { e.toString = () => 'mine'; }) + '!');
      out.push(d(e => { e.toString = null; }) + '!', d(e => { e.toString = e.valueOf = () => ({}); }).getTime(), run(() => d(e => { e.toString = e.valueOf = () => ({}); }) + 1));
      out.push(d(e => Object.defineProperty(e, 'getTime', { get() { return () => 'got'; } })).getTime());
      out.push(d(e => Object.setPrototypeOf(e, { getTime() { return 'inherited'; } })).getTime());
      out.push(run(() => d(e => Object.setPrototypeOf(e, null)).getTime()), run(() => d(e => Object.setPrototypeOf(e, null)) + 1));
      out.push(run(() => d(e => { e.getUTCDate = 3; }).getUTCDate()), run(() => d(() => {}).nothing()), run(() => Object.create(new Date(5)).getTime()), run(() => new Date(5).getTime.call({})));
      return out;`),
    T("methods_of_dates_by_every_kind_of_call", `${each} const log = [], d = new Date(1e12), n = v => ({ valueOf() { log.push(v); return v; } }), get = d.getTime;
      return [d.getTime(), d['getUTC' + 'Day'](), d.getTime?.(), d.setUTCHours(...[1, 2, 3, 4]), d.setUTCHours(n(1), n(2)), log, d.setUTCDate(), d.getUTCDate(), d.setTime(1e12), get.call(d), Reflect.apply(get, d, []),
        +d, d - 1, d + 1 === d.toString() + 1, d * 1, d > 5, \`\${d}\` === d.toString(), d == d.toString(), d[Symbol.toPrimitive]('number'), run(() => d[Symbol.toPrimitive]('x')), d.hasOwnProperty('getTime'), d.valueOf === Date.prototype.valueOf, 'getTime' in d,
        run(() => d.setUTCDate(1n)), run(() => d.setTime(Symbol())), run(() => new Date(NaN).toISOString()), new Date(NaN).toJSON(), +new Date(NaN), d.toISOString(), d.toJSON()];`),
  ],
};
