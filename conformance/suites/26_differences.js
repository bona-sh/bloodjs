// Ordinary programs whose result once differed from JavaScript, by subject. Each snippet is a function body of its own.
const PRE = '"use strict"; const E = (f) => { try { const v = f(); return v === undefined ? "undef" : v; } catch (e) { return e?.name ?? e; } };\n';
const GROUPS = {
  delete_with_optional_chain: [
    "const o=null;return delete o?.a",
    "const o={};return delete o.x?.y.z",
    "const o=null;return delete o?.f().b",
    "const o=null;return delete o?.a[0]",
    "const o=null;return delete o?.[1]",
    "const o=null;return delete (o?.a)",
    "const o=null;return E(()=>delete (o?.a).b)",
    "const o={a:{b:1,c:2}};return [delete o?.a.b,delete o?.a[\"c\"],Object.keys(o.a)]",
    "const o={a:{b:1,c:2}};return [delete o?.a?.[(()=>\"b\")()],o]",
    "let n=0;const o=null;return [delete o?.[n++],delete o?.a[n++],delete o?.f(n++),n]",
    "const o={f(){return {b:1}}};return [delete o?.f().b,delete o.f?.().b,delete o.g?.().b,E(()=>delete o.g().b)]",
    "return E(()=>delete Object.freeze({a:1})?.a)",
    "return [E(()=>delete null.a),E(()=>delete undefined[0]),E(()=>delete null?.a)]",
    "class A{static m(){return delete super.x}};return E(()=>A.m())",
    "class A{m(){return delete super[\"x\"]}};return E(()=>new A().m())",
    "const o={n:3,f(){return this?.n}};return [(o?.f)(),(o.f)(),(o?.[\"f\"])(),E(()=>(null?.f)()),(o?.f)?.()]",
    "const a=null;return [E(()=>(a?.b).c),a?.b.c,E(()=>(a?.b)()),(a?.b)?.c,E(()=>(a?.b).c?.d),(a?.b)?.().x]",
    "const a={b:{}};(a?.b).c=5;(a?.b).c++;return a",
    "const a={b:{f(...x){return [this===a.b,...x]}}};return [(a?.b).f(...[1]),(a?.b.f)(...[1,2]),(a?.b)[\"f\"](3)]",
    "const f=null;return [E(()=>(f?.())()),(f?.())]",
    "const o={a:{f(){return this.x},x:7}};return ((o?.a).f)()",
    "let r=5;const o=null;r=delete o?.a;return r",
    "const o={a:1};let x=0;x=delete o?.a?x+1:2;return [x,o]",
  ],
};
// Programs that are refused before they run.
const REFUSED = [
  "const a={};(a?.b)=1",
  "const a={};(a?.b)++",
];

export default {
  id: "26_differences",
  title: "Results That Differed From JavaScript",
  spec: "mixed",
  tests: [
    ...Object.entries(GROUPS).flatMap(([group, list]) => list.map((code, i) => ({ name: `${group}_${i + 1}`, async: /\bawait\b/.test(code), code: PRE + code }))),
    ...REFUSED.map((code) => ({ name: `refused: ${code}`, mode: "syntax_error", code })),
  ],
};
