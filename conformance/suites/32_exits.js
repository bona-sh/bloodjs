// How `return`, `break`, `continue`, `throw` and a closed generator leave statements that have to run something on
// the way, in every nesting, and source that needs time in proportion to its length.
const T = (name, code) => ({ name, strict: true, code });
const A = (name, code) => ({ name, strict: true, async: true, code });
const ITER = `const log = []; const it = (id, n = 3, bad = false) => ({ [Symbol.iterator]() { let i = 0; return { next: () => ({ value: i, done: i++ >= n }), return() { log.push('close ' + id); if (bad) throw 'bad ' + id; return {}; } }; } });
const run = f => { try { return f(); } catch (e) { return 'threw ' + (e.name ?? e); } };`;

export default {
  id: "32_exits",
  title: "Leaving Statements & Nested Source",
  spec: "ECMA-262 §7.4.11, §14.7, §14.8, §14.9, §14.10, §14.15, §27.5",
  tests: [
    T("every_exit_through_two_finally_blocks", `const log = [];
      const f = k => { let n = 0; a: for (;;) { if (n++ > 2) return 'out'; b: for (let i = 0; i < 2; i++) { try { log.push(k + i); try { switch (k) { case 0: return 'r' + n; case 1: break a; case 2: continue a; case 3: break b; case 4: continue b; case 5: throw 'e' + n; } log.push('none'); } finally { log.push('in'); } } finally { log.push('out'); } } log.push('after b'); } return 'after a'; };
      return [0, 1, 2, 3, 4, 5, 6].map(k => { try { return f(k); } catch (e) { return 'threw ' + e; } }).concat(log);`),
    T("a_finally_block_replaces_the_exit", `const f = (a, b) => { for (let i = 0; i < 3; i++) { try { if (a === 0) return 'a'; if (a === 1) throw 'a'; if (a === 2) break; if (a === 3) continue; } finally { if (b === 0) return 'b' + i; if (b === 1) throw 'b' + i; if (b === 2) break; if (b === 3) continue; } } return 'end'; };
      const out = []; for (let a = 0; a < 5; a++) for (let b = 0; b < 5; b++) { try { out.push(f(a, b)); } catch (e) { out.push('threw ' + e); } } return out;`),
    T("a_pending_result_outlives_exits_inside_the_block", `const log = [];
      const f = () => { try { return 1; } finally { x: try { return 2; } finally { log.push('x'); break x; } try { (() => { try { return 3; } finally { throw 4; } })(); } catch (e) { log.push(e); } for (const y of [5, 6]) { try { continue; } finally { log.push(y); } } } };
      const g = () => { try { throw 'first'; } finally { try { throw 'second'; } catch (e) { log.push(e); } } };
      const h = () => { l: try { return 7; } finally { try { try { return log.missing.x; } catch { log.push('caught'); } } finally { log.push('h'); } } };
      let e1; try { g(); } catch (e) { e1 = e; } return [f(), e1, h(), log];`),
    T("a_returned_value_is_read_before_the_blocks_run", `let g = 0; const f = () => { let x = 1; try { try { return x; } finally { x = 2; } } finally { x = 3; g = x; } }; const o = () => { let p = { a: 1 }; try { return p; } finally { p.a = 2; p = null; } }; return [f(), g, o()];`),
    T("exits_through_iterators_and_finally_blocks", `${ITER}
      const f = k => { a: for (const x of it('a')) { try { for (const y of it('b')) { try { for (const z of it('c')) { if (k === 0) return x + y + z; if (k === 1) break a; if (k === 2) continue a; if (k === 3) break; if (k === 4) throw 'e'; if (k === 5) { log.push('none'); break; } } } finally { log.push('f1'); } if (y) break; } } finally { log.push('f2'); } } return 'end'; };
      const out = []; for (let k = 0; k < 6; k++) { out.push(run(() => f(k)), log.splice(0).join()); } return out;`),
    T("an_iterator_that_fails_to_close", `${ITER}
      const f = k => { for (const x of it('a')) { try { for (const y of it('b', 3, true)) { for (const z of it('c')) { if (k === 0) return 1; if (k === 1) break; if (k === 2) throw 'own'; } if (k === 1) break; } } catch (e) { log.push('caught ' + e); if (x) return 'second'; } finally { log.push('fin'); } } return 'end'; };
      const out = []; for (let k = 0; k < 3; k++) { out.push(run(() => f(k)), log.splice(0).join()); } return out;`),
    T("generators_closed_at_every_place", `${ITER}
      function* g() { let a, b, c; try { for (const x of it('a')) { yield 'x' + x; try { [a, [b = yield 'b', c = yield 'c'] = it('p', 0)] = it('q', 1); } finally { yield 'f'; try { yield 'g'; } finally { log.push(a, b, c); } } } } finally { yield* (function* () { try { yield 'h'; } finally { log.push('inner'); } })(); } return 'done'; }
      const out = []; for (let stop = 0; stop < 9; stop++) { const i = g(); let r = []; for (let n = 0; n < stop; n++) r.push(i.next(n).value); r.push('R', i.return('v').value, i.next().value, i.return('w').value); try { r.push(i.throw('t').value); } catch (e) { r.push('threw ' + e); } out.push(r.join(), log.splice(0).join()); } return out;`),
    A("async_exits_wait_for_iterators", `const log = []; const src = (id, n = 3) => ({ [Symbol.asyncIterator]() { let i = 0; return { async next() { return { value: i, done: i++ >= n }; }, async return() { await 0; log.push('close ' + id); return {}; } }; } });
      const f = async k => { a: for await (const x of src('a')) { try { for await (const y of src('b')) { for (const z of [1, 2]) { if (k === 0) return Promise.resolve('r'); if (k === 1) break a; if (k === 2) continue a; if (k === 3) throw 'e'; if (k === 4) break; } } } finally { log.push(await 'fin'); } } return 'end'; };
      const out = []; for (let k = 0; k < 6; k++) { out.push(await f(k).catch(e => 'threw ' + e), log.splice(0).join()); }
      async function* g() { for await (const x of src('g')) { for await (const y of src('h')) { try { yield x + y; } finally { log.push(await 'gf'); } } } }
      const i = g(); await i.next(); await i.next(); out.push((await i.return(Promise.resolve(8))).value, log.splice(0).join(), (await i.next()).done); return out;`),
    T("a_derived_constructor_that_returns_through_finally_blocks", `class A { constructor() { this.a = 1; } }
      class B extends A { constructor(k) { try { if (k === 0) return; super(); if (k === 1) return; for (const x of [1]) { try { if (k === 2) return { own: 1 }; if (k === 3) return undefined; if (k === 4) return 5; } finally { this.f = k; } } } finally { if (k === 5) return { late: 1 }; if (k === 0) super(); } } }
      return [0, 1, 2, 3, 4, 5, 6].map(k => { try { return JSON.stringify(new B(k)); } catch (e) { return e.name; } });`),
    T("deeply_nested_finally_blocks_with_functions", `let V = 0; const nest = (n, open, close) => open.repeat(n) + 'V++;' + close.repeat(n); const out = [];
      try { V = 1; } finally { (() => { try { V *= 2; } finally { (function () { try { V += 3; } finally { ({ m() { try { V *= 5; } finally { new (class { static { try { V += 7; } finally { V *= 11; } } })(); } } }).m(); } })(); } })(); }
      ${"try { V++; } finally { ".repeat(40)}V++;${" }".repeat(40)}
      ${"try { V++; } finally { (() => { ".repeat(16)}V++;${" })(); }".repeat(16)}
      ${"try { ".repeat(60)}V++;${" } finally { V++; }".repeat(60)} return V;`),
    T("heads_of_loops_with_functions_in_them", `let V = 0, a; const o = {};
      for (let [x = (() => { for (let [y = (() => { for (let { z = 3 } = {}; z; z--) V++; return 4; })()] = []; y; y--) V++; return 5; })()] = []; x; x--) V++;
      for ([a = (() => { for ([a = 2] = []; a; a--) V += 10; return 3; })()] = []; a; a--) V += 10;
      for (o[(() => { for (o['k' + V] of [1]) V += 100; return 'p'; })()] of [7, 8]) V += 100;
      for (o[(() => 'q')()] in { r: 1 }) V += 1000; for (var i = V ? 'r' in o : 1, n = 0; n < 2; n++) V += i ? 1 : 2; V += ({ f() { for (this.t of [1, 5]); for ((o).t in { u: 1 }); return this.t; } }).f();
      return [V, o, a];`),
    T("a_pattern_in_front_of_a_comma", `let a, b, n = 0; { [a, b] = [1, 2], n++; } { [a = (() => { [b] = [n++], n++; return 5; })()] = [], n++; } const r = ([a] = [7], b); return [a, b, n, r];`),
    T("many_names_loops_and_private_members", `const dup = Array.from({ length: 3000 }, (_, i) => i);
      const f = () => { ${Array.from({ length: 1500 }, (_, i) => `let v${i} = ${i};`).join(" ")} { let v7 = 'inner'; v8 = v7; } return () => ${Array.from({ length: 1500 }, (_, i) => `v${i}`).join(" + ")}; };
      class P { ${Array.from({ length: 300 }, (_, i) => `#p${i} = ${i}; get #q${i}() { return this.#p${i}; } set #q${i}(v) { this.#p${i} = v; }`).join(" ")} sum() { let s = 0; ${Array.from({ length: 300 }, (_, i) => `this.#q${i} += 1; s += this.#p${i};`).join(" ")} return s; } }
      let k = 0; ${"for (const x of [1, 2]) k += x; ".repeat(90)} const g = ({ a, b }, c = a, [d] = [c]) => a + b + c + d; let e; try { ((x = y, y = 1) => x)(); } catch (err) { e = err.name; }
      return [f()().length, new P().sum(), k, g({ a: 1, b: 2 }), e, dup.length];`),
  ],
};
