export default {
  id: "04_functions_scopes",
  title: "Functions, Scopes, Closures & Destructuring",
  spec: "ECMA-262 §9, §13.15, §15",
  tests: [
    // Hoisting & block scope
    {
      name: "var_hoisting_and_function_scope",
      code: "const before = x; if (true) { var x = 10; } return [before, x];",
    },
    {
      name: "function_declaration_hoisting",
      code: "const r = add(3, 4); function add(a, b) { return a + b; } return r;",
    },
    {
      name: "let_const_block_scoping",
      code: "let x = 1; const out = []; { let x = 2; const y = 20; out.push(x, y); } { let x = 3; out.push(x); } out.push(x); return out;",
    },
    {
      name: "const_reassignment_throws_typeerror",
      expectThrow: true,
      code: "const x = 1; x = 2; return x;",
    },
    {
      name: "tdz_let_before_init_throws_referenceerror",
      expectThrow: true,
      code: "const v = x; let x = 5; return v;",
    },
    {
      name: "tdz_shadowing_outer_let_throws_referenceerror",
      expectThrow: true,
      code: "let x = 'outer'; { const y = x; let x = 'inner'; return y; }",
    },

    // Per-iteration closure bindings
    {
      name: "for_let_per_iteration_closure_binding",
      code: "const fns = []; for (let i = 0; i < 5; i++) { fns.push(() => i); } return fns.map(f => f());",
    },
    {
      name: "for_let_per_iteration_mutated_in_body",
      code: "const fns = []; for (let i = 0; i < 4; i++) { const cur = i; fns.push(() => { i += 10; return [cur, i]; }); } return fns.map(f => f());",
    },
    {
      name: "for_var_shared_closure_binding",
      code: "const fns = []; for (var i = 0; i < 4; i++) { fns.push(() => i); } return fns.map(f => f());",
    },
    {
      name: "for_of_let_per_iteration_closure_binding",
      code: "const fns = []; for (const x of ['a', 'b', 'c']) { fns.push(() => x); } return fns.map(f => f());",
    },
    {
      name: "for_in_let_per_iteration_closure_binding",
      code: "const fns = []; for (const k in { a: 1, b: 2, c: 3 }) { fns.push(() => k); } return fns.map(f => f());",
    },

    // Default parameters & rest & spread
    {
      name: "default_params_undefined_only",
      code: "function f(a = 10, b = 20) { return [a, b]; } return [f(), f(undefined, undefined), f(null, 0), f('', false)];",
    },
    {
      name: "default_params_reference_earlier_param",
      code: "function f(a, b = a * 2, c = a + b) { return [a, b, c]; } return [f(3), f(3, 10), f(3, undefined, 100)];",
    },
    {
      name: "default_params_lazy_evaluation",
      code: "let count = 0; function next() { return ++count; } function f(x = next()) { return x; } return [f(5), f(), f(undefined), f(0), count];",
    },
    {
      name: "rest_parameters",
      code: "function f(a, b, ...rest) { return [a, b, Array.isArray(rest), rest]; } return [f(1, 2, 3, 4, 5), f(1)];",
    },
    {
      name: "spread_in_calls",
      code: "function sum(a, b, c, d) { return a + b + c + d; } const x = [2, 3]; return [sum(1, ...x, 4), Math.max(...[5, 1, 9, 3])];",
    },
    {
      name: "spread_in_array_and_object_literals",
      code: "const a = [1, 2], b = [3, 4]; const o1 = { x: 1, y: 2 }; const o2 = { y: 20, z: 30 }; return [[0, ...a, ...b, 5], { ...o1, ...o2, w: 40 }];",
    },

    // Arrow functions & lexical this
    {
      name: "arrow_concise_block_and_object_return",
      code: "const f1 = x => x * 2; const f2 = (a, b) => { return a + b; }; const f3 = (k, v) => ({ k, v }); return [f1(6), f2(3, 4), f3('a', 1)];",
    },
    {
      name: "arrow_lexical_this_capture",
      code: "const obj = { val: 42, getFn() { return () => this.val; } }; const fn = obj.getFn(); return [fn(), fn.call({ val: 99 }), fn.apply({ val: 99 })];",
    },
    {
      name: "arrow_lexical_this_nested",
      code: "const obj = { factor: 10, scale(arr) { return arr.map(x => x * this.factor); } }; return obj.scale([1, 2, 3]);",
    },
    {
      name: "arrow_lexical_arguments_capture",
      code: "function outer() { const inner = () => [arguments[0], arguments[1], arguments.length]; return inner(99); } return outer('a', 'b');",
    },

    // Destructuring
    {
      name: "destructuring_array_basic_holes_defaults_rest",
      code: "const [a, , b = 10, c = 20, ...rest] = [1, 2, undefined, 4, 5, 6]; return [a, b, c, rest];",
    },
    {
      name: "destructuring_array_swap_and_nested",
      code: "let x = 1, y = 2; [x, y] = [y, x]; const [a, [b, [c = 9]]] = [10, [20, []]]; return [x, y, a, b, c];",
    },
    {
      name: "destructuring_object_rename_default_computed",
      code: "const key = 'dyn'; const { a, b: renamed, c = 30, d: e = 40, [key]: val } = { a: 1, b: 2, dyn: 50 }; return [a, renamed, c, e, val];",
    },
    {
      name: "destructuring_object_rest",
      code: "const { a, c, ...rest } = { a: 1, b: 2, c: 3, d: 4 }; return [a, c, rest];",
    },
    {
      name: "destructuring_deep_nested_mixed",
      code: "const data = { user: { name: 'Ada', scores: [10, 20] } }; const { user: { name, scores: [first, second, third = 30] } } = data; return [name, first, second, third];",
    },
    {
      name: "destructuring_function_params_with_defaults",
      code: "function cfg({ host = 'localhost', port = 8080 } = {}, [x = 1, y = 2] = []) { return [host, port, x, y]; } return [cfg(), cfg({ port: 3000 }, [9]), cfg({ host: 'db' })];",
    },
    {
      name: "destructuring_assignment_to_existing_vars",
      code: "let a, b; ({ a, b } = { a: 7, b: 8 }); return [a, b];",
    },

    // arguments, call, apply, bind
    {
      name: "arguments_object_basic",
      code: "function f(a) { const out = [a, arguments.length]; for (let i = 0; i < arguments.length; i++) out.push(arguments[i]); return out; } return f(10, 20, 30);",
    },
    {
      name: "function_call_and_apply",
      code: "function greet(p, s) { return p + this.name + s; } const ctx = { name: 'Blood' }; return [greet.call(ctx, '[', ']'), greet.apply(ctx, ['<', '>'])];",
    },
    {
      name: "function_bind_this_and_partial_args",
      code: "function calc(a, b, c) { return this.base + a * 100 + b * 10 + c; } const bound = calc.bind({ base: 1000 }, 2); return [bound(3, 4), bound.call({ base: 9999 }, 5, 6)];",
    },
    {
      name: "function_bind_chained",
      code: "function sum4(a, b, c, d) { return a + b + c + d; } const f1 = sum4.bind(null, 1); const f2 = f1.bind(null, 2, 3); return f2(4);",
    },

    // Recursion, closures, named function expressions, IIFE
    {
      name: "recursion_and_mutual_recursion",
      code: "function fib(n) { return n <= 1 ? n : fib(n - 1) + fib(n - 2); } function isEven(n) { return n === 0 ? true : isOdd(n - 1); } function isOdd(n) { return n === 0 ? false : isEven(n - 1); } return [fib(10), isEven(8), isOdd(7), isEven(5)];",
    },
    {
      name: "closures_shared_mutated_state",
      code: "function makeCounter(start) { let n = start; return { inc(d = 1) { n += d; return n; }, get() { return n; } }; } const c1 = makeCounter(10); const c2 = makeCounter(100); c1.inc(); c1.inc(5); c2.inc(2); return [c1.get(), c2.get()];",
    },
    {
      name: "closure_triple_nested_capture",
      code: "function a(x) { return function b(y) { return function c(z) { x += z; return x + y; }; }; } const f = a(10)(20); return [f(1), f(2), f(3)];",
    },
    {
      name: "named_function_expression_scope",
      code: "const f = function fact(n) { return n <= 1 ? 1 : n * fact(n - 1); }; return [f(5), typeof fact];",
    },
    {
      name: "iife_and_higher_order_compose",
      code: "const compose = (f, g) => x => f(g(x)); const double = x => x * 2; const inc = x => x + 1; const r = ((x) => compose(double, inc)(x))(5); return r;",
    },
    {
      name: "function_length_and_name",
      code: "function alpha(a, b, c = 1, ...d) {} const beta = (x, y) => x + y; return [alpha.name, alpha.length, beta.name, beta.length];",
    },
    {
      name: "function_constructor_new_and_this",
      code: "function Point(x, y) { this.x = x; this.y = y; } Point.prototype.sum = function() { return this.x + this.y; }; const p = new Point(3, 4); return [p.x, p.y, p.sum()];",
    },
    {
      name: "function_return_undefined_implicit",
      code: "function a() {} function b() { return; } return [a(), b()];",
    },
  ],
};
