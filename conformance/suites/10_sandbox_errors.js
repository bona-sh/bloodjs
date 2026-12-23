export default {
  id: "10_sandbox_errors",
  title: "Runtime Errors, Syntax Errors & Sandbox Confinement",
  spec: "ECMA-262 §20.5 + BloodJS Sandbox Contract",
  tests: [
    // Runtime TypeErrors / ReferenceErrors / RangeErrors (differential vs Node/V8)
    {
      name: "null_property_read_throws_typeerror",
      expectThrow: true,
      code: "const x = null; return x.foo;",
    },
    {
      name: "undefined_property_read_throws_typeerror",
      expectThrow: true,
      code: "const x = undefined; return x.foo;",
    },
    {
      name: "null_index_read_throws_typeerror",
      expectThrow: true,
      code: "const x = null; return x[0];",
    },
    {
      name: "undefined_property_write_throws_typeerror",
      expectThrow: true,
      code: "const x = undefined; x.a = 1;",
    },
    {
      name: "call_non_function_throws_typeerror",
      expectThrow: true,
      code: "const x = 42; return x();",
    },
    {
      name: "call_missing_method_throws_typeerror",
      expectThrow: true,
      code: "const o = {}; return o.nope();",
    },
    {
      name: "for_of_null_throws_typeerror",
      expectThrow: true,
      code: "for (const x of null) { return x; }",
    },
    {
      name: "for_of_undefined_throws_typeerror",
      expectThrow: true,
      code: "for (const x of undefined) { return x; }",
    },
    {
      name: "for_of_non_iterable_number_throws_typeerror",
      expectThrow: true,
      code: "for (const x of 123) { return x; }",
    },
    {
      name: "new_on_non_constructor_throws_typeerror",
      expectThrow: true,
      code: "const x = 42; return new x();",
    },
    {
      name: "undeclared_identifier_read_throws_referenceerror",
      expectThrow: true,
      code: "return __definitely_not_defined_xyz__;",
    },
    {
      name: "new_array_negative_length_throws_rangeerror",
      expectThrow: true,
      code: "return new Array(-1);",
    },
    {
      name: "toFixed_out_of_range_throws_rangeerror",
      expectThrow: true,
      code: "return (1.5).toFixed(200);",
    },

    // Error hierarchy & properties
    {
      name: "error_constructors_and_instanceof",
      code: "const errs = [new Error('e'), new TypeError('t'), new RangeError('r'), new SyntaxError('s'), new ReferenceError('ref')]; return errs.map(e => [e.name, e.message, e instanceof Error]);",
    },
    {
      name: "uri_error_constructor_and_instanceof",
      code: "const u = new URIError('bad uri'); return [u.name, u.message, u instanceof URIError, u instanceof Error];",
    },
    {
      name: "error_subclass_instanceof_specific",
      code: "const t = new TypeError('bad'); const r = new RangeError('oob'); return [t instanceof TypeError, t instanceof Error, t instanceof RangeError, r instanceof RangeError];",
    },
    {
      name: "error_caught_from_null_deref_is_instanceof_typeerror",
      code: "try { const x = null; return x.y; } catch (e) { return [e.name, e instanceof TypeError, e instanceof Error]; }",
    },
    {
      name: "stack_overflow_catchable_in_js",
      code: "function recurse(n) { return recurse(n + 1) + 1; } try { recurse(0); return 'no'; } catch (e) { return e.name; }",
    },

    // Process-isolated SyntaxError tests (both Node and BloodJS must reject)
    {
      name: "syntax_error_unclosed_paren",
      mode: "syntax_error",
      code: "function f( { return 1; }",
    },
    {
      name: "syntax_error_invalid_assignment_lhs",
      mode: "syntax_error",
      code: "1 = 2;",
    },
    {
      name: "syntax_error_const_without_initializer",
      mode: "syntax_error",
      code: "const x;",
    },
    {
      name: "syntax_error_return_outside_function",
      mode: "syntax_error",
      code: "return 42;",
    },
    {
      name: "syntax_error_duplicate_let_same_block",
      mode: "syntax_error",
      code: "{ let a = 1; let a = 2; }",
    },
    {
      name: "syntax_error_strict_duplicate_params",
      mode: "syntax_error",
      strict: true,
      code: "function f(a, a) { return a; }",
    },

    // Process-isolated BloodJS sandbox confinement limits
    {
      name: "sandbox_step_budget_infinite_while",
      mode: "bloodjs_limit",
      bloodjsArgs: ["--max-steps", "5000"],
      expectError: "StepBudgetExceeded",
      code: "while (true) {}",
    },
    {
      name: "sandbox_step_budget_tight_for_loop",
      mode: "bloodjs_limit",
      bloodjsArgs: ["--max-steps", "2000"],
      expectError: "StepBudgetExceeded",
      code: "let s = 0; for (let i = 0; i < 1000000; i++) s += i; s;",
    },
    {
      name: "sandbox_memory_limit_string_blowup",
      mode: "bloodjs_limit",
      bloodjsArgs: ["--max-mem", "1048576", "--max-steps", "5000000"],
      expectError: ["MemoryLimitExceeded", "RangeError"],
      code: "let s = 'abcdefgh'; for (let i = 0; i < 30; i++) s = s + s; s.length;",
    },
    {
      name: "sandbox_memory_limit_array_blowup",
      mode: "bloodjs_limit",
      bloodjsArgs: ["--max-mem", "1048576", "--max-steps", "5000000"],
      expectError: "MemoryLimitExceeded",
      code: "const a = []; for (let i = 0; i < 500000; i++) a.push({ x: i, y: i + 1 }); a.length;",
    },
    {
      name: "sandbox_stack_overflow_terminated",
      mode: "bloodjs_limit",
      bloodjsArgs: ["--max-steps", "1000000"],
      expectError: ["StackOverflow", "RangeError"],
      code: "function f(n) { return f(n + 1) + 1; } f(0);",
    },
    {
      name: "sandbox_redos_bounded_execution",
      mode: "bloodjs_limit",
      bloodjsArgs: ["--max-steps", "50000"],
      expectError: ["StepBudgetExceeded", "Runtime"],
      allowCleanFinish: true,
      timeoutMs: 2000,
      code: "/(a+)+$/.test('aaaaaaaaaaaaaaaaaaaaaaaaaaaa!');",
    },
  ],
};
