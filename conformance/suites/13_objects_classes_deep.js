export default {
  id: "13_objects_classes_deep",
  title: "Objects & Classes in Depth: chains, accessors, init order, JSON hooks, coercion, errors",
  spec: "ECMA-262 §7.1, §7.3, §10.1, §13.2.5, §14.7.5, §15.7, §20.1, §20.5, §25.5",
  // Results encode objects with sorted keys, so tests that care about key order join the keys themselves.
  tests: [
    // -------------------------------------------------------------------------
    // Construction and field initialisation order
    // -------------------------------------------------------------------------
    {
      name: "init_order_base_fields_ctor_virtual_call_derived_fields",
      code: "const log = []; const t = (n, v) => { log.push(n); return v; }; class A { a = t('Aa', 1); constructor() { log.push('Actor'); this.init(); } init() { log.push('Ainit'); } } class B extends A { b = t('Bb', 2); constructor() { t('Bpre'); super(t('arg')); log.push('Bctor:' + this.b); } init() { log.push('Binit:' + this.b); } } new B(); return log.join();",
    },
    {
      name: "init_order_static_fields_run_once_in_order_with_this_as_class",
      code: "const log = []; const t = (n, v) => { log.push(n); return v; }; class A { static x = t('x', 1); y = t('y', 2); static z = t('z' + this.x, this.x + 1); static f() { return this.z; } } log.push('defined'); new A(); new A(); return [log.join(), A.f()];",
    },
    {
      name: "init_order_static_field_reads_inherited_static_through_super_and_this",
      code: "class A { static hi() { return 'sA'; } static x = 1; } class B extends A { static y = super.hi() + this.x; static hi() { return super.hi() + 'B'; } static late = this.hi(); } return [B.y, B.hi(), B.x, B.late, Object.hasOwn(B, 'x'), Object.hasOwn(B, 'y')];",
    },
    {
      name: "fields_fresh_per_instance_and_see_earlier_fields",
      code: "class A { list = []; first = this.list.length; opts = { on: true }; second = this.first + 1; } const p = new A(), q = new A(); p.list.push(1); p.opts.on = false; return [q.list.length, q.opts.on, p.opts === q.opts, p.second, Object.keys(p).join()];",
    },
    {
      name: "field_arrow_keeps_instance_when_detached_method_does_not",
      code: "class A { y = 2; f = () => this.y; g = function () { return this === undefined ? 'lost' : this.y; }; m() { return this === undefined ? 'lost' : this.y; } } const a = new A(); const { f, g, m } = a; a.y = 10; return [f(), g(), m(), a.g(), a.m(), Object.keys(a).join()];",
      strict: true,
    },
    {
      name: "field_without_initialiser_overwrites_value_set_by_base_constructor",
      code: "class A { constructor(o) { Object.assign(this, o); } } class B extends A { x; y = 1; } const b = new B({ x: 5, y: 6, z: 7 }); return ['x' in b, b.x, b.y, b.z, Object.keys(b).join()];",
    },
    {
      name: "field_shadows_prototype_method_only_after_super_returns",
      code: "class A { constructor() { this.early = this.m(); } m() { return 'proto'; } } class B extends A { m = () => 'field'; } const b = new B(); return [b.early, b.m(), Object.hasOwn(b, 'm'), delete b.m, b.m()];",
    },
    {
      name: "field_names_quoted_numeric_and_contextual_keywords",
      code: "class A { 'quoted key' = 1; 42 = 2; get = 4; set = 5; static 'st at' = 3; static async = 6; static static2 = 7; } const a = new A(); return [a['quoted key'], a[42], a.get, a.set, A['st at'], A.async, A.static2, Object.keys(a).join()];",
    },
    {
      name: "derived_constructor_conditional_and_arrow_super_calls",
      code: "class A { constructor(x) { this.x = x; } } class B extends A { constructor(c) { if (c) super('yes'); else super('no'); this.k = 1; } } class C extends A { constructor() { const init = () => super('arrow'); init(); this.k = this.x + '!'; } } return [new B(1), new B(0), new C()];",
    },
    {
      name: "derived_constructor_spreads_mapped_rest_into_super",
      code: "class A { constructor(...xs) { this.xs = xs; this.n = xs.length; } } class B extends A { constructor(...a) { super(...a.map(v => v * 2), 9, ...[1]); } } class C extends B {} return [new B(4), new C(1, 2)];",
    },
    {
      name: "derived_constructor_default_param_closes_over_super_method",
      code: "class A { m() { return 'm' + this.id; } } class B extends A { constructor(get = () => super.m()) { super(); this.id = 7; this.r = get(); } } return new B().r;",
    },
    {
      name: "constructor_binds_own_methods",
      code: "class Btn { constructor(l) { this.l = l; this.click = this.click.bind(this); } click() { return this.l; } } const a = new Btn('a'), b = new Btn('b'); const { click } = a; return [click(), [b.click][0](), Object.hasOwn(a, 'click'), a.click === b.click];",
    },
    {
      name: "polymorphic_static_factory_uses_this_and_constructor_property",
      code: "class A { static of(...x) { return x.map(v => new this(v)); } constructor(v) { this.v = v; } clone() { return new this.constructor(this.v + 1); } } class B extends A { k = 'b'; } const l = B.of(1, 2).map(b => b.clone()); return [l, l.every(b => b instanceof B), l[0].constructor.name];",
    },
    {
      name: "object_frozen_in_base_constructor_rejects_derived_field",
      code: "class A { x = 1; constructor() { Object.freeze(this); } } class B extends A { y = 2; } const a = new A(); try { new B(); } catch (e) { return [e.name, a.x, Object.isFrozen(a)]; } return 'no throw';",
    },
    {
      name: "class_binding_tdz_and_self_reference",
      code: "const r = []; try { new A(); class A {} } catch (e) { r.push(e.name); } try { class S extends S {} } catch (e) { r.push(e.name); } class M { static me = M; static n = M.name + '!'; } r.push(M.me === M, M.n); return r;",
    },

    // -------------------------------------------------------------------------
    // super
    // -------------------------------------------------------------------------
    {
      name: "super_chain_skips_level_without_override",
      code: "class A { m() { return ['A']; } } class B extends A { m() { return [...super.m(), 'B']; } } class C extends B {} class D extends C { m() { return [...super.m(), 'D']; } } return new D().m().join('');",
    },
    {
      name: "super_inside_nested_arrows_and_callbacks",
      code: "class A { m(x) { return this.p + x; } } class B extends A { p = 'P'; m() { return [1, 2].map(n => [n].map(k => super.m(k)).join()).join('|'); } } return new B().m();",
    },
    {
      name: "super_inside_nested_class_refers_to_inner_parent",
      code: "class A { f() { return 1; } } class B extends A { f() { class C { f() { return 30; } } class D extends C { f() { return super.f() + 1; } } return super.f() + new D().f(); } } return new B().f();",
    },
    {
      name: "super_static_getters_merge_config_down_three_levels",
      code: "class A { static get cfg() { return { a: 1 }; } } class B extends A { static get cfg() { return { ...super.cfg, b: 2 }; } } class C extends B { static get cfg() { return { ...super.cfg, a: 3 }; } } return [C.cfg, Object.keys(C.cfg).join()];",
    },
    {
      name: "super_static_method_called_from_static_arrow_field",
      code: "class A { static m() { return 'sm' + this.tag; } } class B extends A { static tag = 'B'; static f = () => super.m(); static g = super.m(); } const { f } = B; return [f(), B.g];",
    },
    {
      name: "super_in_default_parameter_and_spread_arguments",
      code: "class A { f(...a) { return a.length + ':' + a; } } class B extends A { f(x = super.f(1), ...r) { return super.f(x, ...r, 'z'); } } return [new B().f(), new B().f(1, 2)];",
    },
    {
      name: "static_counter_write_shadows_on_subclass",
      code: "class A { static n = 0; static inc() { this.n++; return this; } } class B extends A {} B.inc().inc(); A.inc(); return [A.n, B.n, Object.hasOwn(B, 'n')];",
    },
    {
      name: "mixin_functions_stack_through_named_intermediates",
      code: "const Walk = B => class extends B { act() { return 'walk>' + super.act(); } }; const Swim = B => class extends B { act() { return 'swim>' + super.act(); } }; class Base { act() { return 'base:' + this.id; } } const Mixed = Walk(Swim(Base)); class Duck extends Mixed { id = 7; act() { return 'duck>' + super.act(); } } const d = new Duck(); return [d.act(), d instanceof Base, d instanceof Mixed, new Mixed() instanceof Duck];",
    },

    // -------------------------------------------------------------------------
    // Members: names, computed keys, properties of classes
    // -------------------------------------------------------------------------
    {
      name: "class_members_named_like_keywords",
      code: "class A { get() { return 'g'; } set() { return 's'; } static() { return 'st'; } async() { return 'as'; } of() { return 'of'; } delete() { return 'd'; } class() { return 'c'; } 'str m'() { return 'x'; } 5() { return 'five'; } static static() { return 1; } static get get() { return 2; } } const a = new A(); return [a.get(), a.set(), a.static(), a.async(), a.of(), a.delete(), a.class(), a['str m'](), a[5](), A.static(), A.get].join();",
    },
    {
      name: "class_computed_constructor_is_an_ordinary_method",
      code: "class A { ['constructor']() { return 5; } } class B { 'constructor'() { this.q = 1; } } return [new A().constructor(), new A() instanceof A, new B().q];",
    },
    {
      name: "class_computed_accessor_pair_from_template",
      code: "const k = n => 'p' + n; class A { get [k(1)]() { return this.v + 1; } set [k(1)](v) { this.v = v * 10; } static get [`${k(2)}`]() { return 's'; } } const a = new A(); a.p1 = 4; return [a.p1, A.p2, 'p1' in a, Object.keys(a).join()];",
    },
    {
      name: "class_instance_members_not_enumerable_own_fields_are",
      code: "class A { m() {} get g() { return 1; } f = 2; } class B extends A { constructor() { super(); this.z = 1; } n() {} } const b = new B(); const seen = []; for (const k in b) seen.push(k); return [seen.join(), JSON.stringify(b), { ...b }, 'm' in b, Object.hasOwn(b, 'm'), Object.keys(A.prototype).length];",
    },
    {
      name: "class_prototype_patched_after_instances_exist",
      code: "class A { m() { return 1; } get g() { return 1; } } const a = new A(); const r = [a.m(), a.g]; A.prototype.m = () => 2; A.prototype.n = function () { return this.k; }; a.k = 8; r.push(a.m(), a.n()); delete A.prototype.m; delete A.prototype.g; r.push(typeof a.m, a.g, 'g' in a); return r;",
    },
    {
      name: "class_static_name_length_and_method_names",
      code: "class A { constructor(a, b, c = 1) {} m(x, y) {} } class B { static name = 'custom'; static length = 7; } return [A.name, A.length, A.prototype.m.length, A.prototype.m.name, B.name, B.length, typeof A, new A().constructor === A];",
    },
    {
      name: "registry_pattern_with_static_chaining",
      code: "class R { static reg = {}; static add(c) { this.reg[c.name] = c; return this; } static make(n, ...a) { return new this.reg[n](...a); } } class X { constructor(v) { this.v = v; } } class Y extends X { v2 = this.v * 2; } R.add(X).add(Y); return [Object.keys(R.reg).join(), R.make('Y', 4), R.make('X', 1) instanceof Y];",
    },
    {
      name: "event_emitter_with_logical_assignment_and_apply",
      code: "class Emitter { h = {}; on(e, f) { (this.h[e] ||= []).push(f); return this; } emit(e, ...a) { return (this.h[e] ?? []).map(f => f.apply(this, a)); } } class Counter extends Emitter { v = 3; } const c = new Counter().on('add', function (n) { return this.v += n; }).on('add', n => n * 2); return [c.emit('add', 4), c.emit('add', 1), c.emit('none'), c.v];",
    },
    {
      name: "singleton_and_nested_namespace_construction",
      code: "class S { static inst = null; static get() { return S.inst ??= new S(); } } const ns = { k: { P: class { constructor(v) { this.v = v; } } } }; return [S.get() === S.get(), new ns.k.P(3).v, new ns['k']['P'](4).v, (new S).constructor === S, new (class { y = 2; })().y];",
    },

    // -------------------------------------------------------------------------
    // Prototype chains and constructor functions
    // -------------------------------------------------------------------------
    {
      name: "es5_inheritance_with_prototype_object_replaced",
      code: "function P(n) { this.n = n; } P.prototype.hi = function () { return 'hi ' + this.n; }; function C(n) { P.call(this, n); } C.prototype = Object.create(P.prototype); C.prototype.constructor = C; C.prototype.hi = function () { return P.prototype.hi.call(this) + '!'; }; const c = new C('z'); const seen = []; for (const k in c) seen.push(k); return [c.hi(), c instanceof P, c.constructor === C, Object.keys(c).join(), seen.join()];",
    },
    {
      name: "instanceof_follows_current_prototype_not_the_constructor",
      code: "function F() { this.a = 1; } const old = new F(); F.prototype = { h() { return 2; } }; const neu = new F(); const moved = Object.setPrototypeOf({}, F.prototype); return [old instanceof F, neu instanceof F, moved instanceof F, neu.h(), typeof old.h];",
    },
    {
      name: "constructor_function_return_values_and_missing_new_guard",
      code: "function G() { if (!(this instanceof G)) return new G(); this.a = 1; } function Arr() { return [1, 2]; } function Nul() { this.b = 2; return null; } return [G().a, new G().a, Array.isArray(new Arr()), new Arr() instanceof Arr, new Nul().b, new Nul() instanceof Nul];",
      strict: true,
    },
    {
      name: "instanceof_right_operand_errors",
      code: "const r = []; for (const f of [() => ({}) instanceof {}, () => ({}) instanceof 5, () => ({}) instanceof undefined, () => { function A() {} A.prototype = 5; return ({}) instanceof A; }, () => { function A() {} A.prototype = 5; return 1 instanceof A; }]) try { r.push(f()); } catch (e) { r.push(e.name); } return r;",
    },
    {
      name: "delete_own_property_reveals_inherited_and_is_idempotent",
      code: "const p = { a: 1 }; const o = Object.create(p); o.a = 2; o.b = 3; return [delete o.a, o.a, delete o.a, o.a, delete o.nope, 'a' in o, Object.hasOwn(o, 'a'), Object.keys(o).join(), p.a];",
    },
    {
      name: "read_site_survives_shape_and_prototype_changes",
      code: "const get = o => o.m(); class A { m() { return 'A'; } } class B extends A {} const b = new B(); const r = [get(b)]; B.prototype.m = () => 'Bp'; r.push(get(b)); b.m = () => 'own'; r.push(get(b)); delete b.m; r.push(get(b)); delete B.prototype.m; r.push(get(b)); Object.setPrototypeOf(B.prototype, { m: () => 'np' }); r.push(get(b)); Object.setPrototypeOf(b, null); try { get(b); } catch (e) { r.push(e.name); } return r;",
    },
    {
      name: "read_site_mixes_data_accessor_and_inherited_receivers",
      code: "class P { constructor(t) { this.t = t; } get v() { return this.t; } } class Q extends P { get v() { return super.v * 2; } } const objs = [new P(1), new Q(2), { v: 3 }, Object.create({ v: 4 }), Object.create(new Q(5)), { a: 0, get v() { return 6; } }]; const read = o => o.v; let s = ''; for (let i = 0; i < 18; i++) s += read(objs[(i * 5) % 6]) + ','; return s;",
    },
    {
      name: "write_site_mixes_setter_plain_and_frozen_receivers",
      code: "const set = (o, v) => { o.x = v; }; class A { set x(v) { this.y = v * 2; } } const a = new A(), b = {}, c = Object.freeze({ x: 0 }), r = []; for (const o of [a, b, a, c, b, c]) try { set(o, 3); r.push(JSON.stringify(o)); } catch (e) { r.push(e.name + o.x); } return r;",
      strict: true,
    },
    {
      name: "delete_and_readd_keeps_sibling_instances_apart",
      code: "class A { constructor() { for (let i = 0; i < 5; i++) this['f' + i] = i; } } const a = new A(), b = new A(); delete a.f2; b.f9 = 1; a.f2 = 'late'; delete b.f0; return [Object.entries(a).join(), Object.entries(b).join(), Object.keys(new A()).join()];",
    },
    {
      name: "prototype_cycle_rejected_and_chain_left_intact",
      code: "const a = { n: 'a' }, b = Object.create(a), c = Object.create(b); const r = []; for (const [x, y] of [[a, c], [a, a], [b, c]]) try { Object.setPrototypeOf(x, y); r.push('ok'); } catch (e) { r.push(e.name); } return [r, c.n, Object.getPrototypeOf(a) === Object.prototype];",
    },
    {
      name: "null_prototype_object_accepts_builtin_looking_keys",
      code: "const d = Object.create(null); for (const w of ['b', 'constructor', 'toString', 'valueOf', 'b', 'hasOwnProperty']) d[w] = (d[w] || 0) + 1; return [Object.keys(d).join(), JSON.stringify(d), 'isPrototypeOf' in d, d.nothing];",
    },

    // -------------------------------------------------------------------------
    // Accessors
    // -------------------------------------------------------------------------
    {
      name: "accessor_compound_assignment_call_sequence",
      code: "const log = []; const o = { n: 1, get x() { log.push('get'); return this.n; }, set x(v) { log.push('set' + v); this.n = v; } }; o.x += 2; const post = o.x++; const pre = ++o.x; o.x **= 2; return [post, pre, o.n, log.join()];",
    },
    {
      name: "accessor_logical_assignment_short_circuits_setter",
      code: "const log = []; const mk = v => ({ get x() { log.push('g'); return v; }, set x(n) { log.push('s' + n); } }); const o = mk(null), p = mk(1); o.x ??= 5; o.x &&= 7; o.x ||= 6; p.x ??= 5; p.x ||= 6; p.x &&= 7; return log.join();",
    },
    {
      name: "accessor_getter_only_write_throws_and_setter_only_reads_undefined",
      code: "const r = []; const o = { get x() { return 1; }, set y(v) { this.got = v; } }; class A { get x() { return 2; } } for (const t of [o, new A(), Object.create(o)]) try { t.x = 9; r.push('ok'); } catch (e) { r.push(e.name + t.x); } o.y = 5; return [r, o.y, 'y' in o, o.got, JSON.stringify(o)];",
      strict: true,
    },
    {
      name: "accessor_setter_on_prototype_writes_to_receiver",
      code: "const p = { set v(x) { this._v = x; }, get v() { return this._v; } }; const c = Object.create(p), d = Object.create(c); c.v = 4; d.v = 5; return [c.v, d.v, p.v, Object.keys(c).join(), Object.hasOwn(d, 'v'), Object.hasOwn(d, '_v')];",
    },
    {
      name: "accessor_half_override_hides_parent_half",
      code: "class A { get x() { return this._x ?? 'd'; } set x(v) { this._x = v; } } class G extends A { get x() { return 'G' + super.x; } } class S extends A { set x(v) { this._x = v * 2; } } const g = new G(), s = new S(); let err = 'none'; try { g.x = 1; } catch (e) { err = e.name; } s.x = 4; return [err, g.x, s.x, s._x];",
      strict: true,
    },
    {
      name: "accessor_evaluated_once_per_step_of_optional_chain",
      code: "let calls = 0; const o = { get x() { calls++; return { y: { z: 1 } }; } }; return [o.x.y.z, o?.x?.y?.z, o.x.q?.z.w.e, o.no?.x.y, calls];",
    },
    {
      name: "accessor_self_replacing_lazy_value",
      code: "let n = 0; const o = { get lazy() { delete this.lazy; return this.lazy = ++n; } }; return [o.lazy, o.lazy, n, JSON.stringify(o)];",
    },
    {
      name: "accessor_getter_with_side_effect_evaluation_order",
      code: "const o = { i: 0, get next() { return ++this.i; } }; return [o.next, o.next + o.next * 10, [o.next, o.next].join(), `${o.next}|${o.next}`, o.i];",
    },
    {
      name: "accessor_deleted_as_one_property",
      code: "const o = { get g() { return 1; }, set g(v) { this.s = v; }, b: 2 }; const r = [delete o.g, 'g' in o, o.g]; o.g = 5; return [r, o.g, o.s, Object.keys(o).join()];",
    },

    // -------------------------------------------------------------------------
    // Spread, rest, assign and evaluation order
    // -------------------------------------------------------------------------
    {
      name: "spread_and_assign_run_getters_once_and_assign_runs_setters",
      code: "let n = 0, got = null; const s = { get x() { return ++n; } }; const a = { ...s }, b = { ...s, ...s }; const t = { set x(v) { got = v; } }; const same = Object.assign(t, s) === t; return [a.x, b.x, a.x, n, got, t.x, same];",
    },
    {
      name: "spread_of_primitives_arrays_and_inherited_properties",
      code: "const c = Object.create({ i: 1 }); c.o = 2; return [{ ...c }, { ...'hi' }, { ...[1, 2] }, { ...5 }, { ...true }, { ...null, ...undefined }, { ...'ab', 0: 'z' }];",
    },
    {
      name: "rest_reads_remaining_getters_in_source_order",
      code: "const log = []; const src = { get a() { log.push('a'); return 1; }, get b() { log.push('b'); return 2; }, get c() { log.push('c'); return 3; } }; const { c, a, ...r } = src; return [log.join(), r, c + a];",
    },
    {
      name: "rest_with_computed_key_defaults_and_nesting",
      code: "const o = { a: undefined, b: null, 7: 'x', c: { d: 1, e: 2 } }; const k = 'b'; const { a = 1, [k]: b2 = 2, c: { d, ...ce }, z: { q = 5 } = {}, ...rest } = o; ce.e = 99; return [a, b2, d, ce, q, rest, o.c.e];",
    },
    {
      name: "destructuring_assignment_into_member_targets",
      code: "const o = { list: [] }; let i = 0; ({ x: o.a, y: o['b' + i++], z: o.list[i], ...o.rest } = { x: 1, y: 2, z: 3, w: 4 }); [o.c, o.list[0]] = [5, 6]; return [o.a, o.b0, o.list, o.rest, o.c, i];",
    },
    {
      name: "member_assignment_evaluation_order",
      code: "const log = []; const obj = () => { log.push('obj'); return o; }; const key = () => { log.push('key'); return 'a'; }; const val = () => { log.push('val'); return 1; }; const o = { a: 1 }; obj()[key()] += val(); obj()[key()] = val(); obj()[key()]++; let c = { n: 1 }; const d = c; c.x = c = { n: 2 }; return [log.join(), o.a, c.x, d.x.n];",
    },
    {
      name: "immutable_update_shares_untouched_branches",
      code: "const s = { user: { name: 'a', tags: ['x'] }, cfg: { v: 1 } }; const n = { ...s, user: { ...s.user, tags: [...s.user.tags, 'y'] } }; n.user.name = 'b'; return [s, n, s.cfg === n.cfg, s.user.tags === n.user.tags];",
    },
    {
      name: "group_by_reduce_with_rest_and_computed_spread",
      code: "const rows = [{ n: 'b', v: 2 }, { n: 'a', v: 10 }, { n: 'c', v: 2 }]; const g = rows.reduce((m, { v, ...r }) => ({ ...m, [v]: [...(m[v] || []), r] }), {}); return JSON.stringify(g);",
    },

    // -------------------------------------------------------------------------
    // Property keys and order
    // -------------------------------------------------------------------------
    {
      name: "key_order_integer_boundaries",
      code: "const o = { b: 1, a: 2, '-1': 3, '01': 4, 1: 5, 0: 6, '4294967295': 7, '4294967294': 8, '1.5': 9 }; return [Object.keys(o).join('|'), JSON.stringify(o)];",
    },
    {
      name: "key_order_numbers_converted_to_strings",
      code: "const o = {}; o[-0] = 1; o[1e21] = 2; o[1e-7] = 3; o[0x10] = 4; o[-1] = 5; o[NaN] = 6; o[.5] = 7; o[true] = 8; o[[1, 2]] = 9; o[{}] = 10; return Object.keys(o).join('|');",
    },
    {
      name: "key_order_same_for_every_enumeration_after_churn",
      code: "const o = {}; for (const k of ['z', '10', '9', 'a', '1', 'y']) o[k] = k; delete o.z; delete o['9']; o['9'] = 0; o.z = 1; const f = []; for (const k in o) f.push(k); return [f.join(), Object.keys(o).join(), Object.entries(o).map(e => e[0]).join(), Object.keys({ ...o }).join(), JSON.stringify(o)];",
    },
    {
      name: "key_order_large_dictionary_with_deletions",
      code: "const d = {}; for (let i = 0; i < 200; i++) d['k' + i] = i; for (let i = 0; i < 200; i += 2) delete d['k' + i]; for (let i = 0; i < 200; i += 4) d['k' + i] = -i; const k = Object.keys(d); return [k.length, k[0], k[99], k[100], k[149], d.k4, 'k2' in d, Object.values(d).reduce((a, b) => a + b)];",
    },
    {
      name: "for_in_walks_prototypes_and_skips_shadowed_keys",
      code: "const p = { a: 1, 5: 1, b: 2 }; const c = Object.create(p); c.c = 3; c[7] = 1; c.a = undefined; const g = Object.create(c); g.z = 1; g[1] = 0; const r = []; for (const k in g) r.push(k); return [r.join(), Object.keys(g).join()];",
    },
    {
      name: "for_in_targets_break_continue_and_per_iteration_binding",
      code: "const fs = [], slot = { p: null }; for (const k in { a: 1, b: 2 }) fs.push(() => k); for (slot.p in { x: 1, y: 2 }); let q; for (q in { m: 1, n: 2, o: 3 }) { if (q === 'm') continue; break; } const none = []; for (const k in null) none.push(k); for (const k in 7) none.push(k); for (const k in 'ab') none.push(k); return [fs.map(f => f()).join(), slot.p, q, none.join()];",
    },
    {
      name: "for_in_does_not_visit_keys_added_during_loop",
      code: "const o = { a: 1, b: 2 }; const r = []; for (const k in o) { r.push(k); o['n' + r.length] = 1; } return [r.join(), Object.keys(o).join()];",
    },
    {
      name: "for_of_plain_object_is_a_type_error",
      code: "const r = []; for (const v of [{ a: 1 }, 5, null, { length: 1, 0: 'x' }]) try { for (const x of v) r.push(x); r.push('ok'); } catch (e) { r.push(e.name); } return r;",
    },
    {
      name: "functions_and_arrays_carry_extra_properties",
      code: "const f = function () {}; f.a = 1; f.b = 2; const a = [3, 1]; a.sum = function () { return this[0] + this[1]; }; const seen = []; for (const k in a) seen.push(k); return [Object.entries(f).join(), { ...f }, delete f.a, 'a' in f, JSON.stringify({ f }), a.sum(), a.length, seen.join(), JSON.stringify(a), 'sum' in a, 2 in a];",
    },

    // -------------------------------------------------------------------------
    // freeze
    // -------------------------------------------------------------------------
    {
      name: "freeze_rejects_every_kind_of_write",
      code: "const o = Object.freeze({ a: 1 }); const r = []; for (const f of [() => { o.a++; }, () => { o.a += 1; }, () => { o.a ??= 2; }, () => { o.b ??= 2; }, () => { o.a &&= 2; }, () => { ({ a: o.a } = { a: 1 }); }, () => { o['a'] = 1; }, () => { delete o.a; }, () => { delete o.zz; }, () => Object.assign(o, { a: 2 }), () => Object.assign(o, {})]) try { f(); r.push('ok'); } catch (e) { r.push(e.name); } return [r.join(), o];",
      strict: true,
    },
    {
      name: "freeze_array_rejects_mutators",
      code: "const a = Object.freeze([3, 1, 2]); const r = []; for (const f of [() => a.push(1), () => { a[0] = 9; }, () => { a.length = 0; }, () => a.sort(), () => a.pop(), () => a.reverse(), () => a.splice(0, 1), () => a.fill(0), () => { a[7] = 1; }, () => { delete a[0]; }, () => [...a].sort()]) try { f(); r.push('ok'); } catch (e) { r.push(e.name); } return [r.join(), a, a.map(x => x + 1), Object.isFrozen(a), Object.isFrozen(a.slice())];",
      strict: true,
    },
    {
      name: "freeze_is_shallow_and_copy_is_mutable",
      code: "const deep = o => { Object.values(o).forEach(v => typeof v === 'object' && v !== null && deep(v)); return Object.freeze(o); }; const s = Object.freeze({ n: { v: 1 } }); s.n.v = 2; const c = { ...s }; c.n = 0; const d = deep({ a: { b: [1, { c: 2 }] } }); const r = []; for (const f of [() => d.a.b.push(1), () => { d.a.b[1].c = 3; }, () => { d.a.z = 1; }]) try { f(); r.push('ok'); } catch (e) { r.push(e.name); } return [s, c, Object.isFrozen(c), r, d];",
      strict: true,
    },
    {
      name: "freeze_keeps_accessors_live_and_covers_classes",
      code: "let hit = 0; const f = Object.freeze({ set s(v) { hit = v; }, get g() { return hit + 1; } }); f.s = 4; class A { static x = 1; } Object.freeze(A); let e1 = 'none'; try { A.x = 2; } catch (e) { e1 = e.name; } const p = { a: 1 }; const c = Object.freeze(Object.create(p)); p.a = 2; return [hit, f.g, e1, A.x, c.a, Object.isFrozen(p), [1, 'a', null].map(Object.isFrozen)];",
      strict: true,
    },

    // -------------------------------------------------------------------------
    // JSON hooks
    // -------------------------------------------------------------------------
    {
      name: "json_replacer_call_sequence_and_holder",
      code: "const log = []; const s = JSON.stringify({ a: [1, { b: 2 }], c: 'x' }, function (k, v) { log.push(k + ':' + typeof k + ':' + (Array.isArray(this) ? 'arr' : Object.keys(this).join('+'))); return v; }); return [s, log.join(' ')];",
    },
    {
      name: "json_replacer_replaces_root_then_visits_new_keys",
      code: "return [JSON.stringify({ a: 1 }, (k, v) => k === '' ? { z: v, y: [v] } : k === 'z' ? 'got' : v), JSON.stringify({ u: undefined, f() {}, i: -Infinity }, (k, v) => typeof v === 'function' ? 'fn:' + v.name : v === undefined ? 'undef' : v), JSON.stringify([1, 2], (k, v) => k === '0' ? undefined : v)];",
    },
    {
      name: "json_replacer_deletes_and_adds_on_live_object",
      code: "const o = { a: 1, b: 2, c: 3 }; const s = JSON.stringify(o, function (k, v) { if (k === 'a') { delete this.b; this.d = 4; } return v; }); return [s, Object.keys(o).join()];",
    },
    {
      name: "json_allowlist_order_applies_at_every_level",
      code: "return [JSON.stringify({ a: 1, b: { c: 2, d: [1, { a: 9, c: 3 }] }, c: 4 }, ['c', 'b', 'a']), JSON.stringify({ a: 1, 1: 2, b: 3 }, [1, 'a', 'a', {}]), JSON.stringify([{ a: 1, b: 2 }, { b: 3, a: 4 }], ['b', 'a'], ' ')];",
    },
    {
      name: "json_tojson_key_argument_inheritance_and_single_application",
      code: "const p = { toJSON(k) { return typeof k + '=' + k; } }; return JSON.stringify({ a: p, b: [p, Object.create(p)], c: { toJSON() { return { toJSON() { return 'no'; }, k: 1 }; } }, d: { toJSON() { return undefined; } }, e: { x: 1, toJSON: 5 } });",
    },
    {
      name: "json_tojson_runs_before_replacer_holder_keeps_original",
      code: "return [JSON.stringify({ d: new Date(0) }, (k, v) => k === 'd' ? typeof v : v), JSON.stringify({ d: new Date(0) }, function (k, v) { return k === 'd' ? this[k] instanceof Date : v; }), JSON.stringify({ a: 1, b: 2 }, (k, v) => k === 'a' ? new Map([[1, 2]]) : k === 'b' ? { x: new Date(0) } : v)];",
    },
    {
      name: "json_class_instances_use_inherited_tojson_and_getters",
      code: "class P { constructor() { this.a = 1; } get g() { return this.a + 4; } toJSON() { return { ...this, g: this.g }; } } class Q extends P { b = 2; get g() { return super.g * 2; } } class Plain extends Q { toJSON() { const { g, ...r } = super.toJSON(); return r; } } return JSON.stringify([new P(), new Q(), new Plain()]);",
    },
    {
      name: "json_indent_clamping_and_empty_containers",
      code: "return [JSON.stringify([[], {}, [[]], { a: {} }], null, 2), JSON.stringify({ a: [1] }, null, '--'), JSON.stringify([1], null, 20), JSON.stringify([1], null, 'abcdefghijklmnop'), JSON.stringify([1], null, 1.9), JSON.stringify([1], null, -1), JSON.stringify({ a: undefined }, null, 2)];",
    },
    {
      name: "json_cycles_versus_shared_references",
      code: "const s = { v: 1 }; const a = []; a.push({ a }); const o = { p: { q: {} } }; o.p.q.back = o.p; const r = [JSON.stringify({ a: s, b: s, c: [s, s] })]; for (const v of [a, o]) try { JSON.stringify(v); r.push('ok'); } catch (e) { r.push(e.name); } return [...r, JSON.stringify(s)];",
    },
    {
      name: "json_exception_from_getter_and_hooks_propagates_then_recovers",
      code: "const boom = m => { throw new RangeError(m); }; const o = { a: 1, get b() { return boom('g'); } }; const r = []; for (const f of [() => JSON.stringify([o]), () => JSON.stringify({ toJSON() { boom('t'); } }), () => JSON.stringify([1], () => boom('r')), () => JSON.parse('[1]', () => boom('v'))]) try { r.push(f()); } catch (e) { r.push(e.name + e.message); } return [...r, JSON.stringify([{ ok: 1 }])];",
    },
    {
      name: "json_reviver_call_sequence_is_post_order",
      code: "const log = []; const r = JSON.parse('{\"b\":1,\"a\":[1,{\"b\":2}],\"1\":\"x\"}', function (k, v) { log.push(k + ':' + (Array.isArray(this) ? 'arr' : Object.keys(this).join('+'))); return typeof v === 'number' ? v + 1 : v; }); return [r, log.join(' ')];",
    },
    {
      name: "json_reviver_deletes_mutates_and_builds_instances",
      code: "class Pt { constructor(x) { this.x = x; } dbl() { return this.x * 2; } } const a = JSON.parse('{\"a\":1,\"b\":[1,2,3],\"c\":{\"d\":1}}', (k, v) => k === 'a' || k === '1' || k === 'd' ? undefined : v); const b = JSON.parse('{\"a\":1,\"b\":2}', function (k, v) { if (k === 'a') this.b = 99; return v; }); const c = JSON.parse('[{\"$pt\":4},{\"$at\":0}]', (k, v) => v && v.$pt ? new Pt(v.$pt) : v && v.$at === 0 ? new Date(v.$at) : v); return ['a' in a, a.b.length, a.b[1], a.c, b, c[0].dbl(), c[1].toISOString()];",
    },
    {
      name: "json_parse_own_proto_key_duplicates_and_order",
      code: "const o = JSON.parse('{\"__proto__\":{\"x\":1},\"a\":2,\"a\":3,\"2\":0,\"1\":0}'); return [Object.keys(o).join(), o.x, o.a, Object.getPrototypeOf(o) === Object.prototype, JSON.stringify(o)];",
    },
    {
      name: "json_parse_rejects_near_json",
      code: "const bad = ['', '{', '[1,]', '{\"a\":1,}', \"{'a':1}\", '01', '1.', '.5', '+1', '-', '\"\\n\"', '\"\\\\x\"', 'nul', '[1 2]', '{\"a\" 1}', 'undefined', 'NaN', '\"\\\\u12\"', '1 2', '\\u00a01', '1e', '1e+', '{\"a\":}', '{1:2}', '//x\\n1', '{\"a\":1}}', '[}']; const good = [' \\t\\n\\r1 ', '-0', '1E5', '1e-2', '\"\\\\u0041\\\\/\"', '\"\\\\ud83d\\\\ude00\"', '123456789012345678901234567890', '1e400']; return [bad.map(s => { try { JSON.parse(s); return 'accepted ' + s; } catch (e) { return e.name; } }), good.map(s => JSON.parse(s))];",
    },

    // -------------------------------------------------------------------------
    // Coercion and equality
    // -------------------------------------------------------------------------
    {
      name: "toprimitive_hint_order_per_operator",
      code: "const o = { valueOf() { return 3; }, toString() { return 's'; } }; const t = { toString() { return '7'; } }; return [o + 1, `${o}`, o * 2, o > 2, o == '3', o == 3, String(o), [o] + '', { s: 1 }[o], o + '', t * 2, t + 1, -t, t - 1, t ** 2, t == 7, t < 8, '7' == t];",
    },
    {
      name: "toprimitive_falls_back_and_throws",
      code: "const both = { valueOf() { return {}; }, toString() { return []; } }; const back = { valueOf() { return {}; }, toString() { return 'ts'; } }; const r = [back + 1, `${back}`, back == 'ts']; for (const f of [() => both + 1, () => `${both}`, () => both * 1, () => both == 1, () => String(both), () => both < 1]) try { r.push(f()); } catch (e) { r.push(e.name); } return r;",
    },
    {
      name: "toprimitive_exceptions_and_left_to_right_order",
      code: "const log = []; const m = (n, v) => ({ valueOf() { log.push(n); return v; } }); m('a', 1) < m('b', 2); m('c', 1) > m('d', 2); m('e', 1) <= m('f', 2); m('g', 1) + m('h', 2); m('i', 1) == m('j', 1); const bad = { valueOf() { throw new RangeError('v'); } }; const r = []; for (const f of [() => bad + 1, () => -bad, () => bad < 1, () => bad == 1, () => { let q = bad; q++; }, () => !bad, () => bad === 1, () => `${bad}`]) try { f(); r.push('ok'); } catch (e) { r.push(e.name); } return [log.join(''), r.join()];",
    },
    {
      name: "toprimitive_result_replaces_variable_in_updates",
      code: "let a = { valueOf() { return 5; } }, b = { valueOf() { return '5'; } }, c = { n: { valueOf() { return 1; } } }; const old = b++; a += 1; const cOld = c.n++; return [a, old, typeof old, b, cOld, typeof cOld, c.n];",
    },
    {
      name: "object_equality_is_identity_but_relational_coerces",
      code: "const a = { valueOf() { return 1; } }, b = { valueOf() { return 1; } }, n = { valueOf() { return NaN; } }; return [a == b, a <= b, a >= b, a < b, n == n, n <= n, Object.is(n, n), {} == '[object Object]', {} == null, [null] == 0, [[]] == 0, [1, 2] == '1,2', [2] > 1, [1, 2] < [1, 3], new Date(5) < new Date(6), new Date(6) - new Date(5), typeof (new Date(0) + 1)];",
    },
    {
      name: "value_object_works_in_sort_reduce_and_templates",
      code: "class Money { constructor(c) { this.c = c; } valueOf() { return this.c; } toString() { return '$' + (this.c / 100).toFixed(2); } toJSON() { return [this.c]; } } const l = [new Money(300), new Money(150), new Money(275)]; return [l.reduce((s, m) => s + m, 0), l.slice().sort((a, b) => a - b).join(' '), `${l[0]}`, l[0] > l[1], JSON.stringify({ l }), l.map(Number).join()];",
    },
    {
      name: "objects_as_keys_use_tostring",
      code: "let n = 0; const k = { toString() { n++; return 'a'; } }; const o = { a: 1 }; o[k] += 1; o[k]++; n = 0; const viaRead = o[k]; const bag = { [k]: 'computed', [[1, 2]]: 'arr', [null]: 'nul' }; return [viaRead, Object.keys(bag).join('|'), bag[k], Object.hasOwn(bag, k), n];",
    },
    {
      name: "tostring_method_used_by_string_builtins",
      code: "const o = { toString() { return 'b'; } }; return [['c', o, 'a'].sort().join(), 'xby'.split(o).length, 'abc'.includes(o), 'abc'.indexOf(o), `${[o, [o]]}`, 'x'.padEnd(3, o), 'abc'.replace(o, '-'), encodeURIComponent({ toString() { return 'a b'; } }), [1, 2].join(o), parseInt({ toString() { return '12px'; } }), Number({ valueOf() { return '7'; } }), new Error(o).message];",
    },
    {
      name: "builtin_object_tags",
      code: "const tag = v => Object.prototype.toString.call(v).slice(8, -1); class A {} return [null, undefined, 1, '', true, () => 1, A, new A(), new (class extends Error {})(), new Date(0), /a/, [], new Map(), new Set(), Promise.resolve(), Object.create(null)].map(tag).join();",
    },

    // -------------------------------------------------------------------------
    // Errors
    // -------------------------------------------------------------------------
    {
      name: "error_constructors_prototypes_and_string_forms",
      code: "const r = []; for (const C of [Error, TypeError, RangeError, SyntaxError, ReferenceError, URIError]) { const e = new C('m'), f = C('n'); r.push([C.name, String(e), f instanceof C, e.constructor === C, Object.getPrototypeOf(C.prototype) === (C === Error ? Object.prototype : Error.prototype), C.prototype.name, C.prototype.message === '', Object.keys(e).length].join('|')); } return r;",
    },
    {
      name: "error_message_coercion_and_own_property_rules",
      code: "const f = new Error('m'); f.name = ''; const g = new Error('m'); g.name = undefined; const h = new Error(undefined), i = new Error(null), j = new Error({ toString() { return 'obj'; } }); const gone = new RangeError('x', { cause: 0 }); const c = gone.cause; delete gone.message; return [String(new Error('')), String(f), String(g), String(h), String(i), String(j), Object.hasOwn(h, 'message'), Object.hasOwn(i, 'message'), c, String(gone), 'cause' in new Error('m', {}), 'cause' in new Error('m', { cause: undefined })];",
    },
    {
      name: "error_subclass_with_fields_getter_cause_and_tojson",
      code: "class HttpError extends Error { retry = 0; constructor(s, m, o) { super(m, o); this.status = s; this.name = 'HttpError'; } get isClient() { return this.status >= 400 && this.status < 500; } toJSON() { return { n: this.name, s: this.status, m: this.message, c: this.cause?.message }; } } class NotFound extends HttpError { constructor(w, o) { super(404, w + ' not found', o); } } const e = new NotFound('x', { cause: new TypeError('inner') }); return [JSON.stringify({ e }), e.isClient, `${e}`, e.cause instanceof TypeError, e instanceof HttpError, e instanceof TypeError, Object.keys(e).join()];",
    },
    {
      name: "error_subclass_name_defaults_and_overridden_tostring",
      code: "class A extends TypeError {} class B extends Error { toString() { return super.toString() + '!'; } } class C extends Error {} C.prototype.name = 'Cee'; class D extends Error { constructor(m) { super(m); this.name = this.constructor.name; } } class E extends D {} return [new A('q').name, String(new A('q')), new A('q').constructor.name, String(new B('q')), new B('q') + '', String(new C('q')), String(new E('q'))];",
    },
    {
      name: "engine_errors_are_ordinary_instances",
      code: "const r = []; for (const f of [() => null.x, () => nope.y, () => (void 0)(), () => new Array(-1), () => decodeURIComponent('%'), () => JSON.parse('{'), () => 'a'.repeat(-1), () => (1).toFixed(101), () => { const q = 1; q = 2; }, () => ({}).f(), () => { const { a } = null; }]) try { f(); r.push('ok'); } catch (e) { r.push(e.constructor.name + (e instanceof Error) + (Object.getPrototypeOf(e) === e.constructor.prototype) + Object.keys(e).length + (e.message.length > 0)); } return r;",
    },
    {
      name: "thrown_values_keep_identity_and_destructure_in_catch",
      code: "const marker = { a: 1 }; const r = []; for (const v of [1, 's', null, undefined, marker]) try { throw v; } catch (e) { r.push(e === v); } try { throw new RangeError('deep', { cause: marker }); } catch ({ name, message, cause: { a } }) { r.push(name, message, a); } return r;",
    },

    // -------------------------------------------------------------------------
    // Collection of garbage while hooks run
    // -------------------------------------------------------------------------
    {
      name: "gc_pressure_inside_getters_during_spread_and_stringify",
      code: "const junk = () => { let z; for (let i = 0; i < 2000; i++) z = { i, s: 'x' + i }; return z.i; }; const mk = () => ({ get a() { junk(); return { v: ['a', junk()] }; }, get b() { junk(); return { w: 'b' + junk() }; }, c: { d: [1, { e: 'f' + 1 }] } }); const out = new Set(); for (let i = 0; i < 8; i++) { const { a, ...rest } = { ...mk() }; out.add(JSON.stringify([a, rest])); } return [...out];",
    },
    {
      name: "gc_pressure_inside_field_initialisers_and_super_arguments",
      code: "const junk = () => { let z; for (let i = 0; i < 2500; i++) z = { i, s: 'x' + i }; return z.i; }; class A { x = ['a' + junk()]; constructor(...a) { junk(); this.args = a.map(v => v + junk()); } } class B extends A { y = { z: 'b' + junk() }; constructor(p) { super({ toString() { junk(); return 'p' + p; } }, 'q' + junk()); junk(); } } const l = []; for (let i = 0; i < 5; i++) l.push(new B(i)); junk(); return l;",
    },
    {
      name: "gc_pressure_inside_reviver_and_replacer",
      code: "const junk = () => { let z; for (let i = 0; i < 1500; i++) z = { i, s: 'x' + i }; return z.i; }; const src = { a: { b: ['q' + 1, { c: 1 }] }, d: ['z' + 2] }; const out = []; for (let i = 0; i < 6; i++) out.push(JSON.stringify(JSON.parse(JSON.stringify(src), (k, v) => { junk(); return typeof v === 'string' ? v + '!' + i : v; }), (k, v) => { junk(); return Array.isArray(v) ? [...v, 'n' + i] : v; })); return out;",
    },
    {
      name: "frozen_linked_nodes_survive_collection",
      code: "class N { constructor(v, p) { this.v = v; this.p = p; Object.freeze(this); } } let h = null; for (let i = 0; i < 4000; i++) h = new N('n' + i, i % 700 === 0 ? null : h); let c = 0, last = null, order = true; for (let n = h; n; n = n.p) { c++; if (last !== null && +n.v.slice(1) !== last - 1) order = false; last = +n.v.slice(1); } return [h.v, c, last, order];",
    },

    // -------------------------------------------------------------------------
    // Async methods
    // -------------------------------------------------------------------------
    {
      name: "async_super_methods_statics_and_promise_getters",
      async: true,
      code: "class A { async v() { return 'A'; } static async s(x) { await null; return x + 1; } get p() { return Promise.resolve(5); } } class B extends A { async v() { const a = await super.v(); return a + 'B'; } static async s(x) { return (await super.s(x)) * 2; } async all() { return Promise.all([1, 2].map(async n => n + (await super.v()))); } async g() { return (await super.p) + 1; } } const b = new B(); return [await b.v(), await B.s(3), await b.all(), await b.g()];",
    },
    {
      name: "async_field_initialiser_sees_fields_set_later",
      async: true,
      code: "class F { x = (async () => { const before = this.k; await null; return [before, this.k]; })(); k = 3; } const o = { async m() { await null; return this === o; }, async ['c' + 1]() { return 2; } }; return [await new F().x, await o.m(), await o.c1()];",
    },
    {
      name: "async_custom_error_and_class_thenable",
      async: true,
      code: "class E extends Error { constructor(c) { super('m' + c); this.c = c; } } class Later { constructor(v) { this.v = v; } then(ok) { ok(this.v * 2); } } const r = [await new Later(4)]; try { await (async () => { throw new E(3); })(); } catch (e) { r.push(e instanceof E, e.c, e.message); } return r;",
    },
    {
      name: "await_reads_accessor_then",
      async: true,
      code: "return [await { get then() { return ok => ok(5); } }].map(v => typeof v === 'object' ? 'not unwrapped' : v);",
    },
    {
      name: "then_getter_runs_once_and_rejects_when_it_throws",
      async: true,
      code: "let n = 0; const o = (t) => ({ get then() { n++; if (t === 'bad') throw new Error('bad'); return t; }, a: 1 }); const r = [(await o(undefined)).a, await Promise.all([o(ok => ok(2))]), await (async () => o(ok => ok(3)))(), await new Promise(ok => ok(o(ok2 => ok2(4))))]; try { await (async () => o('bad'))(); } catch (e) { r.push(e.message); } r.push(await new Promise(ok => { ok({ get then() { ok('late'); return undefined; }, a: 5 }); }).then(x => x.a)); return [r, n];",
    },
    {
      name: "promise_constructor_requires_a_function",
      code: "return [undefined, null, 1, 's', {}, []].map(x => { try { new Promise(x); return 'made'; } catch (e) { return e.name; } });",
    },
    {
      name: "promise_executor_throw_after_resolve_is_ignored",
      async: true,
      code: "return [await new Promise(ok => { ok(Promise.resolve(1)); throw new Error('late'); }), await new Promise(ok => { ok(new Promise(r => Promise.resolve().then(() => r(2)))); throw new Error('late'); })];",
    },
    {
      name: "finally_waits_for_its_callback_and_keeps_the_outcome",
      async: true,
      code: "const out = []; const p = f => f.then(v => out.push(['ok', v]), e => out.push(['no', e.message ?? e])); const later = v => new Promise(r => Promise.resolve().then(() => { out.push('later'); r(v); })); await p(Promise.resolve(1).finally(() => later(2))); await p(Promise.reject(3).finally(() => later(4))); await p(Promise.resolve([5]).finally([6, 7])); await p(Promise.resolve(8).finally(() => Promise.reject(new Error('b')))); await p(Promise.reject(9).finally(() => { throw new Error('c'); })); await p(Promise.resolve(10).finally(() => ({ then(ok, no) { no(11); } }))); out.push((await Promise.resolve(() => 12).finally(() => 0))()); return out;",
    },
    {
      name: "promise_jobs_keep_their_values_through_collection",
      async: true,
      code: "const junk = () => { let z; for (let i = 0; i < 40000; i++) z = [{ i, s: 'x' + i }]; return z; }; let bad = 0, n = 0; const loop = () => { if (n++ >= 200) return 'done'; return Promise.resolve({ t: 'v' + n }).finally(() => { if (n % 40 === 0) junk(); }).then(v => { if (v.t !== 'v' + n) bad++; }).then(loop); }; return [await loop(), bad];",
    },

    // =========================================================================
    // Reported bugs. baseline.json lists the ones that are still open.
    // =========================================================================

    // The superclass and the class itself are looked up by name each time, not bound when the class is created
    {
      name: "super_after_parent_variable_is_reassigned",
      code: "let Base = class { constructor() { this.k = 1; } m() { return 'base'; } }; class D extends Base { m() { return super.m() + 'D'; } } Base = class { constructor() { this.k = 2; } m() { return 'other'; } }; return [new D().k, new D().m()];",
    },
    {
      name: "super_with_local_named_like_the_parent",
      code: "class A { constructor(x) { this.x = x; } m(x) { return 'A' + x; } } class B extends A { constructor(A) { super(A); } m(A) { return super.m(A) + 'B'; } } const b = new B(3); return [b.x, b.m(1)];",
    },
    {
      name: "fields_with_constructor_parameter_named_like_the_class",
      code: "class A { x = 1; constructor(A) { this.n = A; } } return new A(5);",
    },
    {
      name: "fields_after_class_variable_is_reassigned",
      code: "class A { x = 1; } const B = A; A = null; return new B().x;",
    },
    {
      name: "super_after_home_prototype_is_changed",
      code: "class A { hi() { return 'A'; } } class C { hi() { return 'C'; } } class B extends A { hi() { return super.hi() + 'B'; } } const b = new B(); Object.setPrototypeOf(B.prototype, C.prototype); return b.hi();",
    },
    {
      name: "super_method_from_getter_has_wrong_this",
      code: "class A { get h() { const t = this.t; return () => t; } } class B extends A { t = 'inst'; r() { return super.h(); } } return new B().r();",
    },
    {
      name: "super_computed_member",
      code: "class A { m() { return 'A' + this.t; } } class B extends A { t = 1; go(k) { return super[k](); } } return new B().go('m');",
    },
    {
      name: "super_optional_call",
      code: "class A { on() { return 'A'; } } class B extends A { on() { return [super.on?.(), super.off?.()]; } } return new B().on();",
    },
    {
      name: "super_property_increment",
      code: "class A { get n() { return this._n ?? 1; } set n(v) { this._n = v; } } class B extends A { r() { super.n++; return this._n; } } return new B().r();",
    },
    {
      name: "super_in_object_literal_method",
      code: "const p = { hi() { return 'p' + this.n; } }; const o = { __proto__: p, n: 1, hi() { return super.hi() + 'o'; } }; return o.hi();",
    },
    {
      name: "super_in_class_without_extends",
      code: "class A { toString() { return 'A:' + super.toString(); } } return String(new A());",
    },

    // extends
    {
      name: "extends_member_expression",
      code: "const ns = { Base: class { m() { return 1; } } }; class A extends ns.Base {} return new A().m();",
    },
    {
      name: "extends_call_expression",
      code: "const mix = B => class extends B { x() { return 'x' + this.y(); } }; class Base { y() { return 'y'; } } class A extends mix(Base) {} return new A().x();",
    },
    {
      name: "extends_null",
      code: "class B extends null { static s() { return 1; } } return [B.s(), Object.getPrototypeOf(B.prototype)];",
    },
    {
      name: "extends_map",
      code: "class Dict extends Map { getOr(k, d) { return this.has(k) ? this.get(k) : d; } } const m = new Dict([['a', 1]]); return [m.getOr('a', 0), m.getOr('b', 7), m instanceof Map, m.size];",
    },
    {
      name: "extends_array",
      code: "class Stack extends Array { peek() { return this[this.length - 1]; } } const s = new Stack(); s.push(1, 2); return [s.peek(), s.length, Array.isArray(s), s instanceof Stack];",
    },
    {
      name: "base_constructor_returning_object",
      code: "class A { constructor() { return { z: 1 }; } } class B extends A { y = 2; constructor() { super(); this.x = 3; } } const b = new B(); return [b, b instanceof B];",
    },

    // Members are assigned instead of defined, so inherited and earlier accessors get in the way
    {
      name: "field_overrides_inherited_getter",
      code: "class A { get kind() { return 'a'; } } class B extends A { kind = 'b'; } return new B().kind;",
    },
    {
      name: "field_must_not_call_inherited_setter",
      code: "class A { set v(x) { this.got = x; } } class B extends A { v = 5; } const b = new B(); return [b.v, b.got, Object.keys(b).join()];",
    },
    {
      name: "method_overrides_inherited_getter",
      code: "class A { get g() { return 1; } } class B extends A { g() { return 2; } } return new B().g();",
    },
    {
      name: "method_must_not_call_inherited_setter",
      code: "class A { set s(v) { this.leak = typeof v; } } class B extends A { s() { return 'm'; } } return [typeof new B().s, B.prototype.leak];",
    },
    {
      name: "static_field_overrides_inherited_static_getter",
      code: "class A { static get id() { return 'a'; } } class B extends A { static id = 'b'; } return B.id;",
    },
    {
      name: "fields_are_defined_before_later_ones_and_shadow_methods",
      code: "class A { m() { return 1; } m = 2; n = this.m + 1; static s = 1; static t = this.s + 1; } const a = new A(); return [a.m, a.n, A.t, Object.keys(a)];",
    },
    {
      name: "getter_replaces_earlier_data_property_in_literal",
      code: "const defaults = { a: 1 }; const x = { a: 1, get a() { return 2; } }; const y = { ...defaults, get a() { return 3; } }; const z = { get a() { return 4; }, b: 0, a: 5 }; return [x.a, y.a, z.a, Object.keys(z).join()];",
    },
    {
      name: "getter_replaces_earlier_method_in_class",
      code: "class A { g() { return 2; } get g() { return 1; } } return typeof new A().g;",
    },
    {
      name: "spread_defines_over_earlier_accessor_in_literal",
      code: "let hit = 0; const src = { a: 5 }; const s = { set a(v) { hit++; }, ...src }; const g = { get a() { return 1; }, ...src }; return [s.a, hit, g.a];",
      strict: true,
    },
    {
      name: "literal_property_defines_over_getter_of_proto",
      code: "const p = { get g() { return 1; } }; const o = { __proto__: p, g: 4 }; return [o.g, Object.hasOwn(o, 'g')];",
      strict: true,
    },

    // Enumeration
    {
      name: "static_methods_are_not_enumerable",
      code: "class A { static f() {} static get g() { return 1; } static x = 1; } return [Object.keys(A).join(), JSON.stringify({ ...A })];",
    },
    {
      name: "numeric_accessor_and_method_keys_sort_first",
      code: "const o = { b: 1, get 5() { return 5; }, 7() {}, 2: 0 }; return [Object.keys(o).join(), Object.keys({ x: 0, get 3() { return 1; } }).join()];",
    },
    {
      name: "exponent_and_leading_dot_literal_keys",
      code: "return Object.keys({ 1e3: 1, .5: 2, 0x10: 3 }).join();",
    },
    {
      name: "property_assigned_to_class_prototype_is_enumerable",
      code: "class A {} Object.assign(A.prototype, { hi() { return 'hi'; } }); const r = []; for (const k in new A()) r.push(k); return [r.join(), Object.keys(A.prototype).join()];",
    },
    {
      name: "error_message_or_cause_assigned_later_is_enumerable",
      code: "class E extends Error { constructor(c) { super(); this.message = 'late'; this.cause = c; } } return JSON.stringify(new E(1));",
    },
    {
      name: "for_in_over_class_visits_inherited_statics",
      code: "class A { static x = 1; } class B extends A { static y = 2; } const r = []; for (const k in B) r.push(k); return r.join();",
    },
    {
      name: "property_is_enumerable_ignores_attributes",
      code: "class A { m() {} } return [A.prototype.propertyIsEnumerable('m'), new Error('x').propertyIsEnumerable('message'), [1].propertyIsEnumerable('length'), [1].propertyIsEnumerable(0)];",
    },

    // Object.prototype methods and accessors
    {
      name: "has_own_property_on_functions_and_classes",
      code: "class A { static x = 1; } const f = () => 1; f.a = 1; return [A.hasOwnProperty('x'), A.hasOwnProperty('y'), f.hasOwnProperty('a')];",
    },
    {
      name: "is_prototype_of_on_classes",
      code: "class A {} class B extends A {} return [A.isPrototypeOf(B), B.isPrototypeOf(A)];",
    },
    {
      name: "object_prototype_is_prototype_of",
      code: "return [Object.prototype.isPrototypeOf({}), Object.prototype.isPrototypeOf(Object.create(null))];",
    },
    {
      name: "proto_getter_on_plain_objects",
      code: "const o = { a: 1 }; return [o.__proto__ === Object.prototype, [].__proto__ === Array.prototype, o.__proto__ === null];",
    },
    {
      name: "proto_assignment_of_primitive_is_ignored",
      code: "const o = { a: 1 }; o.__proto__ = 5; const g = {}; for (const w of ['x', '__proto__', 'x']) g[w] = (g[w] || 0) + 1; return [Object.keys(o).join(), Object.keys(g).join(), g.x];",
    },
    {
      name: "spread_copies_own_proto_key_as_data",
      code: "const o = { ...JSON.parse('{\"__proto__\":{\"admin\":true},\"a\":2}') }; const { a, ...rest } = JSON.parse('{\"__proto__\":{\"admin\":true},\"a\":2}'); return [Object.keys(o).join(), o.admin, Object.getPrototypeOf(o) === Object.prototype, rest.admin, Object.keys(rest).join()];",
    },
    {
      name: "computed_and_shorthand_proto_are_own_properties",
      code: "const __proto__ = { w: 1 }; const a = { __proto__ }, b = { ['__proto__']: { w: 2 } }; return [Object.keys(a).join(), a.w, Object.keys(b).join(), b.w];",
    },
    {
      name: "proto_key_of_json_stays_data",
      code: "const o = JSON.parse('{\"__proto__\":{\"x\":1},\"y\":2}'); const { ['__proto__']: p, ...rest } = o; const again = Object.fromEntries(Object.entries(o)); const spread = { a: 1, ...o, b: 2 }; return [o.x, p, rest, again.x, Object.keys(again), spread.x, Object.keys(spread), JSON.stringify(spread)];",
    },
    {
      name: "proto_method_and_getter_in_literal_are_own",
      code: "const m = { __proto__() { return 1; } }, g = { get __proto__() { return 7; } }, s = { '__proto__': { x: 1 } }; return [Object.keys(m), m.__proto__(), Object.keys(g), g.__proto__, Object.keys(s), s.x];",
    },
    {
      name: "set_prototype_of_frozen_object_throws",
      code: "const o = Object.freeze({ a: 1 }); try { Object.setPrototypeOf(o, { hacked: 1 }); } catch (e) { return [e.name, o.hacked]; } return ['no throw', o.hacked];",
    },
    {
      name: "write_through_frozen_prototype_throws",
      code: "const base = Object.freeze({ a: 1 }); const c = Object.create(base); let err = 'none'; try { c.a = 2; } catch (e) { err = e.name; } return [err, c.a, Object.keys(c).join()];",
      strict: true,
    },
    {
      name: "class_body_defines_over_frozen_parent",
      code: "class A { static m() {} m() {} f = 1; } Object.freeze(A); Object.freeze(A.prototype); class B extends A { static m() { return 1; } static n() { return 2; } m() { return 3; } get z() { return 4; } g = 5; } const b = new B(); return [B.m(), B.n(), b.m(), b.z, b.f, b.g, Object.keys(B), Object.keys(B.prototype)];",
      strict: true,
    },
    {
      name: "literal_and_grandchild_of_frozen_prototype",
      code: "const base = Object.freeze({ a: 1, get g() { return 1; } }); const o = { __proto__: base, a: 2 }; const c = Object.create(base); c.b = 2; const d = Object.create(c); const r = []; for (const f of [() => { d.a = 3; }, () => { d.g = 3; }, () => { d.b = 5; }]) try { f(); r.push('ok'); } catch (e) { r.push(e.name); } return [o.a, Object.keys(o), r, d.b, c.b, Object.keys(d)];",
      strict: true,
    },
    {
      name: "lookup_through_long_prototype_chain",
      code: "let o = { v: 1 }; for (let i = 0; i < 900; i++) o = Object.create(o); return [o.v, 'v' in o];",
    },
    {
      name: "changing_the_prototype_of_null_prototype_objects",
      code: "const o = Object.create(null); Object.setPrototypeOf(o, { a: 1 }); const p = {}; Object.setPrototypeOf(p, null); const q = Object.create(null); q.__proto__ = { a: 1 }; return [o.a, typeof o.toString, p.toString, 'toString' in p, Object.getPrototypeOf(p), q.a, Object.keys(q)];",
    },
    {
      name: "cyclic_prototype_is_refused",
      code: "const a = {}, b = { __proto__: a }, r = []; try { a.__proto__ = b; } catch (e) { r.push(e.name); } try { Object.setPrototypeOf(a, a); } catch (e) { r.push(e.name); } return r;",
    },

    // Coercion
    {
      name: "null_prototype_object_to_primitive_throws",
      code: "const o = Object.create(null); const r = []; for (const f of [() => o + 1, () => `${o}`, () => o * 1, () => String(o)]) try { r.push(f()); } catch (e) { r.push(e.name); } return r;",
    },
    {
      name: "string_hint_skips_non_callable_tostring",
      code: "const o = { toString: null, valueOf() { return true; } }; return [`${o}`, String(o), [o].join()];",
    },
    {
      name: "own_tostring_on_functions_classes_and_arrays",
      code: "class A { static toString() { return 'cls'; } } const f = () => 1; f.toString = () => 'F'; const a = [1, 2]; a.toString = () => 'T'; return [`${A}`, String(f), f + '', `${a}`];",
    },
    {
      name: "array_of_objects_compares_and_indexes_by_tostring",
      code: "class V { toString() { return 'v'; } } const v = new V(); return [[v] == 'v', [v] < 'w', [v] > 'a', { v: 1 }[[v]]];",
    },
    {
      name: "isnan_converts_objects",
      code: "const o = { valueOf() { return 3; } }; return [isNaN(o), isFinite(o)];",
    },
    {
      name: "index_arguments_of_builtins_convert_objects",
      code: "const s = { valueOf() { return 1; } }; return ['abc'.slice(s), 'abc'.charAt(s), 'ab'.repeat(s), [1, 2, 3].slice(s), [1, 2, 3].at(s), (1.25).toFixed(s)];",
    },
    {
      name: "second_arguments_of_builtins_convert_objects",
      code: "const s = { valueOf() { return 1; } }, t = { valueOf() { return 2; } }; return ['abc'.substring(s, t), 'abab'.indexOf('a', s), 'aba'.startsWith('b', s), 'a,b,c'.split(',', t), 'x'.padStart(t, '-'), [1, 2, 1].indexOf(1, s), [1, 2, 3].fill(0, s, t), [1, 2, 3].splice(s, s), (5).toString(t), typeof s, [s].indexOf(s), [1].fill(s)[0] === s];",
    },
    {
      name: "functions_and_arrays_with_own_valueof",
      code: "const f = () => 1; f.valueOf = () => 5; const a = [1, 2]; a.valueOf = () => 6; class A { static valueOf() { return 4; } } class B extends A {} return [f + 1, f * 2, f < 6, f == 5, a + 1, a == 6, `${a}`, B + 1, B > 3, [f == null, null == f, a != undefined]];",
    },
    {
      name: "in_operator_converts_object_key",
      code: "const k = { toString() { return 'x'; } }; return [k in { x: 1 }, k in { '[object Object]': 1 }];",
    },
    {
      name: "delete_converts_object_key",
      code: "const k = { toString() { return 'x'; } }; const o = { x: 1, '[object Object]': 2 }; return [delete o[k], Object.keys(o).join()];",
    },
    {
      name: "small_object_with_rotating_keys",
      code: "const cache = {}; for (let i = 0; i < 3500; i++) { cache['k' + i] = i; delete cache['k' + (i - 20)]; } return [Object.keys(cache).length, cache.k3499];",
    },
    {
      name: "objects_whose_keys_were_replaced_many_times",
      code: "const c = {}; for (let i = 0; i < 3000; i++) { c['k' + i] = i; delete c['k' + (i - 3)]; }\nlet s = 0; for (let i = 0; i < 100; i++) { s += c.k2999; if (i === 50) delete c.k2999; if (i === 70) c.k2999 = 1; }\nconst child = Object.create(c); child.k2998 = 'own'; const copy = { ...c, get g() { return 1; } };\nObject.freeze(c); const r = []; for (const f of [() => { c.x = 1; }, () => { delete c.k2998; }, () => { c.k2998 = 1; }, () => { child.k2997 = 1; }]) try { f(); r.push('ok'); } catch (e) { r.push(e.name); }\nreturn [String(s), Object.keys(c), child.k2998, child.k2997, 'k2990' in child, copy, r, Object.isFrozen(c)];",
      strict: true,
    },
    {
      name: "many_objects_with_replaced_keys_and_garbage",
      code: "const pool = []; for (let j = 0; j < 60; j++) { const c = { id: j }; for (let i = 0; i < 40; i++) { c['p' + j + '_' + i] = i; if (i > 2) delete c['p' + j + '_' + (i - 3)]; } if (j % 3) pool.push(c); }\nlet g = 0; for (let i = 0; i < 30000; i++) { const t = { a: i, b: [i] }; g += t.b[0]; }\nreturn [g, pool.length, pool.every(c => Object.keys(c).length === 4 && c['p' + c.id + '_39'] === 39), pool[0]];",
    },
    {
      name: "index_plus_constant_with_object_operand",
      code: "const i = { valueOf() { return 1; } }, s = { toString() { return 'a'; } }; return [[5, 6, 7][i + 1], { a1: 'ok' }[s + 1]];",
    },

    // Errors
    {
      name: "error_prototype_tostring_on_plain_object",
      code: "const t = Error.prototype.toString; return [t.call({ name: 'N', message: 'M' }), t.call({}), t.call({ name: 'x' })];",
    },
    {
      name: "error_string_form_runs_name_and_message_getters",
      code: "class E extends Error { get name() { return 'Custom'; } } class F extends Error { get message() { return 'computed'; } } return [String(new E('x')), String(new F())];",
    },
    {
      name: "eval_error_exists",
      code: "const e = new EvalError('m'); return [String(e), e instanceof Error];",
    },
    {
      name: "this_before_super_throws",
      code: "class A {} let r = 'none'; class B extends A { constructor() { try { this.x = 1; } catch (e) { r = e.name; } super(); } } new B(); return r;",
    },
    {
      name: "second_super_call_throws",
      code: "let n = 0, r = 'none'; class A { constructor() { n++; } } class B extends A { constructor() { super(); try { super(); } catch (e) { r = e.name; } } } new B(); return [r, n];",
    },
    {
      name: "super_assignment_writes_to_the_receiver",
      code: "class A { set q(v) { this.hit = v; } get q() { return this.hit; } } class B extends A { m() { super.q = 1; super.q += 2; super.plain = 5; super['p' + 1] = 6; [super.a, super.b] = [7, 8]; return [super.q, Object.keys(this)]; } } return new B().m();",
    },
    {
      name: "super_call_in_arrow_branch_and_default",
      code: "class A { constructor() { this.n = 1; } } class B extends A { constructor() { const f = () => super(); f(); this.z = 2; } } class C extends A { constructor(x = super()) { this.z = 3; } } class D extends A { constructor(c) { if (c) super(); this.z = 4; } } let r; try { new D(0); } catch (e) { r = e.name; } return [new B(), new C(), new D(1), r];",
    },
    {
      name: "derived_constructor_returning_a_primitive_throws",
      code: "class A { constructor() { this.a = 1; return 5; } } class B extends A { constructor() { super(); return 1; } } class C extends B {} const r = [new A()]; for (const K of [B, C]) try { r.push(new K()); } catch (e) { r.push(e.name); } return r;",
    },
    {
      name: "super_calls_inside_nested_functions_and_async_methods",
      async: true,
      code: "class A { m() { return this.k; } async a() { return 1; } } class B extends A { k = 3; m() { return [1, 2].map(() => super.m()); } async a() { await null; return (await super.a()) + 1; } static s = typeof super.bind; } return [new B().m(), await new B().a(), B.s];",
    },

    // Functions as constructors, names and JSON
    {
      name: "new_on_arrow_and_method_throws",
      code: "const r = []; const arrow = () => 1, o = { m() {} }; for (const f of [() => new arrow(), () => new o.m(), () => ({}) instanceof arrow]) try { f(); r.push('ok'); } catch (e) { r.push(e.name); } return r;",
    },
    {
      name: "bound_class_can_be_constructed",
      code: "class A { constructor(x) { this.x = x; } } const B = A.bind(null, 4); const b = new B(); return [b.x, b instanceof A];",
    },
    {
      name: "bound_constructor_takes_leading_arguments",
      code: "function F(...a) { this.a = a; } const G = F.bind(null, 1).bind(null, 2), g = new G(3), h = new G(...[4, 5]); return [g.a, h.a, g instanceof F, g instanceof G, G.name, G.length, G.prototype];",
    },
    {
      name: "anonymous_class_names",
      code: "const A = class {}; const o = { B: class {} }; const mk = () => class {}; return [A.name, o.B.name, mk().name];",
    },
    {
      name: "function_names_from_computed_keys_and_defaults",
      code: "const o = { x: 1, ['k' + 1]: () => 1 }; const p = { ...{}, i: () => 1 }; const { d = () => 1 } = {}; const plain = {}; plain.c = () => 1; return [o.k1.name, p.i.name, d.name, plain.c.name];",
    },
    {
      name: "class_prototype_and_inner_name_are_read_only",
      code: "class A {} const C = class D { m() { try { D = 1; } catch (e) { return e.name; } return 'no'; } }; let r = 'no'; try { A.prototype = {}; } catch (e) { r = e.name; } return [r, new C().m()];",
      strict: true,
    },
    {
      name: "static_tojson_on_class_and_function",
      code: "class A { static toJSON() { return 'S'; } } const f = () => 1; f.toJSON = () => 'fj'; return JSON.stringify([A, { f }]);",
    },
    {
      name: "json_text_nested_deeper_than_128",
      code: "let d = 0; for (let v = JSON.parse('['.repeat(300) + ']'.repeat(300)); v; v = v[0]) d++; return d;",
    },
    {
      name: "json_stringify_nested_deeper_than_128",
      code: "let list = null; for (let i = 0; i < 200; i++) list = { i, next: list }; return JSON.stringify(list).length;",
    },
    {
      name: "json_nested_text_with_reviver_and_indent",
      code: "let l = 0; for (let i = 0; i < 450; i++) l = i % 2 ? { l } : [l]; const t = JSON.stringify(l); return [t.length, JSON.stringify(JSON.parse(t, (k, v) => v)) === t, JSON.stringify(l, null, 1).length, JSON.stringify(l, (k, v) => v) === t];",
    },
    {
      name: "json_escaped_lone_surrogate_is_accepted",
      code: "return [JSON.parse('\"a\\\\ud83d\"').length, JSON.parse('{\"k\":\"\\\\ude00\",\"n\":1}').n];",
    },

    // Invalid programs that must be refused
    { name: "syntax_class_getter_named_constructor", mode: "syntax_error", code: "class A { get constructor() { return 1; } }" },
    { name: "syntax_class_async_constructor", mode: "syntax_error", code: "class A { async constructor() {} }" },
    { name: "syntax_class_field_named_constructor", mode: "syntax_error", code: "class A { constructor = 1; }" },
    { name: "syntax_class_static_prototype", mode: "syntax_error", code: "class A { static prototype() {} }" },
    {
      name: "in_operator_sees_inherited_statics",
      code: "class A { static a() {} static get g() { return 1; } } class B extends A {} const f = () => 1; f.own = 1; return ['a' in B, 'g' in B, 'x' in B, 'own' in f, 'call' in f, 'toString' in f];",
    },
    { name: "syntax_super_call_in_method", mode: "syntax_error", code: "class B {} class A extends B { m() { super(); } }" },
    { name: "syntax_super_call_in_field", mode: "syntax_error", code: "class B {} class A extends B { x = super(); }" },
    { name: "syntax_arguments_in_field", mode: "syntax_error", code: "class A { x = arguments; }" },
    { name: "syntax_duplicate_proto_in_literal", mode: "syntax_error", code: "const o = { __proto__: null, __proto__: {} };" },
    { name: "syntax_async_before_plain_property", mode: "syntax_error", code: "const o = { async a: 1 };" },
    { name: "syntax_pattern_after_object_rest", mode: "syntax_error", code: "const { ...{ a } } = {};" },
    { name: "syntax_class_and_var_same_name", mode: "syntax_error", code: "class A {} var A;" },
    { name: "syntax_two_constructors", mode: "syntax_error", code: "class A { constructor() {} constructor() {} }" },
    { name: "syntax_super_call_without_extends", mode: "syntax_error", code: "class A { constructor() { super(); } }" },
    { name: "syntax_let_and_hoisted_var_same_name", mode: "syntax_error", code: "let x; { var x; }" },
    { name: "syntax_loop_binding_and_var_same_name", mode: "syntax_error", code: "for (const x of [1]) { { var x; } }" },
    { name: "syntax_super_member_in_plain_function", mode: "syntax_error", code: "const o = { f: function () { return super.x; } };" },
  ],
};
