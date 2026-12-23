export default {
  id: "03_control_flow",
  title: "Control Flow, Loops, Labels & Exceptions",
  spec: "ECMA-262 §14",
  tests: [
    // if / else & truthiness
    {
      name: "truthy_falsy_matrix",
      code: "const vals = [false, 0, -0, NaN, '', null, undefined, true, 1, -1, '0', 'false', {}, [], function(){}]; return vals.map(v => v ? 1 : 0);",
    },
    {
      name: "if_else_if_dangling_else",
      code: "function classify(a, b) { let r = 'none'; if (a) if (b) r = 'ab'; else r = 'a_not_b'; return r; } return [classify(true, true), classify(true, false), classify(false, true), classify(false, false)];",
    },

    // switch
    {
      name: "switch_basic_and_strict_equality",
      code: "function sw(x) { switch (x) { case 1: return 'num1'; case '1': return 'str1'; default: return 'other'; } } return [sw(1), sw('1'), sw(true), sw(2)];",
    },
    {
      name: "switch_fallthrough",
      code: "const log = []; switch (2) { case 1: log.push(1); case 2: log.push(2); case 3: log.push(3); break; case 4: log.push(4); } return log;",
    },
    {
      name: "switch_default_in_middle_fallthrough",
      code: "const log = []; switch (99) { case 1: log.push(1); break; default: log.push('def'); case 2: log.push(2); break; case 3: log.push(3); } return log;",
    },
    {
      name: "switch_expression_cases",
      code: "const x = 10; let r = 0; switch (true) { case x < 5: r = 1; break; case x === 10: r = 2; break; default: r = 3; } return r;",
    },
    {
      name: "switch_empty_and_no_match",
      code: "let side = 0; switch (++side) {} switch (5) { case 1: side = 99; } return side;",
    },

    // for / while / do..while
    {
      name: "for_loop_continue_runs_update",
      code: "let sum = 0; for (let i = 0; i < 10; i++) { if (i % 2 === 0) continue; sum += i; } return sum;",
    },
    {
      name: "for_loop_omitted_clauses",
      code: "let i = 0, s = 0; for (;;) { if (i >= 5) break; s += i; i++; } return s;",
    },
    {
      name: "for_loop_comma_init_and_update",
      code: "let res = []; for (let i = 0, j = 10; i < 4; i++, j -= 2) res.push(i + j); return res;",
    },
    {
      name: "while_and_do_while",
      code: "let a = 0; while (false) { a++; } let b = 0; do { b++; } while (false); let c = 0, s = 0; do { c++; if (c === 2) continue; s += c; } while (c < 4); return [a, b, s];",
    },

    // for..in
    {
      name: "for_in_own_and_inherited_keys",
      code: "const proto = { p: 1 }; const o = Object.create(proto); o.a = 2; o.b = 3; const keys = []; for (const k in o) keys.push(k); return keys;",
    },
    {
      name: "for_in_null_and_undefined_safe",
      code: "let c = 0; for (const k in null) c++; for (const k in undefined) c++; return c;",
    },
    {
      name: "for_in_array_indices",
      code: "const keys = []; for (const k in ['a', 'b', 'c']) keys.push(k); return keys;",
    },

    // for..of
    {
      name: "for_of_array_and_break",
      code: "const out = []; for (const x of [10, 20, 30, 40]) { if (x === 30) break; out.push(x); } return out;",
    },
    {
      name: "for_of_string",
      code: "const chars = []; for (const ch of 'abc') chars.push(ch); return chars;",
    },
    {
      name: "for_of_set_and_map",
      code: "const sOut = []; for (const v of new Set([1, 2, 2, 3])) sOut.push(v); const mOut = []; for (const [k, v] of new Map([['a', 1], ['b', 2]])) mOut.push(k + ':' + v); return [sOut, mOut];",
    },
    {
      name: "for_of_nested_loops",
      code: "const out = []; for (const a of [1, 2]) { for (const b of ['x', 'y']) out.push(a + b); } return out;",
    },

    // Labeled break & continue
    {
      name: "labeled_break_nested_for",
      code: "const pairs = []; outer: for (let i = 0; i < 4; i++) { for (let j = 0; j < 4; j++) { if (i === 1 && j === 2) break outer; pairs.push(i * 10 + j); } } return pairs;",
    },
    {
      name: "labeled_continue_nested_for",
      code: "const pairs = []; outer: for (let i = 0; i < 3; i++) { for (let j = 0; j < 3; j++) { if (j === 1) continue outer; pairs.push(i * 10 + j); } } return pairs;",
    },
    {
      name: "labeled_block_break",
      code: "let x = 1; blk: { x = 2; break blk; x = 3; } return x;",
    },
    {
      name: "labeled_while_continue",
      code: "let i = 0, sum = 0; loop: while (i < 4) { i++; let j = 0; while (j < 3) { j++; if (j === 2) continue loop; sum += i * 10 + j; } } return sum;",
    },

    // try / catch / finally
    {
      name: "try_catch_finally_normal",
      code: "const log = []; try { log.push('try'); } catch (e) { log.push('catch'); } finally { log.push('finally'); } return log;",
    },
    {
      name: "try_catch_finally_throw",
      code: "const log = []; try { log.push('try'); throw new Error('boom'); log.push('after'); } catch (e) { log.push('catch:' + e.message); } finally { log.push('finally'); } return log;",
    },
    {
      name: "try_catch_binding_shadows_outer",
      code: "let e = 'outer'; let caught = null; try { throw 'inner'; } catch (e) { caught = e; e = 'mutated'; } return [e, caught];",
    },
    {
      name: "try_optional_catch_binding",
      code: "let hit = false; try { throw new Error('x'); } catch { hit = true; } return hit;",
    },
    {
      name: "try_return_runs_finally_keeps_value",
      code: "const log = []; function f() { let x = 1; try { return x; } finally { x = 99; log.push('fin:' + x); } } return [f(), log];",
    },
    {
      name: "finally_return_overrides_try_return",
      code: "function f() { try { return 'try'; } finally { return 'finally'; } } return f();",
    },
    {
      name: "finally_return_overrides_try_throw",
      code: "function f() { try { throw new Error('boom'); } finally { return 'saved'; } } return f();",
    },
    {
      name: "finally_throw_overrides_try_return",
      code: "function f() { try { return 'ok'; } finally { throw new TypeError('fin_err'); } } try { f(); return 'no'; } catch (e) { return [e.name, e.message]; }",
    },
    {
      name: "try_break_runs_finally",
      code: "const log = []; for (let i = 0; i < 3; i++) { try { log.push('t' + i); if (i === 1) break; } finally { log.push('f' + i); } } return log;",
    },
    {
      name: "try_continue_runs_finally",
      code: "const log = []; for (let i = 0; i < 3; i++) { try { log.push('t' + i); if (i === 1) continue; log.push('a' + i); } finally { log.push('f' + i); } } return log;",
    },
    {
      name: "finally_break_overrides_throw",
      code: "let after = false; for (let i = 0; i < 2; i++) { try { throw new Error('suppressed'); } finally { break; } } after = true; return after;",
    },
    {
      name: "nested_try_rethrow_and_finally_order",
      code: "const log = []; try { try { throw new Error('deep'); } catch (e) { log.push('c1:' + e.message); throw e; } finally { log.push('f1'); } } catch (e) { log.push('c2:' + e.message); } finally { log.push('f2'); } return log;",
    },
    {
      name: "try_finally_without_catch_propagates_throw",
      code: "const log = []; try { try { throw new RangeError('r'); } finally { log.push('inner_fin'); } } catch (e) { log.push('outer:' + e.name); } return log;",
    },
    {
      name: "throw_primitive_values",
      code: "const caught = []; for (const v of [0, '', null, false, { k: 1 }]) { try { throw v; } catch (e) { caught.push(e); } } return caught;",
    },
  ],
};
