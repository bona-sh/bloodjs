export default {
  id: "05_objects_classes",
  title: "Objects, Prototypes & ES2015 Classes",
  spec: "ECMA-262 §13.2.5, §15.7, §20.1",
  tests: [
    // Object literals
    {
      name: "object_literal_shorthand_and_methods",
      code: "const x = 1, y = 2; const o = { x, y, sum() { return this.x + this.y; } }; return [o.x, o.y, o.sum()];",
    },
    {
      name: "object_literal_computed_keys_and_methods",
      code: "const k = 'val', m = 'calc'; const o = { [k]: 10, ['k' + 2]: 20, [m](n) { return this.val + n; } }; return [o.val, o.k2, o.calc(5)];",
    },
    {
      name: "object_literal_duplicate_keys_last_wins",
      code: "const o = { a: 1, b: 2, a: 3 }; return [o.a, o.b];",
    },
    {
      name: "object_literal_getters_and_setters",
      code: "const o = { _v: 10, get v() { return this._v * 2; }, set v(x) { this._v = x + 1; } }; const r1 = o.v; o.v = 20; return [r1, o._v, o.v];",
    },
    {
      name: "object_getter_inherited_via_prototype",
      code: "const proto = { get full() { return this.a + '-' + this.b; } }; const child = Object.create(proto); child.a = 'hi'; child.b = 'there'; return child.full;",
    },

    // Object.* static methods
    {
      name: "object_create_inheritance_and_shadowing",
      code: "const p = { a: 1, b: 2 }; const c = Object.create(p); c.b = 20; c.c = 30; return [c.a, c.b, c.c, p.b];",
    },
    {
      name: "object_create_null_dict",
      code: "const d = Object.create(null); d.x = 42; return [d.x, 'toString' in d, Object.getPrototypeOf(d)];",
    },
    {
      name: "object_keys_values_entries_plain",
      code: "const o = { a: 1, b: 2, c: 3 }; return [Object.keys(o), Object.values(o), Object.entries(o)];",
    },
    {
      name: "object_keys_values_entries_skip_inherited",
      code: "const proto = { inherited: 99 }; const o = Object.create(proto); o.a = 1; o.b = 2; return [Object.keys(o), Object.values(o), Object.entries(o)];",
    },
    {
      name: "object_keys_es2015_integer_index_order",
      code: "const o = { b: 1, 2: 'two', a: 2, 0: 'zero', 10: 'ten' }; return Object.keys(o);",
    },
    {
      name: "object_fromEntries_array_and_map",
      code: "const o1 = Object.fromEntries([['a', 1], ['b', 2]]); const m = new Map([['x', 10], ['y', 20]]); const o2 = Object.fromEntries(m); return [o1, o2];",
    },
    {
      name: "object_assign_multi_source_and_nullish",
      code: "const target = { a: 1, b: 2 }; const ret = Object.assign(target, null, undefined, { b: 20, c: 3 }, { c: 30, d: 4 }); return [ret === target, target];",
    },
    {
      name: "object_is_special_values",
      code: "return [Object.is(NaN, NaN), Object.is(0, -0), Object.is(-0, -0), Object.is(0, 0), Object.is(1, 1), Object.is(1, '1'), Object.is(null, null), Object.is(undefined, undefined)];",
    },
    {
      name: "object_hasOwnProperty_plain",
      code: "const o = { a: undefined, b: 1 }; return [o.hasOwnProperty('a'), o.hasOwnProperty('b'), o.hasOwnProperty('c'), o.hasOwnProperty('toString')];",
    },
    {
      name: "object_hasOwn_and_prototype",
      code: "const proto = { p: 1 }; const o = Object.create(proto); o.a = undefined; const nul = Object.create(null); nul.k = 1; return [Object.hasOwn(o, 'a'), Object.hasOwn(o, 'p'), Object.hasOwn(nul, 'k'), o.hasOwnProperty('a'), o.hasOwnProperty('p')];",
    },
    {
      name: "object_freeze_sloppy_and_strict",
      code: `const o = Object.freeze({ a: 1 }); o.a = 2; o.b = 3; let strictErr = null; (function() { "use strict"; try { o.a = 9; } catch (e) { strictErr = e.name; } })(); return [Object.isFrozen(o), o.a, 'b' in o, strictErr];`,
    },
    {
      name: "object_defineProperty_non_enumerable_and_accessor",
      code: "const o = { a: 1 }; Object.defineProperty(o, 'hidden', { value: 99, enumerable: false }); Object.defineProperty(o, 'dbl', { get() { return this.a * 2; }, enumerable: true }); return [o.hidden, o.dbl, Object.keys(o)];",
    },
    {
      name: "object_getPrototypeOf_and_setPrototypeOf",
      code: "const a = { x: 1 }; const b = { y: 2 }; Object.setPrototypeOf(b, a); return [Object.getPrototypeOf(b) === a, b.x, b.y];",
    },

    // ES2015 Classes
    {
      name: "class_basic_constructor_and_methods",
      code: "class Vec2 { constructor(x, y) { this.x = x; this.y = y; } magSq() { return this.x * this.x + this.y * this.y; } add(o) { return new Vec2(this.x + o.x, this.y + o.y); } } const v = new Vec2(3, 4).add(new Vec2(1, -1)); return [v.x, v.y, v.magSq(), v instanceof Vec2];",
    },
    {
      name: "class_static_methods",
      code: "class MathBox { static add(a, b) { return a + b; } static zero() { return new MathBox(0); } constructor(v) { this.v = v; } } return [MathBox.add(2, 3), MathBox.zero().v];",
    },
    {
      name: "class_extends_and_super_constructor",
      code: "class Animal { constructor(name) { this.name = name; } speak() { return this.name + '!'; } } class Dog extends Animal { constructor(name, breed) { super(name); this.breed = breed; } } const d = new Dog('Rex', 'Lab'); return [d.name, d.breed, d.speak(), d instanceof Dog, d instanceof Animal];",
    },
    {
      name: "class_super_method_call",
      code: "class Base { greet(x) { return 'hi ' + x; } } class Sub extends Base { greet(x) { return super.greet(x).toUpperCase() + '!'; } } return new Sub().greet('ada');",
    },
    {
      name: "class_static_inheritance_and_super",
      code: "class A { static id() { return 'A'; } static tag() { return 'tag:' + this.id(); } } class B extends A { static id() { return super.id() + 'B'; } } return [A.id(), B.id(), B.tag()];",
    },
    {
      name: "class_subclass_without_explicit_constructor",
      code: "class Parent { constructor(a, b) { this.sum = a + b; } } class Child extends Parent { double() { return this.sum * 2; } } const c = new Child(10, 5); return [c.sum, c.double(), c instanceof Child, c instanceof Parent];",
    },
    {
      name: "class_multilevel_inheritance_and_instanceof",
      code: "class A { m() { return 'A'; } } class B extends A { m() { return super.m() + 'B'; } } class C extends B { m() { return super.m() + 'C'; } } const c = new C(); return [c.m(), c instanceof C, c instanceof B, c instanceof A, c instanceof Object];",
    },
    {
      name: "class_getters_and_setters",
      code: "class Temp { constructor(c) { this._c = c; } get f() { return this._c * 9 / 5 + 32; } set f(v) { this._c = (v - 32) * 5 / 9; } } const t = new Temp(0); const f0 = t.f; t.f = 212; return [f0, t._c, t.f];",
    },
    {
      name: "class_inherited_getters_and_setters",
      code: "class Base { constructor(x) { this._x = x; } get x() { return this._x; } set x(v) { this._x = v; } } class Sub extends Base {} const s = new Sub(5); const a = s.x; s.x = 12; return [a, s.x];",
    },
    {
      name: "class_expression_named_and_anonymous",
      code: "const A = class { constructor(v) { this.v = v; } }; const B = class Inner { static selfName() { return Inner.name; } }; return [new A(7).v, B.selfName(), typeof Inner];",
    },
    {
      name: "class_computed_method_name",
      code: "const m = 'compute'; class C { [m](x) { return x * 3; } } return new C().compute(7);",
    },
    {
      name: "class_fields_public_initializer",
      code: "class Counter { count = 10; inc() { return ++this.count; } } const c = new Counter(); return [c.count, c.inc(), c.count];",
    },
    {
      name: "class_call_without_new_throws_typeerror",
      expectThrow: true,
      code: "class C { constructor() {} } return C();",
    },
    {
      name: "class_constructor_returning_object_overrides_this",
      code: "class C { constructor() { this.x = 1; return { custom: 42 }; } } const o = new C(); return [o.custom, o.x, o instanceof C];",
    },
    {
      name: "class_constructor_returning_primitive_keeps_this",
      code: "class C { constructor() { this.x = 9; return 123; } } const o = new C(); return [o.x, o instanceof C];",
    },
    {
      name: "class_methods_are_strict_mode",
      code: "class C { test() { return this; } } const fn = new C().test; return fn();",
    },
    {
      name: "class_super_call_preserves_subclass_this",
      code: "class A { constructor() { this.from = this.label(); } label() { return 'A'; } } class B extends A { label() { return 'B'; } } return new B().from;",
    },
    {
      name: "object_prototype_chain_lookup_depth",
      code: "const a = { k: 1 }; const b = Object.create(a); const c = Object.create(b); const d = Object.create(c); return [d.k, Object.hasOwn(d, 'k'), Object.hasOwn(a, 'k')];",
    },
    {
      name: "object_property_order_delete_reinsert",
      code: "const o = { a: 1, b: 2, c: 3 }; delete o.b; o.b = 4; return Object.keys(o);",
    },
  ],
};
