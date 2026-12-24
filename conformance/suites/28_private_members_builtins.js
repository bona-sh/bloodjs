export default {
  id: "28_private_members_builtins",
  title: "Private Members, Built-in Prototypes & Class Details",
  spec: "ECMA-262 §7.3.21, §7.3.28-32, §10.1.11, §13.10.2, §15.7, §23.1.2, §23.2.3.36, §24.2.4",
  tests: [
    {
      name: "private_members_belong_to_the_object_itself",
      code: "const t = f => { try { return f(); } catch (e) { return e.name; } };\nclass A { #x = 1; static #c = 7; #m() { return 7; } static has(o) { return #x in o; } static hasM(o) { return #m in o; } static get(o) { return o.#x; } static set(o, v) { o.#x = v; } static get c() { return this.#c; } g() { return this.#m(); } static hc(o) { return #c in o; } static inc(o) { return o.#x++ + (o.#x += 5); } }\nclass B extends A {}\nconst a = new A(), d = Object.create(a);\nreturn [A.has(a), A.has(d), A.hasM(a), A.hasM(d), A.hasM(new B()), A.hc(A), A.hc(B), t(() => A.get(d)), t(() => A.set(d, 5)), t(() => B.c), t(() => A.prototype.g()), A.c, a.g(), new B().g(), A.inc(a), t(() => A.get(null)), t(() => A.set(undefined, 1)), t(() => A.get([])), t(() => A.has(5)), Reflect.ownKeys(a), Object.keys({ ...a })];",
    },
    {
      name: "private_names_are_new_for_each_class",
      code: "const t = f => { try { return f(); } catch (e) { return e.name; } };\nconst make = () => class { #z = 1; #p() { return this.#z; } static #s = 3; static r(o) { return o.#z; } static w(o, v) { o.#z = v; } static h(o) { return #z in o; } static p(o) { return o.#p(); } static ps(o) { return o.#p(...[]); } static s(o) { return o.#s; } static hs(o) { return #s in o; } static up(o) { return ++o.#z; } static or(o) { return o.#z ||= 4; } static opt(o) { return o?.#z; } static po(o) { return o?.#p(); } static de(o) { [o.#z] = [8]; return o.#z; } get v() { return this.#z; } };\nconst X = make(), Y = make();\nconst all = o => ['r', 'h', 'p', 'ps', 'up', 'or', 'opt', 'po', 'de'].map(k => t(() => X[k](o)));\nreturn [all(new X()), all(new Y()), all(null), all(5), X.s(X), X.hs(X), X.hs(Y), t(() => X.s(Y)), t(() => X.w(new Y(), 1)), new X().v];",
    },
    {
      name: "private_names_of_classes_made_in_loops",
      code: "const t = f => { try { return f(); } catch (e) { return e.name; } };\nconst out = [];\nfor (let i = 0; i < 3; i++) out.push(class { #v = i; static g(o) { return o.#v; } });\nconst nest = () => { class O { #m = 3; in() { return class { #k = 1; t(o) { return o.#m + this.#k; } }; } } const o = new O(); return new (o.in())().t(o); };\nreturn [t(() => out[1].g(new out[1]())), t(() => out[1].g(new out[2]())), nest()];",
    },
    {
      name: "private_methods_and_accessors_refuse_writes",
      code: "const t = f => { try { return f(); } catch (e) { return e.name + ': ' + e.message; } };\nclass C { #m() {} get #r() { return 1; } set #w(v) { this.k = v; } get #b() { return this.k; } set #b(v) { this.k = v * 2; } static #sm() { return 1; } a() { this.#m = 1; } b() { this.#r = 1; } c() { return this.#w; } d() { this.#w = 4; return this.k; } e() { this.#b = 4; this.#b += 1; return this.#b; } static f() { this.#sm = 1; } static g() { return this.#sm(); } h() { return this.#m.name; } i() { this.#m += 1; } j() { return this.#r++; } }\nconst c = new C();\nreturn [...'abcdehij'].map(k => t(() => c[k]())).concat([t(() => C.f()), t(() => C.g())]);",
    },
    {
      name: "private_fields_of_other_objects",
      code: "const t = f => { try { return f(); } catch (e) { return e.name; } };\nclass Base { constructor(o) { return o; } }\nclass S extends Base { #q = 1; static q(o) { return o.#q; } }\nclass M extends Base { #q() { return 2; } static q(o) { return o.#q(); } }\nclass F { #a = 1; #z() { return this.#a; } constructor() { Object.freeze(this); } inc() { this.#a++; return this.#z(); } }\nconst o = {}, list = [1], f = () => 1;\nnew S(o); new M(o); new S(list); new S(f);\nreturn [S.q(o), M.q(o), t(() => new S(o)), t(() => new M(o)), Object.keys(o), JSON.stringify({ ...o }), S.q(list), S.q(f), new F().inc()];",
    },
    {
      name: "private_method_is_looked_up_before_the_arguments",
      code: "const log = [];\nclass O { #m() { return 1; } t(o) { return o.#m(log.push('arg')); } *#g() { yield 1; yield 2; } all() { return [...this.#g()]; } #f = () => this; ok() { return this.#f() === this; } }\ntry { new O().t({}); } catch (e) { log.push(e.name); }\nreturn [log, new O().t(new O()), log, new O().all(), new O().ok()];",
    },
  ],
};
