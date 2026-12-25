// Functions, scopes, destructuring and abrupt completions, combined the way real scripts combine them.
// Every test runs in strict mode in Node too (`strict: true`), because BloodJS code is always strict.
const T = (name, code) => ({ name, strict: true, code });
const A = (name, code) => ({ name, strict: true, async: true, code });

export default {
  id: "14_functions_control_deep",
  title: "Functions, Control Flow & Evaluation Order (deep)",
  spec: "ECMA-262 §8, §9, §10.2, §10.4.1, §13.3, §13.15, §14, §15",
  tests: [
    // -----------------------------------------------------------------------
    // Abrupt completions through finally, loops and switch
    // -----------------------------------------------------------------------
    T("finally_break_inside_switch_only_leaves_the_switch", `
      const log = [];
      function f(x) {
        try {
          switch (x) {
            case 1: try { return "a"; } finally { log.push("i"); break; }
            case 2: return "b";
          }
          return "c";
        } finally { log.push("f" + x); }
      }
      return [f(1), f(2), f(3), log];`),
    T("nested_finally_order_for_continue_return_and_late_break", `
      const log = [];
      function f() {
        for (let i = 0; ; i++) {
          try {
            try { if (i < 2) continue; return i; } finally { log.push("in" + i); }
          } finally { log.push("out" + i); if (i === 2) break; }
        }
        return "end";
      }
      return [f(), log];`),
    T("while_true_with_catch_continue_and_return_through_finally", `
      const log = [];
      function f() {
        let i = 0;
        while (true) {
          try {
            i++;
            if (i === 2) continue;
            if (i === 4) return i;
            throw i;
          } catch (e) { log.push("c" + e); if (e === 3) continue; }
          finally { log.push("f" + i); }
          log.push("t" + i);
        }
      }
      return [f(), log];`),
    T("do_while_finally_continue_discards_return_and_tests_condition", `
      let tests = 0;
      function f() { do { try { return 1; } finally { continue; } } while (++tests < 3); return "after"; }
      return [f(), tests];`),
    T("switch_continue_inside_try_finally_in_for_of", `
      let s = "";
      for (const x of [1, 2, 3]) {
        try { switch (x) { case 2: continue; default: s += x; } } finally { s += "f" + x; }
        s += ".";
      }
      return s;`),
    T("return_operand_is_evaluated_before_finally_and_kept", `
      const log = [];
      let n = 1;
      const bump = () => { log.push("arg"); return n; };
      function f() { try { return bump() + n; } finally { n = 100; log.push("fin"); } }
      return [f(), n, log];`),
    T("return_object_is_shared_with_finally_but_binding_is_not", `
      function f() { let o = { v: 1 }; try { return o; } finally { o.v = 2; o = { v: 3 }; } }
      return f();`),
    T("throw_in_catch_still_runs_finally_and_replaces_error", `
      const log = [];
      const f = () => {
        try { try { throw new RangeError("a"); } catch (e) { log.push(e.name); throw new TypeError("b"); } finally { log.push("fin"); } }
        catch (e) { return e.name + ":" + e.message; }
      };
      return [f(), log];`),
    T("finally_throw_replaces_pending_throw_then_outer_finally_return_wins", `
      const log = [];
      function f() {
        try { try { throw "one"; } finally { log.push("x"); throw "two"; } }
        catch (e) { log.push(e); throw e + "!"; }
        finally { return log.concat("ret"); }
      }
      return f();`),
    T("try_inside_finally_handles_its_own_error_and_keeps_return", `
      const log = [];
      function f() {
        try { return "kept"; }
        finally { try { throw 1; } catch (e) { log.push("c" + e); } finally { log.push("ff"); } }
      }
      return [f(), log];`),
    T("six_level_finally_unwinds_innermost_first_on_every_exit", `
      const run = mode => {
        const log = [];
        const f = () => {
          for (let i = 0; i < 2; i++) {
            try { try { try { try { try { try {
              if (mode === "return") return "r";
              if (mode === "break") break;
              if (mode === "continue") continue;
              if (mode === "throw") throw "t";
              log.push("b");
            } finally { log.push(1); } } finally { log.push(2); } } finally { log.push(3); } }
            finally { log.push(4); } } finally { log.push(5); } } finally { log.push(6); }
          }
          return "end";
        };
        let r; try { r = f(); } catch (e) { r = "caught " + e; }
        return r + "/" + log.join("");
      };
      return ["return", "break", "continue", "throw", "none"].map(run);`),
    T("break_from_inner_loop_only_runs_the_finallys_it_leaves", `
      const log = [];
      for (const a of [1, 2]) {
        try {
          for (const b of ["x", "y", "z"]) {
            try { if (b === "y") break; log.push(a + b); } finally { log.push("i" + b); }
          }
          log.push("after" + a);
        } finally { log.push("o" + a); }
      }
      return log.join(" ");`),
    T("handler_is_dropped_after_leaving_try_by_break_and_continue", `
      const log = [];
      const f = () => {
        for (let i = 0; i < 3; i++) { try { if (i === 0) continue; if (i === 1) break; } catch (e) { log.push("WRONG" + i); } }
        throw "outside";
      };
      try { f(); } catch (e) { log.push(e); }
      return log;`),
    T("catch_scope_closures_survive_and_are_per_iteration", `
      const get = [], inc = [];
      for (const i of [1, 2, 3]) { try { throw { n: i }; } catch (e) { get.push(() => e.n); inc.push(() => { e = { n: e.n * 10 }; }); } }
      inc[1]();
      return get.map(f => f());`),
    T("finally_body_block_bindings_are_fresh_per_exit_path", `
      const fs = [];
      const f = i => { try { if (i === 0) return "r"; if (i === 1) throw "t"; } finally { const q = i * 2; let n = 0; fs.push(() => q + n++); } return "n"; };
      const out = [0, 1, 2].map(i => { try { return f(i); } catch (e) { return "c" + e; } });
      return [out, fs.map(g => g() + g())];`),
    T("catch_destructuring_with_defaults_holes_and_rest", `
      const log = [];
      const grab = v => { try { throw v; } catch ([a, , b = (log.push("d"), 9), ...c]) { return [a, b, c]; } };
      const named = v => { try { throw v; } catch ({ name, code = "none", message: m }) { return [name, code, m]; } };
      return [grab([1, 2]), grab([1, 2, 3, 4, 5]), named(new RangeError("rr")), named({ code: 0 }), log];`),
    T("catch_parameter_shadowing_with_inner_var_and_inner_catch", `
      var e = "outer";
      const seen = [];
      try { throw "A"; }
      catch (e) {
        seen.push(e);
        try { throw "B"; } catch (e) { seen.push(e); e = "changed"; }
        seen.push(e);
        for (const e of ["loop"]) seen.push(e);
        seen.push(e);
      }
      return [seen, e];`),
    T("retry_loop_with_backoff_log_and_final_rethrow", `
      const retry = (fn, max) => {
        const log = [];
        for (let attempt = 1; ; attempt++) {
          try { return { v: fn(attempt), log }; }
          catch (err) { if (attempt >= max || err.fatal) return { err: err.message, log }; log.push(attempt + ":" + err.message); continue; }
          finally { log.push("f" + attempt); }
        }
      };
      return [
        retry(n => { if (n < 3) throw new Error("e" + n); return n; }, 5),
        retry(n => { throw new Error("no" + n); }, 2),
        retry(() => { throw Object.assign(new Error("fatal"), { fatal: true }); }, 9),
      ];`),
    T("resource_stack_releases_in_reverse_order_and_reports_first_error", `
      const using = (names, body) => {
        const log = [];
        const go = i => {
          if (i === names.length) return body(log);
          log.push("+" + names[i]);
          try { return go(i + 1); } finally { log.push("-" + names[i]); }
        };
        let r; try { r = go(0); } catch (e) { r = e.message; }
        return [r, log.join("")];
      };
      return [using(["a", "b", "c"], l => { l.push("*"); return 7; }), using(["a", "b"], () => { throw new Error("bad"); })];`),
    T("throwing_non_errors_through_nested_functions_keeps_identity", `
      const marker = { id: 1 };
      const deep = n => { if (n === 0) throw marker; try { deep(n - 1); } finally { n = -1; } };
      const vals = [undefined, null, 0, "", NaN, marker];
      const back = vals.map(v => { try { (() => { throw v; })(); } catch (e) { return Object.is(e, v); } });
      try { deep(20); } catch (e) { return [e === marker, back]; }`),

    // -----------------------------------------------------------------------
    // Switch and loops
    // -----------------------------------------------------------------------
    T("switch_case_expressions_are_lazy_and_in_order", `
      const log = [];
      const c = v => { log.push(v); return v; };
      const f = x => { switch (c(x)) { case c(1): case c(2): return "low"; default: return "def"; case c(3): return "three"; } };
      return [f(2), f(3), f(9), log.join("")];`),
    T("switch_default_first_and_middle_fallthrough_matrix", `
      const f = x => { let s = ""; switch (x) { default: s += "d"; case 1: s += 1; break; case 2: s += 2; case 3: s += 3; } return s; };
      const g = x => { let s = ""; switch (x) { case 1: s += 1; default: s += "d"; case 2: s += 2; } return s; };
      return [1, 2, 3, 4].map(f).concat([1, 2, 3].map(g));`),
    T("switch_uses_strict_equality_for_nan_zero_null_and_objects", `
      const o = {};
      const f = x => { switch (x) { case NaN: return "nan"; case 0: return "zero"; case null: return "null"; case undefined: return "undef"; case o: return "same"; case "0": return "str"; } return "none"; };
      return [NaN, -0, null, undefined, o, {}, "0", false].map(f);`),
    T("switch_discriminant_is_read_once_before_case_side_effects", `
      let x = 1;
      let hit = "none";
      switch (x) { case (x = 2, 2): hit = "two"; break; case (x = 3, 1): hit = "one"; break; case x: hit = "late"; }
      return [hit, x];`),
    T("switch_state_machine_tokenizer", `
      const lex = src => {
        const out = []; let buf = "", state = "start";
        for (let i = 0; i <= src.length; i++) {
          const ch = i < src.length ? src[i] : "";
          switch (state) {
            case "start":
              if (ch === "") break;
              if (ch >= "0" && ch <= "9") { state = "num"; buf = ch; continue; }
              if (ch === '"') { state = "str"; buf = ""; continue; }
              if (ch !== " ") out.push(["op", ch]);
              break;
            case "num":
              if ((ch >= "0" && ch <= "9") || ch === ".") { buf += ch; break; }
              out.push(["num", +buf]); state = "start"; i--; break;
            case "str":
              if (ch === "") throw new SyntaxError("open string at " + i);
              if (ch === '"') { out.push(["str", buf]); state = "start"; break; }
              buf += ch;
          }
        }
        return out;
      };
      let err; try { lex('1 "x'); } catch (e) { err = e.name + ":" + e.message; }
      return [lex('12+3.5*"a b"-7'), err];`),
    T("switch_lexical_scope_is_shared_by_cases_and_captured", `
      const fs = [];
      for (let i = 0; i < 3; i++) {
        switch (i) { case 1: let q = i; fs.push(() => q++); break; default: const w = i * 10; fs.push(() => w); }
      }
      return [fs.map(f => f()), fs.map(f => f())];`),
    T("for_header_closures_see_the_right_iteration_copy", `
      const a = [], b = [], c = [];
      for (let i = 0; a.push(() => i), i < 3; i++);
      for (let i = 0; i < 3; b.push(() => i), i++);
      for (let i = 0, g = () => i; i < 3; i++) c.push(g);
      return [a, b, c].map(fs => fs.map(f => f()));`),
    T("for_let_closure_writes_drive_the_loop", `
      const seen = [];
      for (let i = 0; i < 6; i++) { const skip = () => { i += 2; }; seen.push(i); if (i % 2 === 0) skip(); }
      return seen;`),
    T("for_let_two_captured_bindings_with_continue", `
      const fs = [];
      for (let i = 0, j = 9; i < j; i += 2, j--) { fs.push(() => [i, j]); if (i === 2) continue; j--; }
      return fs.map(f => f());`),
    T("for_destructured_head_has_per_iteration_copies", `
      const fs = [];
      for (let [a, b] = [0, 3]; a < b; a++) fs.push(() => a * 10 + b);
      for (const { k, v: { w = "dw" } = {} } of [{ k: 1 }, { k: 2, v: { w: 3 } }]) fs.push(() => k + ":" + w);
      return fs.map(f => f());`),
    T("block_let_without_initializer_resets_each_iteration", `
      const r = [];
      for (let i = 0; i < 4; i++) { let y; var z; r.push([y, z]); if (i % 2) y = i; z = i; }
      return r;`),
    T("for_of_over_growing_and_shrinking_collections", `
      const a = [1, 2]; let n = 0; for (const x of a) if (n++ < 5) a.push(x * 2);
      const b = [1, 2, 3, 4], sb = []; for (const x of b) { sb.push(x); b.pop(); }
      const m = new Map([[1, 1]]); for (const [k] of m) if (k < 5) m.set(k + 1, k);
      const s = new Set([1, 2, 3]), ss = []; for (const x of s) { ss.push(x); s.delete(x); if (x === 1) s.add(9); }
      return [a, sb, [...m.keys()], ss, s.size];`),
    T("for_of_and_for_in_assign_into_member_and_pattern_targets", `
      const o = { hist: [] }; let a, b, rest;
      for (o.cur of [1, 2]) o.hist.push(o.cur);
      for (o.hist[o.hist.length] in { x: 1, y: 2 });
      for ([a, b = a * 10, ...rest] of [[1], [2, 3, 4, 5]]) o.hist.push(a + b);
      for ({ a, b: o.last = "none" } of [{ a: 7, b: 8 }, { a: 9 }]);
      return [o, a, b, rest];`),
    T("for_loop_conditions_with_side_effects_and_countdown", `
      let n = 0; for (let i = 5; i-- > 0; ) { if (i % 2) continue; n = n * 10 + i; }
      let i = 0; do i++; while (i < 5);
      let j = 0, body = 0; while (j++ < 3) body += j;
      return [n, i, j, body];`),
    T("for_const_limit_shadowed_or_changed_inside_body", `
      const N = 3; let s = 0, seen = [];
      for (let i = 0; i < N; i++) { const N = 1; s += N; }
      for (let i = 0; i <= N; i++) { if (i === 1) i = N; seen.push(i); }
      const f = () => { let r = []; for (let i = 0; i < M; i++) r.push(i); return r; };
      const M = 2;
      return [s, seen, f()];`),

    // -----------------------------------------------------------------------
    // Evaluation order
    // -----------------------------------------------------------------------
    T("compound_assignment_reads_left_before_right", `
      let x = 1; const y = x + (x = 5) + x;
      let z = 1; z += (z = 5);
      let w = 2; w = w - (w = 10) * w;
      let a = 5; a -= a++ + ++a;
      return [x, y, z, w, a];`),
    T("member_compound_keeps_original_object_and_key", `
      let o = { n: 1 }; const p = o; o.n += (o.n = 10, o = { n: 100 }, 1);
      let q = { n: 1 }; const r = q; q.x = q = { n: 2 };
      let a = [1, 2, 3], i = 0; const b = a; a[i + 1] *= (a = [9, 9, 9], i = 2, 10);
      return [p, o, r, q, "x" in q, a, b, i];`),
    T("index_side_effects_in_assignment_targets", `
      let a = [1, 2, 3], i = 0; a[i] = i = 2; a[i++] += i * 10;
      let c = [1, 2, 3], j = 0; c[j++] += c[j] * 10 + j; c[j++] = j++; c[j] = c.length;
      return [a, i, c, j];`),
    // Not how often it converts: V8 does so for the read and again for the write, the standard and BloodJS only once
    T("object_keys_of_compound_operations", `
      const k = { toString() { return "z"; } };
      const o = {}; o[k] = 1; o[k] += 1; o[k]++; o[k] ??= 9; o[k] &&= 5;
      return [o];`),
    T("receiver_key_value_order_for_every_assignment_form", `
      const r = []; const p = (n, v) => { r.push(n); return v; };
      p("a", {})[p("b", "k")] = p("c", 1);
      p("d", { k: 1 })[p("e", "k")] += p("f", 1);
      p("g", { k: 1 })[p("h", "k")]++;
      p("i", { k: 1 })[p("j", "k")] ||= p("NO", 1);
      p("l", { k: 0 })[p("m", "k")] ||= p("n", 1);
      delete p("o", {})[p("p", "z")];
      return r.join("");`),
    T("getter_setter_traffic_of_chained_updates", `
      const r = [];
      const o = { get p() { r.push("gp"); return { set q(v) { r.push("sq" + v); }, get q() { r.push("gq"); return 1; } }; } };
      o.p.q = 5; o.p.q += 5; o.p.q ??= 1; o.p.q &&= 7; o.p.q ||= 8; o.p.q++;
      return r.join(" ");`),
    T("literal_and_template_operands_run_left_to_right", `
      const r = []; const p = x => { r.push(x); return x; };
      const o = { [p("a")]: p(1), ...p({ c: 3 }), [p("b")]: p(2), d: p(4) };
      const a = [p(5), ...p([6, 7]), p(8)];
      const t = \`\${p(9)}-\${p(10)}\`;
      const v = p(1) + p(2) * p(3) ** p(2) - (p(4), p(5));
      return [o, a, t, v, JSON.stringify(r)];`),
    T("logical_and_conditional_short_circuit_trace", `
      const r = []; const p = x => { r.push(x); return x; };
      const v = [p(0) || (p(1) && p(0)) || p(3), p(null) ?? p(2), p(1) ? p(2) : p(9), (p(""), p(0)) && p(9), p(0) ?? p(9)];
      return [v, r];`),
    T("primitive_conversion_order_of_binary_operands", `
      const r = [];
      const mk = n => ({ toString() { r.push("s" + n); return "" + n; }, valueOf() { r.push("v" + n); return n; } });
      const out = [mk(1) + mk(2), mk(1) < mk(2), mk(1) > mk(2), \`\${mk(3)}\`, mk(4) * mk(5), mk(6) == 6];
      return [out, r.join(" ")];`),
    T("call_target_is_resolved_before_arguments_change_it", `
      let f = () => 1; const r = f(f = () => 2);
      let o = { v: 1, m(a) { return this.v + a; } }; const s = o.m((o = { v: 50, m: () => -1 }, 2));
      const fs = [() => "zero", () => "one"]; let i = 0; const t = fs[i](i = 1);
      return [r, f(), s, o.v, t, i];`),
    T("argument_list_order_with_spreads_and_mutation", `
      let i = 1; const f = (...a) => a;
      const a = f(i, i++, ...[i, ++i], i, (i = 9, i), ...[], i);
      return [a, f(..."ab", ...new Set([1, 1, 2]), ...new Map([[3, 4]]))];`),
    T("failed_calls_and_stores_evaluate_operands_first", `
      const r = []; let u; const c = 1; const fr = Object.freeze({ a: 1 });
      const t = f => { try { f(); r.push("no throw"); } catch (e) { r.push(e.name); } };
      t(() => u(r.push("arg")));
      t(() => { u[r.push("k")] += r.push("NO"); });
      t(() => { c = r.push("v"); });
      t(() => { c += r.push("v2"); });
      t(() => { fr.a = r.push("x"); });
      t(() => { fr.b = 1; });
      t(() => { missing = r.push("m"); });
      return [r, c, fr];`),
    T("increment_forms_mixed_in_one_expression", `
      let x = 5; const a = x++ + ++x - x-- * --x; let y = "3"; const b = y++ + y; const o = { n: "7" }; const c = -o.n-- - o.n;
      let n = null, u; const d = [n++, n, u++, u];
      return [a, x, b, y, c, o, d];`),
    T("nullish_optional_and_logical_assignment_chains", `
      let calls = 0; const g = () => { calls++; return cfg; };
      const cfg = {};
      (g().a ??= {}).b ||= []; g().a.b.push(1); g().a.n ??= 0; g().a.n += 2; g().a.n &&= g().a.n * 5; g().a.b ||= "no";
      const z = null;
      return [cfg, calls, z?.[calls++], z?.a.b.c(calls++), calls, (cfg?.a).b.length, cfg.nope?.(calls++)];`),

    // -----------------------------------------------------------------------
    // Destructuring
    // -----------------------------------------------------------------------
    T("destructuring_defaults_and_computed_keys_are_interleaved", `
      const r = []; const p = (n, v) => { r.push(n); return v; };
      const src = { get k1() { r.push("g1"); return undefined; }, get k2() { r.push("g2"); return 2; } };
      const { [p("c1", "k1")]: a = p("d1", 1), [p("c2", "k2")]: b = p("NO", 0), ["k" + (a + b)]: c = p("d3", a + b) } = src;
      return [a, b, c, r];`),
    T("destructuring_rest_excludes_computed_and_reads_getters_in_order", `
      const r = []; const key = "b";
      const src = { get a() { r.push("a"); return 1; }, get b() { r.push("b"); }, get c() { r.push("c"); return 3; }, 5: "five", d: 4 };
      const { c, [key]: b = r.push("bd"), 5: five, ...z } = src;
      return [c, b, five, z, r];`),
    T("destructuring_assignment_value_is_the_right_hand_side", `
      let x, y, z, o = {}; const rhs = [5, 6];
      const r = ([x, ...o.rest] = rhs); y = z = [o.a, o.b = "db"] = [1];
      const q = ({ x: o.x, ...o.others } = { x: 1, y: 2, z: 3 });
      return [r === rhs, x, o, y === z, y, q];`),
    T("destructuring_assignment_targets_use_updated_index", `
      let i = 0; const a = []; [a[i++], a[i++], ...a[i++]] = [1, 2, 3, 4];
      let x = 0; const o = [10, 20, 30]; [x, o[x]] = [2, "z"];
      let b = [1, 2, 3]; [b[2], b[0], ...b] = [b[0], b[2], 9, 8];
      return [a, i, x, o, b];`),
    T("destructuring_rotations_and_nested_swaps", `
      let a = 1, b = 2, c = 3; [a, b, c] = [c, a, b]; [a, [b, c]] = [b, [c, a]];
      const m = [[1, 2], [3, 4]]; [m[0][1], m[1][0]] = [m[1][0], m[0][1]]; [m[0], m[1]] = [m[1], m[0]];
      const fib = n => { let [p, q] = [0, 1]; while (n-- > 0) [p, q] = [q, p + q]; return p; };
      return [a, b, c, m, fib(30)];`),
    T("destructuring_defaults_only_for_undefined_at_every_depth", `
      const f = ({ a = 1, b: { c = 2, d: [e = 3, f = e * 2] = [] } = {}, ...r } = {}, [g = "g", { h = g + "h" } = {}] = []) => [a, c, e, f, r, g, h];
      return [f(), f({ a: null, b: { c: 0, d: [undefined, 1] }, z: 1 }, ["", { h: undefined }]), f({ a: undefined, b: undefined }, [undefined, undefined])];`),
    T("destructuring_primitives_and_iterables", `
      const { length, 0: first, [1]: second } = "hey"; const [x, , z, w = "none"] = "hey"; const { toFixed } = 5;
      const [[k, v], ...more] = new Map([["a", 1], ["b", 2], ["c", 3]]); const [s1, s2 = 7] = new Set([4]);
      return [length, first, second, x, z, w, typeof toFixed, k, v, more, s1, s2];`),
    T("destructuring_failures_name_type_error_and_leave_earlier_targets", `
      let a = "a0", b = "b0"; const names = [];
      const t = f => { try { f(); names.push("ok"); } catch (e) { names.push(e.name); } };
      t(() => { const { q } = null; }); t(() => { const [q] = {}; }); t(() => { const [q] = null; }); t(() => { (({ q }) => q)(); });
      t(() => { [a, [b]] = [1, 2]; }); t(() => { const [] = 5; }); t(() => { const { q: { r } } = {}; }); t(() => { const {} = 5; const [] = []; });
      return [names, a, b];`),
    T("destructuring_defaults_call_functions_and_see_earlier_names", `
      let n = 0; const id = () => ++n;
      const { a = id(), b = id() + a, c: d = [a, b], e = () => a + b } = { b: undefined };
      a; const { a: a2 = a, z = d.length } = {};
      return [a, b, d, e(), a2, z, n];`),

    // -----------------------------------------------------------------------
    // Parameters, arguments, this
    // -----------------------------------------------------------------------
    T("arguments_is_unmapped_and_counts_passed_values", `
      function f(a, b = "db", ...c) { arguments[0] = "changed"; const len = arguments.length; a = a + "!"; return [a, arguments[0], b, c, len]; }
      function g(a) { a = 9; return [arguments[0], arguments.length]; }
      return [f(1), f(1, undefined), f(1, 2, 3, 4), g(), g(1)];`),
    T("arguments_in_defaults_nested_arrows_and_inner_functions", `
      function f(a = arguments.length, get = () => arguments[1]) {
        const deep = () => () => arguments.length + ":" + typeof get();
        const inner = function () { return arguments.length; };
        return [a, deep()(), inner(1, 2, 3)];
      }
      return [f(), f(undefined, undefined, 7), f("x", () => 5)];`),
    T("arguments_forwarding_slice_spread_and_apply", `
      const log = []; function target() { log.push([this === undefined ? "u" : this.t, ...arguments]); return arguments.length; }
      function viaApply() { return target.apply(this, arguments); }
      function viaSpread() { return target(...arguments, "s"); }
      function viaSlice() { return target.apply({ t: "sl" }, Array.prototype.slice.call(arguments, 1)); }
      return [viaApply.call({ t: "c" }, 1, 2), viaSpread(1), viaSlice(1, 2, 3), viaSlice(), log];`),
    T("recursion_gets_its_own_arguments_and_locals", `
      function f(n) { const before = arguments.length; const sub = n > 0 ? f(n - 1, ...Array(n).fill(0)) : []; return [before + ":" + arguments[0] + ":" + n, ...sub]; }
      return f(3, "extra");`),
    T("default_parameters_side_effects_in_order_and_early_writes", `
      const log = []; const d = (n, v) => { log.push(n); return v; };
      function f(a = d("a", 1), { b = d("b", 2) } = d("obj", {}), c = (a = a * 10, d("c", a + b)), ...r) { return [a, b, c, r]; }
      return [f(), f(5, { b: 6 }), f(undefined, undefined, 3, 4), log.join(" ")];`),
    T("default_parameter_closure_shares_parameter_not_block_shadow", `
      function f(a, get = () => a, set = v => { a = v; }) { const r = [get()]; { let a = "block"; r.push(get(), a); } set("s"); r.push(a, get()); a = "body"; r.push(get()); return r; }
      return f("p");`),
    T("default_parameter_uses_outer_name_shadowed_by_body_function_or_class", `
      const x = "out", K = "outK";
      function f(a = typeof x) { function x() {} return [a, typeof x]; }
      const g = (a = K, b = () => K) => { class K {} return [a, b(), typeof K]; };
      return [f(), f("given"), g()];`),
    T("this_in_defaults_methods_and_detached_calls", `
      const o = { d: 4, f(a = this.d, g = () => this.d + a) { return [a, g()]; }, k() { return this === undefined; } };
      const { k } = o; const p = Object.create(o, {}); p.d = 5;
      return [o.f(), o.f(1), p.f(), o.f.call({ d: 9 }), k(), (0, o.k)(), (o.k)(), [o.k][0]()];`),
    T("call_and_apply_keep_primitive_this_in_strict_mode", `
      function t() { return typeof this; } function id() { return this; }
      return [t.call(5), t.call("s"), t.call(true), t.call(null), t.apply(undefined), id.call(0), [1].map(id, "k"), [1].map(() => typeof this)];`),
    T("bind_partial_application_rebinding_and_methods", `
      function f(...a) { return this.v + ":" + a.join(""); }
      const b = f.bind({ v: 1 }, "a").bind({ v: 2 }, "b"); const o = { v: 3, b };
      const adders = [1, 2, 3].map(n => ((a, c) => a + c).bind(null, n));
      return [b("c"), b.call({ v: 9 }, "d"), o.b("e"), b.apply(null, ["f", "g"]), adders.map(g => g(10))];`),
    T("constructor_functions_return_override_and_parse_forms", `
      function P(a) { this.a = a; if (a === "obj") return { b: 2 }; if (a === "prim") return 5; }
      P.prototype.get = function () { return this.a; };
      const ns = { P };
      return [new P(1), new P("obj"), new P("prim").get(), new P, new ns.P(3).get(), (new ns.P).a, new P(...[7, 8]).a, new P(4) instanceof P, new P("obj") instanceof P];`),

    // -----------------------------------------------------------------------
    // Hoisting, scopes and the temporal dead zone
    // -----------------------------------------------------------------------
    T("hoisting_of_functions_and_vars_with_the_same_name", `
      const r = [typeof f, f(), typeof g, typeof v];
      var f = 1; function f() { return "last"; } var g = () => 1; var v; var v = 2; var v;
      r.push(typeof f, v);
      function h(p) { var p; const a = p; var p = 5; return [a, p]; }
      return [r, h("arg"), h()];`),
    T("block_functions_are_scoped_to_their_block", `
      const r = [typeof inner];
      { r.push(inner()); function inner() { return "one"; } }
      { function inner() { return "two"; } r.push(inner()); { function inner() { return "three"; } r.push(inner()); } r.push(inner()); }
      switch (3) { case 0: function inner() { return "sw"; } default: r.push(inner()); }
      r.push(typeof inner);
      return r;`),
    T("var_leaks_from_blocks_loops_catch_and_switch", `
      function f(x) {
        if (x) { var a = 1; } for (var i = 0; i < 2; i++) var last = i; for (var k in { q: 1, r: 2 }); for (var [m, n = "dn"] of [[1, 2], [3]]);
        try { throw 1; } catch (e) { var c = e; } switch (x) { case 9: var never = 1; }
        return [a, i, last, k, m, n, c, never];
      }
      return [f(true), f(false)];`),
    T("tdz_reads_in_every_direct_position", `
      const t = f => { try { f(); return "none"; } catch (e) { return e.name; } };
      return [
        t(() => { typeof q; let q; }), t(() => { q = 1; let q; }), t(() => { q++; let q = 1; }), t(() => { let q = q; }), t(() => { let q = () => q, z = z1, z1; }),
        t(() => { const { a = b, b } = {}; }), t(() => { const [a, b = c, c] = [1]; }), t(() => { new K; class K {} }), t(() => { class D extends D {} }),
        t(() => { { q; } let q; }), t(() => { let q = 1; { q; const q = 2; } }), t(() => { let q; q; }),
      ];`),
    T("tdz_ends_when_the_declaration_runs_even_for_older_closures", `
      const r = []; const read = () => late; const kind = () => typeof late;
      for (const f of [read, kind]) try { f(); } catch (e) { r.push(e.name); }
      let late; r.push(read(), kind()); late = [1]; r.push(read(), kind());
      return r;`),
    T("tdz_restarts_on_every_loop_iteration", `
      const r = []; let peek;
      for (let i = 0; i < 3; i++) { if (peek) r.push(peek()); peek = () => { try { return v; } catch (e) { return e.name; } }; r.push(peek()); let v = i; }
      r.push(peek());
      return r;`),
    T("closures_over_sibling_scopes_do_not_alias", `
      const fs = [];
      { let x = 1; fs.push(() => x++); } { let x = 10; fs.push(() => x++); } { const y = 5; let x = y; fs.push(() => x += y); }
      return [fs.map(f => f()), fs.map(f => f())];`),
    T("captured_variable_updated_by_callee_in_same_expression", `
      let n = 1; const inc = () => (n += 1); const reset = () => { n = 100; return 1; };
      const a = n + inc() + n; const b = [n, reset(), n]; n = 1; n = n + reset() + n; const c = n; n = 5; n += reset();
      return [a, b, c, n];`),
    T("named_function_expression_binding_rules", `
      const f = function me(n) { const self = me; return n ? self(n - 1) + 1 : 0; };
      const g = function me() { try { me = 1; } catch (e) { return [e.name, typeof me]; } };
      const h = function me() { var me = 3; return me; }; const k = function me(me) { return me; };
      return [f(5), g(), h(), k(4), typeof me];`),
    T("const_and_loop_bindings_reject_every_write_form", `
      const c = 1, o = { n: 1 }; const { d } = { d: 2 }; const r = [];
      const t = f => { try { f(); r.push("ok"); } catch (e) { r.push(e.name); } };
      t(() => { c = 2; }); t(() => { c += 1; }); t(() => { --c; }); t(() => { [c] = [3]; }); t(() => { ({ d } = { d: 3 }); }); t(() => { c ??= 5; }); t(() => { c &&= 5; });
      t(() => { for (const x of [1]) x++; }); t(() => { for (const x in { a: 1 }) x = 1; }); t(() => { o.n = 2; });
      return [r, c, d, o];`),
    T("module_pattern_with_private_state_and_accessors", `
      const mk = (init = {}) => {
        let state = { ...init }, subs = [], depth = 0;
        const notify = k => { if (depth++) { depth--; return; } try { for (const s of [...subs]) s(k, state[k]); } finally { depth--; } };
        return {
          get size() { return Object.keys(state).length; },
          set(k, v) { const old = state[k]; if (old === v) return this; state = { ...state, [k]: v }; notify(k); return this; },
          on(fn) { subs.push(fn); return () => { subs = subs.filter(s => s !== fn); }; },
          snapshot: () => state,
        };
      };
      const log = [], a = mk({ x: 1 }), b = mk();
      const off = a.on((k, v) => { log.push(k + v); if (v < 5) a.set(k, v + 3); }); a.set("x", 2).set("x", 5); const s1 = a.snapshot(); off(); a.set("y", 1);
      return [log, s1, a.snapshot(), a.size, b.size];`),

    // -----------------------------------------------------------------------
    // Recursion and higher-order functions
    // -----------------------------------------------------------------------
    T("recursion_ackermann_hanoi_and_permutations", `
      const ack = (m, n) => m === 0 ? n + 1 : n === 0 ? ack(m - 1, 1) : ack(m - 1, ack(m, n - 1));
      const hanoi = (n, a, b, c) => n ? [...hanoi(n - 1, a, c, b), a + c, ...hanoi(n - 1, b, a, c)] : [];
      const perms = a => a.length < 2 ? [a] : a.flatMap((x, i) => perms([...a.slice(0, i), ...a.slice(i + 1)]).map(p => [x, ...p]));
      return [ack(2, 3), hanoi(3, "A", "B", "C").join(" "), perms([1, 2, 3]).map(p => p.join("")).join(" ")];`),
    T("fixed_point_combinator_curry_and_variadic_compose", `
      const Y = f => (x => x(x))(x => f(y => x(x)(y)));
      const curry = f => function g(...a) { return a.length >= f.length ? f.apply(this, a) : (...b) => g.call(this, ...a, ...b); };
      const add3 = curry(function (a, b, c) { return [this.t, a + b + c]; });
      const pipe = (...f) => x => f.reduce((a, g) => g(a), x);
      return [Y(f => n => n ? n * f(n - 1) : 1)(6), add3.call({ t: 1 }, 1)(2)(3), add3.call({ t: 2 }, 1, 2)(3), pipe(x => x + 1, x => x * 2, String)(3), pipe()(5)];`),
    T("trampoline_and_explicit_stack_replace_deep_recursion", `
      const tramp = f => (...a) => { let r = f(...a); while (typeof r === "function") r = r(); return r; };
      const sum = tramp(function go(n, acc = 0) { return n ? () => go(n - 1, acc + n) : acc; });
      let list = null; for (let i = 0; i < 3000; i++) list = { v: i, next: list };
      let len = 0; for (let n = list; n; n = n.next) len += n.v % 2;
      const tree = [1, [2, [3, [4]], 5], [[6]]]; const out = []; const stack = [[tree, 0]];
      while (stack.length) { const top = stack[stack.length - 1]; if (top[1] >= top[0].length) { stack.pop(); continue; } const x = top[0][top[1]++]; Array.isArray(x) ? stack.push([x, 0]) : out.push(x); }
      return [sum(3000), len, out];`),
    T("memoize_with_shared_cache_counts_calls_once", `
      const memo = (f, key = (...a) => a.join()) => { const cache = new Map(); const g = (...a) => { const k = key(...a); if (!cache.has(k)) { g.misses++; cache.set(k, f(...a)); } else g.hits++; return cache.get(k); }; g.hits = g.misses = 0; return g; };
      const fib = memo(n => n < 2 ? n : fib(n - 1) + fib(n - 2));
      const paths = memo((r, c) => r === 0 || c === 0 ? 1 : paths(r - 1, c) + paths(r, c - 1));
      return [fib(60), fib.misses, fib.hits, paths(10, 10), paths.misses];`),
    T("mutual_recursion_across_hoisted_functions_parser", `
      function parse(s) {
        let i = 0; const v = expr(); if (i !== s.length) throw new SyntaxError("junk at " + i); return v;
        function expr() { let v = term(); while (s[i] === "+" || s[i] === "-") v = s[i++] === "+" ? v + term() : v - term(); return v; }
        function term() { let v = factor(); for (;;) { switch (s[i]) { case "*": i++; v *= factor(); continue; case "/": i++; v /= factor(); continue; } return v; } }
        function factor() { if (s[i] === "-") return i++, -factor(); if (s[i] === "(") { i++; const v = expr(); if (s[i++] !== ")") throw new SyntaxError("paren"); return v; } const st = i; while (s[i] >= "0" && s[i] <= "9") i++; if (st === i) throw new SyntaxError("num at " + i); return +s.slice(st, i); }
      }
      const t = s => { try { return parse(s); } catch (e) { return e.name + ": " + e.message; } };
      return ["1+2*3", "2*(3+4)-10/5", "-(-2)*-3", "8/2/2", "(1", "1+", "1 2"].map(t);`),
    T("single_argument_upvalue_calls_coerce_like_ordinary_ones", `
      const id = x => x; const minus = n => id(n - 1), plus = n => id(n + 1), same = n => id(n);
      const sum = (n, acc) => n <= 0 ? acc : sum(n - 1, acc + n);
      let swap = n => n < 2 ? n : swap(n - 1) + swap(n - 2); const keep = swap; const first = keep(8); swap = () => 1;
      return [["5", 5, null, undefined, [1], "a", -2147483648].map(minus), ["5", 2147483647, null, undefined, [1]].map(plus), same("z"), sum(5, 0), sum("5", ""), first, keep(8)];`),

    // -----------------------------------------------------------------------
    // The same rules across await
    // -----------------------------------------------------------------------
    A("async_loop_try_finally_with_awaits_on_every_exit", `
      const log = [];
      const f = async stop => {
        for (let i = 0; i < 4; i++) {
          try { await i; if (i === 1) continue; if (i === stop) return "r" + i; if (i === 3) break; log.push("b" + i); }
          finally { await null; log.push("f" + i); }
        }
        return "end";
      };
      return [await f(2), await f(9), log.join(" ")];`),
    A("async_finally_overrides_and_rejections", `
      const f = async m => { do { try { if (m === "t") throw "x"; return await "a"; } finally { await 0; if (m === "b") break; if (m === "o") throw "o2"; } } while (true); return "after"; };
      const out = []; for (const m of ["n", "b", "t", "o"]) try { out.push(await f(m)); } catch (e) { out.push("rej " + e); }
      return out;`),
    A("async_left_operands_are_saved_across_await", `
      let x = 1; const r = x + await (x = 10, 5) + x; let y = 1; y += await (y = 10, 5);
      let o = { n: 1 }; const p = o; o.n += await (o.n = 100, o = { n: 9 }, 1);
      let i = 0; const a = [1, 2, 3]; a[i++] = await i++; a[i] += await (i = 0, 5);
      return [r, x, y, o, p, a, i, [i, await i++, i, await ++i]];`),
    A("async_switch_discriminant_cases_and_fallthrough", `
      const log = []; const v = async n => { log.push("e" + n); await null; return n; };
      const f = async x => { switch (await v(x)) { case await v(1): log.push("one"); case await v(2): log.push("two"); await 0; break; default: log.push("def"); } };
      await f(1); await f(2); await f(3);
      return log.join(" ");`),
    A("async_parameter_errors_reject_instead_of_throwing", `
      const log = [];
      const f = async (a = (() => { throw new RangeError("z"); })()) => a; const g = async ({ q }) => q;
      for (const h of [f, g]) { let p; try { p = h(); log.push("sync ok"); } catch (e) { log.push("sync throw"); } try { await p; } catch (e) { log.push(e.name); } }
      log.push(await f(1));
      return log;`),
    A("async_per_iteration_bindings_and_lexical_this_arguments", `
      const fs = []; for (let i = 0; i < 3; i++) { await null; fs.push(async () => { await null; return i++; }); }
      const o = { v: 3, async m(...a) { await null; const g = async () => { await null; return this.v + arguments.length + a.length; }; return g(); } };
      return [await Promise.all(fs.map(f => f())), await Promise.all(fs.map(f => f())), await o.m(1, 2)];`),
    T("string_and_array_updates_with_array_key", `
      const a = [1, 2, 3], r = []; a[[1]]++; a[[3]] = 4; for (const k of [[0], ["2"]]) r.push("abc"[k]);
      return [a, a.length, r, "abc"[{ toString: () => "1" }]];`),

    // Reported bugs. baseline.json lists the ones that are still open.
    // -----------------------------------------------------------------------
    // Computed keys of the form [a + 1] / [1 + a]
    T("computed_key_number_plus_string_variable_keeps_order", `
      const s = "x", o = { "1x": "right", x1: "wrong" }; const m = {}; for (const k of ["a", "b"]) m[1 + k] = k;
      return [o[1 + s], m];`),
    T("computed_key_plus_zero_still_adds", `
      const k = "1", a = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]; const o = {}; const n = null; o[n + 0] = "z"; const p = {}; for (const c of ["a", "b"]) p["" + c] = p[0 + c] = c;
      return [a[k + 0], a[n + 0], o, p];`),
    // Temporal dead zone
    T("tdz_closure_write_before_initialization_throws", `
      const init = () => { cfg = { a: 1 }; }; let r; try { init(); r = "no throw"; } catch (e) { r = e.name; } let cfg; return [r, cfg];`),
    T("tdz_destructuring_assignment_to_uninitialized_let_throws", `
      const t = f => { try { f(); return "none"; } catch (e) { return e.name; } };
      return [t(() => { ({ q } = { q: 1 }); let q; }), t(() => { const z = ([q] = [1]); let q; })];`),
    T("tdz_numeric_const_read_by_early_closure_throws", `
      const r = []; const f = () => LIMIT + 1; function g() { return LIMIT; }
      for (const h of [f, g]) try { r.push(h()); } catch (e) { r.push(e.name); }
      const LIMIT = 5; r.push(f(), g()); return r;`),
    T("tdz_indexed_const_read_by_early_closure_throws_reference_error", `
      const r = []; function g(i) { return TABLE[i]; } function kind(i) { if (i) return TABLE[i]; return typeof TABLE; }
      for (const h of [g, kind]) try { r.push(h(0)); } catch (e) { r.push(e.name); }
      const TABLE = [1, 2]; r.push(g(1), kind(0)); return r;`),
    T("tdz_switch_case_skipped_initializer_throws", `
      const t = f => { try { return f(); } catch (e) { return e.name; } };
      return [t(() => { switch (1) { case 0: let z = 1; default: return z; } }), t(() => { switch (1) { case 0: let z = 1; default: z = 4; return z; } }), t(() => { switch (1) { case 0: const z = 1; default: return typeof z; } })];`),
    T("tdz_parameter_default_reads_later_or_own_parameter", `
      const t = f => { try { return f(); } catch (e) { return e.name; } }; const x = "outer";
      return [t((a = b, b = 1) => a), t((x = x) => x), t(({ a = b } = {}, b) => a), t((a = () => b, b = 2) => a())];`),
    T("tdz_for_of_head_shadows_name_in_its_own_iterable", `
      const x = [1], t = f => { try { return f(); } catch (e) { return e.name; } };
      return [t(() => { for (const x of x) return x; }), t(() => { for (const x in x) return x; }), t(() => { for (let [x] of [x]) return x; })];`),
    // Loop scopes
    T("for_of_destructured_binding_can_be_shadowed_in_body", `
      const r = []; for (const [a, b] of [[1, 2]]) { const a = 5; r.push(a + b); } for (const { k } of [{ k: 1 }]) { let k = 2; r.push(k); } return r;`),
    T("for_of_assigning_outer_variable_shadowed_in_body", `
      let a = 0, b; const r = []; for (a of [1, 2]) { let a = 9; r.push(a); } for ([b] of [[3]]) { const b = 8; r.push(b); } return [r, a, b];`),
    T("for_const_counter_update_throws", `
      const r = []; try { for (const i = 0; i < 2; i++) r.push(i); } catch (e) { r.push(e.name); } return r;`),
    // Parameter scope is separate from the body's var scope
    T("parameter_default_reads_outer_name_shadowed_by_body_var", `
      const x = "out"; function f(a = x, g = () => x) { var x = "in"; return [a, g(), x]; } function h({ a = x } = {}) { for (var x of [1]); return a + x; } return [f(), h()];`),
    T("body_var_with_parameter_name_is_a_separate_binding", `
      function f(a, get = () => a, set = v => { a = v; }) { var a; const s = a; a = 2; set("p"); return [s, a, get()]; } return f(1);`),
    // Calls and constructors
    T("method_is_looked_up_before_arguments_run", `
      const r = []; const o = { get f() { r.push("get"); return () => { r.push("call"); }; } }; o.f(r.push("arg"));
      const p = { m: () => "old" }; const v = p.m(p.m = () => "new"); return [r, v];`),
    T("method_removed_by_its_own_argument_still_runs", `
      const o = { m: () => "ran" }; const a = [1]; a.push(a.push = 5); return [o.m(delete o.m), a.length];`),
    T("method_call_on_undefined_throws_before_arguments_run", `
      const r = []; let u; const o = {}; for (const f of [() => u.x(r.push("arg")), () => o.a.b(r.push("arg2"))]) try { f(); } catch (e) { r.push(e.name); } return r;`),
    T("new_on_bound_function_constructs_the_target", `
      function P(a, b) { this.a = a; this.b = b; } const Q = P.bind({ no: 1 }, 1); const q = new Q(2); return [q, q instanceof P];`),
    T("new_on_async_functions_throws_before_running_them", `
      const ran = []; const t = f => { try { new f(); return "constructed"; } catch (e) { return e.name; } };
      return [t(async () => { ran.push(1); }), t(async function () { ran.push(2); }), t({ async m() { ran.push(3); } }.m), ran];`),
    T("bound_function_length_and_name", `
      function add(a, b, c) {} const b = add.bind(null, 1); return [b.length, b.name, add.bind(null, 1, 2, 3, 4).length];`),
    T("anonymous_functions_are_named_beside_computed_keys_and_by_logical_assignment", `
      const o = { f: function () {}, g: () => {}, ["h" + 1]: 1 }; const [l = function () {}] = []; let n, m = 1, p, q; n ??= () => {}; m &&= () => {}; [p = () => {}] = []; ({ q = () => {} } = {});
      return [o.f.name, o.g.name, l.name, n.name, m.name, p.name, q.name];`),
    T("only_constructors_have_a_prototype_property", `
      return [() => {}, { m() {} }.m, async function () {}, function () {}, class {}].map(f => [typeof f.prototype, "prototype" in f]);`),
    T("var_may_repeat_parameters_and_other_vars", `
      const f = ({ a }, g = () => a) => { var a = 5; var a; return [a, g()]; }; function h(x) { var x; return x; }
      try { throw 1; } catch (e) { var e = 2; } return [f({ a: 3 }), h(2), e];`),
    T("class_declaration_keeps_its_inner_name_when_the_outer_variable_changes", `
      class Q { static t() { try { Q = 1; return "assigned"; } catch (e) { return e.name; } } self() { return Q; } }
      const r = Q.t(), K = Q; Q = null; return [r, new K().self() === K, Q];`),
    T("identifiers_use_letters_outside_ascii", `
      const año = 1, π = 3, 変数 = () => {}; class Ä { ö() { return this.ñ; } ñ = 2; } const { é: ж = 5 } = {};
      return [año + π, 変数.name, new Ä().ö(), Ä.name, ж, Object.keys({ año })];`),
    // Destructuring null and undefined
    T("empty_object_pattern_still_rejects_null_and_undefined", `
      const t = f => { try { f(); return "none"; } catch (e) { return e.name; } };
      return [t(() => { const {} = null; }), t(() => (({}) => 1)()), t(() => { const { a: {} } = {}; }), t(() => { for (const {} of [null]); })];`),
    T("object_pattern_checks_source_before_computed_key", `
      const r = []; try { const { [r.push("key")]: a } = undefined; } catch (e) { r.push(e.name); } return r;`),
    T("pattern_target_reference_is_evaluated_before_source_getter", `
      const r = [], o = {}; ({ a: o[(r.push("target"), "x")] = r.push("default") } = { get a() { r.push("get"); } }); return [r, o];`),
    A("await_inside_nested_destructuring_assignment", `
      let a, b; const o = {}; ({ a = await 5 } = {}); const r = ([b = await 6] = []); ({ p: o[await "x"] } = { p: 1 }); return [a, b, r, o];`),
    // Programs refused as too large
    T("switch_with_300_cases_compiles", `
      function f(op) { switch (op) { ${Array.from({ length: 300 }, (_, i) => `case ${i}: return ${i * 3};`).join(" ")} default: return -1; } } return [f(0), f(299), f(300)];`),
    T("else_if_ladder_of_150_branches_compiles", `
      const f = x => { ${Array.from({ length: 150 }, (_, i) => `if (x === ${i}) return ${i * 2}; else `).join("")} return -1; }; return [f(0), f(149), f(150)];`),
    T("else_if_ladder_ends_where_it_should", `
      const f = x => { let r = ""; if (x === 1) r += "a"; else if (x === 2) r += "b"; else r += "c"; if (x === 1) r += "!"; if (x) if (x > 2) return r + 3; else return r + 2; return r; };
      return [0, 1, 2, 3].map(f);`),
    T("twelve_nested_finally_blocks_with_returns_compile", `
      const log = []; const f = n => { ${Array.from({ length: 12 }, (_, i) => `try { log.push(${i}); if (n === ${i}) return ${i}; } finally { `).join("")} log.push("end"); ${"}".repeat(12)} return "none"; }; return [f(-1), f(5), log.length];`),
  ],
};
