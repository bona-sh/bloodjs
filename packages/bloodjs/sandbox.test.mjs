// Async, snapshot, marshalling, limit and host-error tests for the `bloodjs` npm package.
//
//   node sandbox.test.mjs            bun --no-install sandbox.test.mjs
//
// `same(...)` runs a program twice: natively in this JavaScript engine (the reference) and in a Sandbox that is
// saved with toBytes() and restored with fromBytes() at every host call. Host calls, logs and result must match.
// `bug(...)` marks behaviour that is wrong today: it is reported, but only fails the run with --strict.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { init, evalSync, Sandbox, Runtime, createRuntime } from "./dist/index.js";

const runtimeName = typeof Bun !== "undefined" ? `Bun ${Bun.version}` : `Node ${process.version}`;
const strict = process.argv.includes("--strict");
const only = process.argv.find((a) => a.startsWith("--only="))?.slice(7);
let passed = 0, failed = 0, known = 0;
const stray = [];
process.on("unhandledRejection", (e) => stray.push(e));

function within(ms, promise, what = "test") {
  let timer;
  const late = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`${what} still pending after ${ms} ms`)), ms); });
  return Promise.race([promise, late]).finally(() => clearTimeout(timer));
}
async function attempt(fn, ms) {
  stray.length = 0;
  await within(ms, (async () => fn())());
  await new Promise((r) => setImmediate(r));
  if (stray.length) throw new Error(`unhandled rejection in the host: ${stray[0]}`);
}
async function test(name, fn) {
  if (only && !name.includes(only)) return;
  try { await attempt(fn, 15_000); passed++; console.log(`  PASS  ${name}`); }
  catch (err) { failed++; console.error(`  FAIL  ${name}`); console.error(err); }
}
async function bug(name, fn, ms = 1_000) {
  if (only && !name.includes(only)) return;
  try { await attempt(fn, ms); passed++; console.log(`  PASS  ${name} (was a known bug: turn it into test())`); }
  catch (err) { known++; if (strict) failed++; console.log(`  KNOWN BUG  ${name}: ${String(err.message).split("\n")[0]}`); }
}

// ---------------------------------------------------------------- helpers
const sleep = (ms, v) => new Promise((r) => setTimeout(() => r(v), ms));
const run = (globals, code, opts = {}, overrides) => Runtime.make({ globals, ...opts }).execute(code, overrides);
async function value(globals, code, opts, overrides) {
  const r = await run(globals, code, opts, overrides);
  assert.equal(r.ok, true, r.error);
  return r.value;
}
const start = (code, opts = {}) => Sandbox.start(code, { asyncFns: [["f", 1], ["g", 2]], ...opts });
const reload = async (sb) => Sandbox.fromBytes(sb.toBytes());
const ok = (call, value) => ({ promiseId: call.promiseId, ok: true, value });
const show = (x) => JSON.stringify(x, (k, v) => (v === undefined ? "<undefined>" : v));

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), s | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Host functions of the differential tests: val(x) gives x back, boom(message, name) rejects.
const HOST = {
  val: { id: 1, run: (a) => ({ ok: true, value: a[0] }) },
  boom: { id: 2, run: (a) => ({ ok: false, error: String(a[0]), errorName: a[1] ?? "Error" }) },
};
const asyncFns = Object.entries(HOST).map(([k, h]) => [k, h.id]);
const copy = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));

// Which outstanding calls the host answers next, and in what order: all / one at a time / a shuffled subset
function policy(kind, seed) {
  const r = rng(seed);
  return (n) => {
    const idx = [...Array(n).keys()];
    if (kind === "all") return idx;
    if (kind === "one") return [Math.floor(r() * n)];
    for (let i = n - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [idx[i], idx[j]] = [idx[j], idx[i]]; }
    return idx.slice(0, 1 + Math.floor(r() * n));
  };
}

const AsyncFunction = (async () => {}).constructor;
async function runNative(code, choose) {
  const trace = [], logs = [];
  let pending = [], fresh = [], out = null;
  const bind = (name) => (...args) => new Promise((res, rej) => {
    const c = { name, args: args.map(copy), res, rej };
    pending.push(c); fresh.push(c);
  });
  const console_ = { log: (...a) => { logs.push(a.map(String).join(" ")); } };
  new AsyncFunction("val", "boom", "console", `"use strict";${code}`)(bind("val"), bind("boom"), console_).then(
    (v) => { out = { value: copy(v) }; },
    (e) => { out = { error: e instanceof Error ? `${e.name}: ${e.message}` : String(e) }; });
  for (let hop = 0; ; hop++) {
    await new Promise((r) => setImmediate(r));
    if (out) return { trace, logs, ...out };
    assert.ok(pending.length > 0 && hop < 2000, "reference program stalled");
    trace.push(fresh.map((c) => [c.name, c.args])); fresh = [];
    const pick = choose(pending.length).map((i) => pending[i]);
    pending = pending.filter((c) => !pick.includes(c));
    for (const c of pick) {
      const o = HOST[c.name].run(c.args);
      if (o.ok) { c.res(copy(o.value)); continue; }
      const e = new ({ TypeError, RangeError }[o.errorName] ?? Error)(o.error);
      if (e.name !== o.errorName) e.name = o.errorName;
      c.rej(e);
    }
  }
}
async function runPaused(code, choose, opts = {}) {
  let sb = await Sandbox.start(code, { asyncFns, ...opts });
  const trace = [], logs = [...sb.logs];
  let pending = [], hops = 0;
  while (sb.status === "pending") {
    trace.push(sb.pendingCalls.map((c) => [c.fnName, c.args]));
    pending.push(...sb.pendingCalls);
    assert.ok(pending.length > 0 && hops++ < 2000, "sandbox waits for nothing");
    const pick = choose(pending.length).map((i) => pending[i]);
    pending = pending.filter((c) => !pick.includes(c));
    sb = (await reload(sb)).step(pick.map((c) => ({ promiseId: c.promiseId, ...HOST[c.fnName].run(c.args) })));
    logs.push(...sb.logs);
  }
  return sb.ok ? { trace, logs, value: sb.value } : { trace, logs, error: sb.error };
}
async function sameRun(code, kind, seed) {
  const want = await runNative(code, policy(kind, seed));
  const got = await runPaused(code, policy(kind, seed));
  assert.equal(show(got), show(want), `${kind}/${seed}: ${code.slice(0, 4000)}`);
  return want;
}
async function same(name, code) {
  await test(name, async () => {
    const r = await sameRun(code, "all", 1);
    assert.ok(r.trace.length > 0, "the program must pause at least once");
    for (const [kind, seed] of [["one", 3], ["some", 7], ["some", 21]]) await sameRun(code, kind, seed);
  });
}

console.log(`Running bloodjs sandbox tests on ${runtimeName}...`);

// ---------------------------------------------------------------- 1. Pause at every host call, compared with the reference engine
await same("Map and Set order, NaN keys and deletions survive every pause", `const m=new Map([["a",1],[1,"n"],[NaN,"nan"],[{k:1},2]]); const s=new Set(["x",2,NaN]); m.delete("a"); await val(1); m.set("z",9); m.set("a",3); s.add(NaN); s.add("y"); await val(2); return [[...m.keys()].map(String),[...m.values()],m.get(NaN),m.size,[...s].map(String),s.size,s.has("x")]`);
await same("cyclic objects keep their identity and aliases across pauses", `const o={a:{}}; o.b=o.a; o.self=o; const arr3=[1], arr=[o,o.a,inner()]; function inner(){return arr3} await val(0); arr3.push(2); o.a.z=1; return [o.b.z,o.self===o,arr[0]===o,arr[2].length, o.a===o.b]`);
await same("classes, super, accessors and static counters across pauses", `class A{ static n=0; v=1; constructor(x){this.x=x;A.n++} get dbl(){return this.x*2} set dbl(q){this.x=q/2} m(){return "A"+this.x} static s(){return this.n} } class B extends A{ constructor(x){super(x);this.y=x+1} m(){return super.m()+"B"} async am(){ const r=await val(this.y); return super.m()+r } } const b=new B(3); await val(0); b.dbl=20; const r=[b.dbl,b.m(),await b.am(),A.n,B.s(),b instanceof A,Object.getPrototypeOf(b)===B.prototype,b.constructor.name,new B(1).m(),A.n]; return r`);
await same("object accessors keep their state across pauses", `const o={_v:1,get v(){return this._v++},set v(x){this._v=x},["c"+1]:3}; await val(0); const a=[o.v,o.v]; o.v=10; await val(0); return [a,o.v,Object.keys(o),JSON.stringify(o)]`);
await same("a frozen object stays frozen after a restore", `const o=Object.freeze({a:1,n:{}}); await val(0); let e; try{o.a=2}catch(x){e=x.name} o.n.q=1; return [e,o,Object.isFrozen(o)]`);
await same("a global RegExp resumes at its lastIndex", `const re=/a(\\d)/g; re.exec("a1a2a3"); await val(0); const x=re.exec("a1a2a3"); await val(0); return [x[1],x.index,re.lastIndex,re.source,re.flags,"a5b".replace(re,"<$1>")]`);
await same("Date objects keep mutations", `const d=new Date(86400000*365); await val(0); d.setUTCMonth(5); await val(0); return [d.toISOString(),d.getTime(),JSON.stringify({d}), d instanceof Date]`);
await same("typed array contents and element types", `const f=new Float32Array([1.1,2]),d=new Float64Array(3),i=new Int32Array([1,-2]),u=new Uint8Array([255,256]),u16=new Uint16Array([65535]),u32=new Uint32Array([-1]); d[1]=0.1; await val(0); f[0]+=1; u[0]++; d[2]=NaN; await val(0); return [[...f],[...d].map(String),[...i],[...u],[...u16],[...u32],f.length, u instanceof Uint8Array]`);
await same("nested catch and finally blocks that each wait for the host", `const log=[]; async function f(n){ try{ log.push("t"+n); if(n===2) return await val("r"+n); await boom("x"+n,"RangeError"); } catch(e){ log.push(e.name+e.message); await val(1); throw new TypeError("w"+n) } finally { log.push("f"+n); await val(2); log.push("g"+n) } } const r=[]; for(const n of [1,2,3]){ try{ r.push(await f(n)) }catch(e){ r.push(e.message) } } return [log,r]`);
await same("break, continue and return through a finally that waits", `async function f(){ for(let i=0;i<5;i++){ try{ await val(i); if(i===1) continue; if(i===3) break; if(i===2) { await val("in2") } } finally { await val("fin"+i); console.log("fin",i) } } try { return "a" } finally { await val(0); console.log("last") } } return await f()`);
await same("finally that overrides a throw or a return after waiting", `async function f(){ try{ throw new Error("a") } finally { await val(1); return "override" } } async function g(){ try { return "x" } finally { await boom("fail") } } let a=await f(), b; try{ b=await g() }catch(e){ b="E"+e.message } return [a,b]`);
await same("per-iteration loop bindings captured by async closures", `const fs=[]; for(let i=0;i<4;i++){ fs.push(async()=>{ i+=await val(10); return i }); } const a=[]; for(const f of fs){ a.push(await f(), await f()) } return a`);
await same("lost updates between two async closures over one variable", `function mk(){ let c=0; return {inc:async()=>{ const t=c; await val(0); c=t+1; return c }, get:()=>c} } const m=mk(); await Promise.all([m.inc(),m.inc()]); const x=m.get(); await m.inc(); return [x,m.get()]`);
await same("for-of over a Map with a nested string loop, and for-in, paused in the body", `const out=[]; for(const [k,v] of new Map([["a",1],["b",2]])){ for(const c of "xy"){ out.push(k+c+(await val(v))) } } for(const k in {p:1,q:2}){ out.push(k+await val(k)) } return out`);
await same("an array that grows while its for-of loop is paused", `const a=[1,2,3]; const out=[]; for(const x of a){ if(x<3) a.push(x*10); out.push(await val(x)) } return out`);
await same("await inside destructuring defaults", `const {a=await val("da"),b:{c=await val("dc"),...r}={},...rest}={b:{d:1,e:2},f:3,g:4}; const [x=await val(7),,y=await val(8),...z]=[undefined,1,null,5,6]; return {a,c,r,rest,x,y,z}`);
await same("await inside spread, computed keys, rest arguments and templates", `const f=(...a)=>a.join(); const o={...await val({a:1,b:2}),b:await val(3),["k"+await val(9)]:1}; return [f(...await val([1,2]),await val(3),(await Promise.all([val(4),val(5)]))[1],await (async()=>await val(6))(),...[7]),o,\`t\${await val("p")}-\${await val(5)}\`]`);
await same("operands read before an await keep their old value", `let x=1; const inc=async()=>{ x=10; return 5 }; const r=x+await inc(); const o={n:1}; const q=o.n+(await val(o.n=7)); o.n+=await val(o.n=100); let arr=[1,2]; let i=0; arr[i++]=await val(i); arr[i]+=await val(3); return [r,q,o.n,arr,i]`);
await same("await inside ||, &&, ??, ?:, ?. and logical assignment", `const r=[(await val(0))||(await val(2)),(await val(null))??(await val("n")),(await val(1))&&(await val("y")),(await val(true))?await val("t"):await val("f"),(await val(null))?.x?.y, typeof await val(1), !await val(0), -await val(4), (await val({a:[1,2]})).a[await val(1)]]; let z=null; z??=await val(5); z&&=await val(6); let w=0; w||=await val("w"); w??=await val("never"); return [r,z,w]`);
await same("await in switch discriminants and case labels, with fall-through", `const out=[]; for(const k of ["a","b","c"]) { switch(await val(k)){ case await val("a"): out.push("A"); case "b": out.push(await val("B")); break; default: out.push("D") } } return out`);
await same("Error objects, extra properties and subclasses across a pause", `const e=new TypeError("tt"); e.code=42; class My extends Error{ constructor(m){super(m);this.name="My";this.x=1} } const m=new My("mm"); await val(0); return [e.name,e.message,e.code,e instanceof TypeError,e instanceof Error,m instanceof My,m.name,m.message,m.x,String(m),String(e)]`);
await same("bound functions and detached built-ins across a pause", `function f(a,b){ return [this.q,a,b] } const g=f.bind({q:1},2); const mx=Math.max, pj=JSON.stringify; const sl=Array.prototype.slice, fi=[].filter; await val(0); return [g(3),mx(1,5),pj({a:1}),sl.call([1,2,3],1),fi.call([1,2,3],x=>x%2),[3,1,2].sort().map(String)]`);
await same("the arguments object of a paused async function", `async function f(){ await val(0); const a=arguments; await val(1); return [arguments.length,a[1],[...arguments]] } return await f(1,"b",[3])`);
await same("a tree of recursive Promise.all calls (31 async calls, 16 host calls)", `async function t(n){ if(n===0) return await val(0); const [a,b]=await Promise.all([t(n-1),t(n-1)]); return a+b+1 } return await t(4)`);
await same("allSettled with host failures, guest failures and a nested Promise.all", `const r=await Promise.allSettled([val(1),boom("no","TypeError"),Promise.reject(3),5,Promise.all([val(2),boom("in")])]); return r.map(x=>x.status==="fulfilled"?x.value:(x.reason?.message??x.reason))`);
await same("a then/catch/finally chain that starts at a host call", `return await val(1).then(v=>v+1).then(v=>{throw new RangeError("r"+v)}).catch(e=>e.message).then(async v=>v+await val("z")).finally(()=>"ignored")`);
await same("thrown non-Error values around a pause", `const out=[]; for(const v of [1,null,undefined,"s",{a:1}]){ try{ await val(0); throw v }catch(e){ out.push(e===undefined?"undef":e) } } return out`);
await same("an uncaught thrown string after a pause", `await val(0); throw "s"`);
await same("microtask order around the first pause", `const log=[]; const a=(async()=>{log.push(1);await null;log.push(3);await val(0);log.push(6)})(); Promise.resolve().then(()=>log.push(4)); log.push(2); val("x").then(()=>log.push(7)); await val(1); log.push(8); await a; return log`);
await same("host calls wrapped in new Promise with resolve and reject", `const ps=[1,2,3].map(n=>new Promise((res,rej)=>{ val(n).then(v=>v===2?rej(new Error("two")):res(v*2)) })); return (await Promise.allSettled(ps)).map(x=>x.value??x.reason.message)`);
await same("three async functions waiting on one hand-made gate", `let go; const gate=new Promise(r=>{go=r}); const w=[1,2,3].map(async n=>{ const g=await gate; return g+await val(n) }); await val(0); go("G"); return await Promise.all(w)`);
await same("a worker pool of three draining a queue", `const q=[1,2,3,4,5,6,7], out=[]; let act=0,mx=0; async function wk(id){ while(q.length){ const n=q.shift(); act++; mx=Math.max(mx,act); out.push(id+":"+await val(n)); act-- } } await Promise.all(["a","b","c"].map(wk)); return [out,mx]`);
await same("retry loop with host failures and logs per attempt", `let n=0; const call=async()=>{ n++; if(n<4) return await boom("try"+n); return await val("ok"+n) }; const withRetry=async(f,k)=>{ let last; for(let i=0;i<k;i++){ try{ return await f() }catch(e){ last=e; console.log("retry",i,e.message) } } throw last }; return [await withRetry(call,5),n]`);
await same("objects of one shape that diverge after a pause", `const mk=(a)=>({a,b:2}); const l=[mk(1),mk(2)]; await val(0); l.push(mk(3)); l[0].c=1; delete l[1].a; l[1].a=9; return [l.map(o=>Object.keys(o).join()),l]`);
await same("async arrows keep the lexical this of a paused method", `const o={n:5,m(){ return [1,2].map(async x=>{ await val(0); return this.n*x }) }}; return await Promise.all(o.m())`);
await same("a finally that calls the host and handles its failure", `const l=[]; try{ try{ await boom("a") }finally{ l.push(1); try{ await boom("b") }catch(e){ l.push(e.message) } } }catch(e){ l.push(e.message) } return l`);
await same("guest thenables that resolve to a host call", `const t={then(r){ r(val("th")) }}; const x=await t; const y=await Promise.resolve({then(r,j){ j(new Error("tj")) }}).catch(e=>e.message); return [x,y]`);
await same("await in while, do-while and for headers, with continue", `let n=0; while(await val(n<5)){ n++; if(n===3) continue } do { n+=await val(1) } while(n<8); for(let i=await val(0);i<await val(2);i+=await val(1)) n+=100; return n`);
await same("await in comma expressions, default parameters read after a pause", `let a=(await val(1),await val(2)); const f=async(x=a,y=x+1)=>[x,y,await val(3)]; return [a,await f(),await f(5)]`);
await same("method calls, optional calls and this with awaited arguments", `const o={f:async function(x){ return [this===o,await val(x)] }}; return [await o.f?.(1),await o.g?.(1),await o["f"](await val(2))]`);
await same("integer keys stay sorted when added after a pause", `const o={}; o[2]="b"; o.x=1; o[1]="a"; await val(0); o[0]="z"; return [Object.keys(o),o]`);
await same("hundreds of live closures and strings in one snapshot", `const l=[]; for(let i=0;i<300;i++) l.push({i,s:"s"+i,f:()=>i}); await val(0); return l.reduce((a,o)=>a+o.f()+o.s.length,0)`);

// ---------------------------------------------------------------- 2. Random programs
// A seeded generator of async programs: nested functions, loops, try/finally, classes, closures and promise combinators.
function randomProgram(seed) {
  const r = rng(seed), ri = (n) => Math.floor(r() * n), pick = (a) => a[ri(a.length)];
  let uid = 0, budget = 60; const nv = () => "v" + uid++;
  const lit = () => pick(["0", "1", "2", "-3", "1.5", '"s"', '"é"', "null", "undefined", "true", "false", "[1,2]", '{a:1,b:"x"}', "NaN"]);
  // S(x) canonicalises any value for logging without depending on coercion quirks
  function expr(sc, d, as) {
    if (d <= 0 || budget-- < 0) return sc.length && r() < 0.6 ? pick(sc) : lit();
    const e = (dd = d - 1) => expr(sc, dd, as);
    const opts = [
      () => lit(), () => (sc.length ? pick(sc) : lit()),
      () => `S(${e()})+S(${e()})`, () => `N(${e()})+N(${e()})`, () => `N(${e()})*N(${e()})`,
      () => `(${e()}?${e()}:${e()})`, () => `(${e()}||${e()})`, () => `(${e()}&&${e()})`, () => `(${e()}??${e()})`,
      () => `[${e()},${e()}]`, () => `[...L(${e()}),${e()}]`, () => `{p:${e()},q:${e()}}`, () => `{...O(${e()}),r:${e()}}`,
      () => `O(${e()})?.p`, () => `O(${e()}).a`, () => `L(${e()}).length`, () => `L(${e()})[${ri(3)}]`,
      () => `\`<\${S(${e()})}>\``, () => `typeof ${lit()}`,
      () => `new Map([[S(${e()}),${e()}],["k",${e()}]]).get("k")`, () => `[...new Set([${e()},${e()},${e()}])]`,
      () => `L(${e()}).map((x,i)=>[i,x])`, () => `L(${e()}).reduce((a,x)=>a+S(x),"")`,
      () => `S(${e()}).replace(/[0-9]+/g,m=>"#"+m)`,
    ];
    if (as) opts.push(...Array(3).fill([
      () => `await val(${e()})`, () => `await val(${e()})`,
      () => `(await Promise.all([${prom(sc, d - 1)},${prom(sc, d - 1)},${e()}]))`,
      () => `(await Promise.allSettled([${prom(sc, d - 1)},${prom(sc, d - 1)}])).map(x=>x.status==="fulfilled"?["ok",x.value]:["no",E(x.reason)])`,
      () => `await Promise.race([val(${e()}),val(${e()})])`,
      () => `await ${prom(sc, d - 1)}`,
      () => { const a = nv(), b = nv(); return `(await (async(${a},${b}=${expr(sc, 0, false)})=>{${block(sc.concat(a, b), d - 1, true, false)}})(${e()}))`; },
    ]).flat());
    return pick(opts)();
  }
  function prom(sc, d) {
    const e = () => expr(sc, d, false);
    return pick([
      () => `val(${e()})`, () => `val(${e()})`, () => `boom(S(${e()}),${pick(['"TypeError"', '"Error"', '"Quota"'])}).catch(e=>E(e))`,
      () => `val(${e()}).then(x=>[x,${expr(sc.concat("x"), d - 1, false)}])`,
      () => `val(${e()}).then(x=>{log("fin",S(${e()}));return x})`,
      () => `Promise.resolve(${e()})`,
      () => `(async()=>{${block(sc, d - 1, true, false)}})().catch(e=>E(e))`,
      () => `new Promise((res,rej)=>{val(${e()}).then(x=>x?res(x):rej(new RangeError("falsy")))}).catch(e=>E(e))`,
    ])();
  }
  function block(sc0, d, as, loop) {
    let sc = [...sc0]; const mut = []; let out = ""; const n = 1 + ri(3);
    for (let i = 0; i < n; i++) out += stmt();
    if (r() < 0.7) out += `return ${expr(sc, Math.min(d, 2), as)};`;
    return out;
    function stmt() {
      if (budget-- < 0) return `log(${pick(sc.length ? sc : ["0"])});`;
      const e = (dd = Math.min(d, 2)) => expr(sc, dd, as);
      return pick([
        () => { const v = nv(); const s = `let ${v}=${e()};`; sc.push(v); mut.push(v); return s; },
        () => { const v = nv(); const s = `let ${v}=${e()};`; sc.push(v); mut.push(v); return s; },
        () => { const a = nv(), b = nv(); const s = `const [${a}=${e()},...${b}]=L(${e()});`; sc.push(a, b); return s; },
        () => { const a = nv(), b = nv(); const s = `const {p:${a}=${e()},...${b}}=O(${e()});`; sc.push(a, b); return s; },
        () => (mut.length ? `${pick(mut)}=${e()};` : `log(${e()});`),
        () => (mut.length ? (() => { const m = pick(mut); return `${m}=S(${m}).slice(0,20);${m}+=S(${e()});`; })() : `log(${e()});`),
        () => `log(${e()});`,
        () => (d > 0 ? `if(${e()}){${inner()}}else{${inner()}}` : ""),
        () => { if (d <= 0) return ""; const v = nv(); return `for(let ${v}=0;${v}<${1 + ri(3)};${v}++){${inner([v], true)}}`; },
        () => { if (d <= 0) return ""; const v = nv(); return `for(const ${v} of L(${e()}).slice(0,3)){${inner([v], true)}}`; },
        () => { if (d <= 0) return ""; const v = nv(); return `for(const ${v} in O(${e()})){${inner([v], true)}}`; },
        () => { if (d <= 0) return ""; const v = nv(); return `try{${inner()}${r() < 0.5 ? (as && r() < 0.6 ? `await boom(S(${e()}),"TypeError");` : `throw ${pick([`new RangeError(S(${e()}))`, e()])};`) : ""}}catch(${v}){${inner([v])}log(E(${v}));}${r() < 0.5 ? `finally{${inner()}}` : ""}`; },
        () => (d > 0 ? `try{${inner()}}finally{${inner()}}` : ""),
        () => { if (d <= 0) return ""; const f = nv(); const s = `const ${f}=async(a)=>{${block(sc.concat("a"), d - 1, true, false)}};` + (as ? `log(await ${f}(${e()}));` : `val(0);`); return s; },
        () => { const v = nv(), g = nv(); const s = `let ${v}=0;const ${g}=()=>[++${v},${sc.length ? pick(sc) : "0"}];log(${g}());`; sc.push(v); return s; },
        () => { if (d <= 0) return ""; return `switch(N(${e()})){case 1:${inner()}${r() < 0.5 ? "break;" : ""}case 2:${inner()}break;default:${inner()}}`; },
        () => { const c = nv(), i = nv(); const s = `class ${c}{constructor(q){this.q=q} get g(){return [this.q]} async m(z){const w=await val(z);return [this.q,w]}}const ${i}=new ${c}(${e()});` + (as ? `log(await ${i}.m(${e()}),${i}.g);` : `log(${i}.g);`); return s; },
      ])();
      function inner(add = [], lp = loop) { let o = ""; const keep = sc, km = mut.length; sc = sc.concat(add); const k = 1 + ri(2); const od = d; d = d - 1; const ol = loop; loop = lp; for (let i = 0; i < k; i++) o += stmt(); if (lp && r() < 0.25) o += pick(["break;", "continue;"]); if (r() < 0.08) o += `return ${expr(sc, 1, as)};`; d = od; loop = ol; sc = keep; mut.length = Math.min(km, mut.length); return `${o}`; }
    }
  }
  const body = block([], 3, true, false) ;
  return `const S=(x)=>{const s=JSON.stringify(x,(k,v)=>v instanceof Error?E(v):v);return s===undefined?"u":s.slice(0,200)};const N=(x)=>typeof x==="number"?x%1000:typeof x==="string"?x.length:x?1:0;const L=(x)=>Array.isArray(x)?x.slice(0,6):[x];const O=(x)=>x&&typeof x==="object"&&!Array.isArray(x)?x:{a:N(x),p:2};const E=(e)=>e instanceof Error?e.name+":"+e.message:"raw"+S(e);const log=(...a)=>console.log(a.map(S).join(" "));` + `const R=await(async()=>{${body}})();return [S(R),R];`;
}

for (const [kind, from, count] of [["all", 100, 120], ["one", 1000, 90], ["some", 2000, 90]]) {
  await test(`${count} random async programs, host answers ${kind}, equal to the reference engine`, async () => {
    let hops = 0;
    for (let s = from; s < from + count; s++) hops += (await sameRun(randomProgram(s), kind, s)).trace.length;
    assert.ok(hops > count, `only ${hops} pauses`);
  });
}

await test("120 random async programs give the same calls, logs and result paused and never paused", async () => {
  let pauses = 0;
  for (let s = 5000; s < 5120; s++) {
    const code = randomProgram(s);
    const paused = await runPaused(code, policy("all", s));
    pauses += paused.trace.length;
    // The same host written inside the script: it answers whole batches once the program has gone idle
    const inside = await Runtime.make({ maxSteps: 1e8 }).execute(`
      const trace = [], copy = (x) => x === undefined ? undefined : JSON.parse(JSON.stringify(x));
      let queue = [], out = null;
      const val = (...a) => new Promise((r) => { queue.push(["val", a.map(copy), r]); });
      const boom = (...a) => new Promise((_, j) => { queue.push(["boom", a.map(copy), j]); });
      (async () => { ${code} })().then((v) => { out = { value: v }; }, (e) => { out = { error: String(e) }; });
      while (true) {
        for (let i = 0; i < 150 && !out; i++) await null;
        if (out) break;
        const batch = queue; queue = [];
        trace.push(batch.map(([n, a]) => [n, a]));
        for (const [n, a, settle] of batch) {
          if (n === "val") { settle(copy(a[0])); continue; }
          const e = new ({ TypeError, RangeError }[a[1]] ?? Error)(a[0]);
          if (e.name !== a[1]) e.name = a[1];
          settle(e);
        }
      }
      return { trace, ...out };`);
    assert.equal(inside.ok, true, `seed ${s}: ${inside.error}`);
    const plain = copy(paused);
    assert.deepEqual({ ...inside.value, logs: inside.logs }, plain, `seed ${s}: ${code}`);
  }
  assert.ok(pauses > 120, String(pauses));
});

// ---------------------------------------------------------------- 3. Runtime: host calls
await test("Promise.all starts every host call before any finishes and keeps the argument order", async () => {
  const events = [];
  const load = async (id, ms) => { events.push(`start ${id}`); await sleep(ms); events.push(`end ${id}`); return id * 10; };
  const v = await value({ load }, `return Promise.all([load(1, 40), load(2, 5), 7, load(3, 20)])`);
  assert.deepEqual(v, [10, 20, 7, 30]);
  assert.deepEqual(events, ["start 1", "start 2", "start 3", "end 2", "end 3", "end 1"]);
});

await test("sequential awaits never overlap; calls grouped by hand do", async () => {
  let active = 0, most = 0;
  const work = async (x) => { most = Math.max(most, ++active); await sleep(3); active--; return x; };
  assert.equal(await value({ work }, `let s = 0; for (const n of [1, 2, 3]) s += await work(n); return s`), 6);
  assert.equal(most, 1);
  assert.equal(await value({ work }, `const p = [1, 2, 3].map((n) => work(n)); let s = 0; for (const q of p) s += await q; return s`), 6);
  assert.equal(most, 3);
});

await test("Promise.all rejects with the first failure while the other host calls still complete", async () => {
  const done = [];
  const v = await value({
    good: async (x) => { await sleep(5); done.push(x); return x; },
    bad: async (m) => { throw new RangeError(m); },
  }, `let first; try { await Promise.all([good("a"), bad("one"), bad("two"), good("b")]); } catch (e) { first = e.name + ":" + e.message; }
      const all = await Promise.allSettled([good("c"), bad("three")]);
      return [first, all.map((r) => r.status + "/" + (r.value ?? r.reason.message))];`);
  assert.deepEqual(v, ["RangeError:one", ["fulfilled/c", "rejected/three"]]);
  assert.deepEqual(done, ["a", "b", "c"]);
});

await test("a rejected host call that nobody awaits is harmless on both sides", async () => {
  const v = await value({ bad: async () => { throw new Error("ignored"); }, good: async () => "fine" },
    `bad(); const p = bad(); const g = await good(); let late; try { await p; } catch (e) { late = e.message; } return [g, late];`);
  assert.deepEqual(v, ["fine", "ignored"]);
});

await test("retry with fallback: failures from the host drive the script's control flow", async () => {
  const seen = [];
  const fetch_ = async (url, n) => { seen.push(`${url}#${n}`); if (url === "a" || n < 2) throw new TypeError(`${url} down (${n})`); return { url, n }; };
  const r = await run({ net: { fetch: fetch_ } }, `
    async function get(url) { let last; for (let n = 0; n < 3; n++) { try { return await net.fetch(url, n); } catch (e) { last = e; console.warn(e.message); } } throw last; }
    for (const u of ["a", "b"]) { try { return await get(u); } catch (e) { console.error("gave up", e instanceof TypeError); } }`);
  assert.deepEqual(r.value, { url: "b", n: 2 });
  assert.deepEqual(seen, ["a#0", "a#1", "a#2", "b#0", "b#1", "b#2"]);
  assert.deepEqual(r.logEntries.map((e) => `${e.level}:${e.text}`),
    ["warn:a down (0)", "warn:a down (1)", "warn:a down (2)", "error:gave up true", "warn:b down (0)", "warn:b down (1)"]);
});

await test("plain functions, returned promises and thenables are all valid async hosts", async () => {
  const v = await value({ plain: (a) => a + 1, thenable: () => ({ then: (r) => r("t") }), promised: () => Promise.resolve([1]) },
    `const p = plain(1); return [p instanceof Promise, await p, await thenable(), await promised()]`);
  assert.deepEqual(v, [true, 2, "t", [1]]);
});

await test("a synchronous throw in an async host rejects that one promise", async () => {
  const v = await value({ f: (x) => { if (x) throw new SyntaxError("now"); return "ok"; } },
    `return (await Promise.allSettled([f(1), f(0)])).map((r) => r.value ?? [r.reason.name, r.reason.message, r.reason instanceof SyntaxError])`);
  assert.deepEqual(v, [["SyntaxError", "now", true], "ok"]);
});

await test("host rejections that are not Errors become Errors with their text", async () => {
  const thrown = ["text", 42, null, undefined, { toString: () => "custom" }];
  const v = await value({ f: async (i) => { throw thrown[i]; } },
    `const out = []; for (let i = 0; i < 5; i++) { try { await f(i); } catch (e) { out.push([e instanceof Error, e.name, e.message]); } } return out`);
  assert.deepEqual(v, ["text", "42", "null", "undefined", "custom"].map((m) => [true, "Error", m]));
});

await test("an uncaught host error keeps its name, message and the logs before it", async () => {
  class DbError extends Error { name = "DbError"; }
  const r = await run({ q: async () => { throw new DbError("line 1\nline \"2\" é"); } }, `console.log("a"); try { await q(); } finally { console.log("b"); }`);
  assert.equal(r.ok, false);
  assert.deepEqual([r.errorKind, r.errorName, r.errorMessage, r.error, r.logs],
    ["runtime", "DbError", "line 1\nline \"2\" é", "DbError: line 1\nline \"2\" é", ["a", "b"]]);
  const empty = await run({ q: async () => { throw new RangeError(); } }, `await q()`);
  assert.deepEqual([empty.errorName, empty.errorMessage], ["RangeError", ""]);
});

await test("a host function can run another script, even in the same Runtime", async () => {
  const rt = Runtime.make({ globals: { depth: 0, sub: async (code) => { const r = await rt.execute(code); return r.ok ? r.value : `${r.errorName}!`; } } });
  const r = await rt.execute(`return [await sub("return 1 + await sub('return 41')"), await sub("x y"), await sub("null.z")]`);
  assert.deepEqual(r.value, [42, "SyntaxError!", "TypeError!"]);
});

await test("sync host functions called in callbacks run in script order between awaits", async () => {
  const seen = [];
  const r = await run({ tick: async () => { seen.push("tick"); } }, `
    [3, 1, 2].sort((a, b) => { emit("cmp"); return a - b; }).forEach((n) => emit(n));
    await tick(); class T { set v(x) { emit("set" + x); } } new T().v = 1; await tick(); emit("end");`, { syncFns: { emit: (x) => { seen.push(x); } } });
  assert.equal(r.ok, true, r.error);
  assert.deepEqual(seen.filter((x) => x !== "cmp"), [1, 2, 3, "tick", "set1", "tick", "end"]);
  assert.ok(seen.indexOf("cmp") === 0 && seen.lastIndexOf("cmp") < seen.indexOf(1));
});

await test("sync calls made before an uncaught error or a step limit still reach the host", async () => {
  for (const [end, kind] of [[`throw new Error("x")`, "runtime"], [`for (;;);`, "step_limit"], [`await new Promise(() => {})`, "pending"]]) {
    const seen = [];
    const r = await run({ f: async () => 1 }, `await f(); emit("last words"); ${end}`, { maxSteps: 50_000, syncFns: { emit: (x) => { seen.push(x); } } });
    assert.equal(r.ok, false);
    assert.equal(r.errorKind, kind === "pending" ? "stalled" : kind);
    assert.deepEqual(seen, ["last words"], end);
  }
});

await test("globals given as a factory are rebuilt for every run", async () => {
  let n = 0;
  const rt = createRuntime({ globals: () => { n++; const mine = n; return { run: mine, who: async () => mine }; } });
  const results = await Promise.all([1, 2, 3].map(() => rt.execute(`run += 100; globalThis.leak = (globalThis.leak ?? 0) + 1; return [run, await who(), leak]`)));
  assert.deepEqual(results.map((r) => r.value), [[101, 1, 1], [102, 2, 1], [103, 3, 1]]);
});

await test("60 interleaved executions of one Runtime stay independent", async () => {
  const r = rng(9);
  const rt = Runtime.make({ globals: { wait: async (id, i) => { await sleep(Math.floor(r() * 4)); if ((id + i) % 7 === 0) throw new Error(`${id}.${i}`); return id * i; } } });
  const code = (id) => `const id = ${id}; const m = new Map(); let bad = ""; for (let i = 0; i < 6; i++) { try { m.set(i, await wait(id, i)); } catch (e) { bad += e.message + ";"; } console.log(id, i); } return [[...m], bad];`;
  const out = await Promise.all([...Array(60).keys()].map((id) => rt.execute(code(id))));
  out.forEach((res, id) => {
    const good = [], bad = [];
    for (let i = 0; i < 6; i++) (id + i) % 7 === 0 ? bad.push(`${id}.${i};`) : good.push([i, id * i]);
    assert.deepEqual(res.value, [good, bad.join("")]);
    assert.deepEqual(res.logs, [0, 1, 2, 3, 4, 5].map((i) => `${id} ${i}`));
  });
});

// ---------------------------------------------------------------- 4. Marshalling
await test("6,000 doubles cross in both directions bit for bit, with the same text", async () => {
  const r = rng(5), dv = new DataView(new ArrayBuffer(8));
  const xs = [0, 5e-324, 2.2250738585072014e-308, Number.MAX_VALUE, 2 ** 53 + 2, 1e21, 1e-7, 123456789012345680000, 0.1 + 0.2, 2 ** 31, -(2 ** 31) - 1, 2 ** 63, 2 ** 64];
  while (xs.length < 6000) {
    dv.setUint32(0, r() * 2 ** 32); dv.setUint32(4, r() * 2 ** 32);
    if (Number.isFinite(dv.getFloat64(0))) xs.push(dv.getFloat64(0));
    xs.push(Math.round(r() * 1e9) / 1e4, Math.trunc((r() - 0.5) * 2 ** 60));
  }
  let text, back;
  const v = await value({ get: async () => xs, put: async (t, y) => { text = t; back = y; } }, `const x = await get(); await put(x.map(String), x); return x`);
  xs.forEach((x, i) => { assert.ok(Object.is(v[i], x) && Object.is(back[i], x), `${x} became ${v[i]}`); assert.equal(text[i], String(x)); });
});

await test("hostile text survives as argument, result, global, object key, log and error message", async () => {
  const parts = ["a", "\0", "\x1b", "\x01log\x02", "\u2028", "\u2029", "\uFEFF", "é", "中", "😀", "\"", "\\", "\\u0041", "</script>", "\x7f", "\u{10FFFF}", "\r\n", "{", "${x}", "`"];
  const r = rng(6);
  const xs = [...Array(400)].map(() => [...Array(Math.floor(r() * 7))].map(() => parts[Math.floor(r() * parts.length)]).join(""));
  let got;
  const res = await run({ xs, f: async () => xs, g: async (...a) => { got = a; }, bad: async (m) => { throw new Error(m); } }, `
    const x = await f(); await g(x, Object.fromEntries(x.map((k, i) => ["k" + k, k])));
    for (const s of x) console.info(s);
    const msgs = []; for (const s of x.slice(0, 50)) { try { await bad(s); } catch (e) { msgs.push(e.message); } }
    return [x, xs, x.map((s) => s.length), msgs];`);
  assert.equal(res.ok, true, res.error);
  assert.deepEqual(res.value, [xs, xs, xs.map((s) => s.length), xs.slice(0, 50)]);
  assert.deepEqual(got[0], xs);
  for (const s of xs) assert.equal(got[1]["k" + s], s);
  assert.deepEqual(res.logs, xs);
});

await test("host arguments follow JSON rules for values JSON cannot hold", async () => {
  let got;
  await value({ f: async (...a) => { got = a; } }, `
    class Q { constructor() { this.a = 1; } get hidden() { return 2; } m() {} }
    await f(NaN, -Infinity, -0, new Date(5), new Map([[1, 2]]), [undefined, () => 1], { u: undefined, n: NaN, f() {} }, new Q(), { toJSON() { return ["j"]; } }, undefined, new Uint8Array([7, 8]));`);
  assert.deepEqual(got, [null, null, 0, "1970-01-01T00:00:00.005Z", {}, [null, null], { n: null }, { a: 1 }, ["j"], undefined, { 0: 7, 1: 8 }]);
});

await test("host results follow JSON rules: dates, typed arrays, class instances, missing values", async () => {
  class P { constructor() { this.x = 1; } get y() { return 2; } }
  const results = [new Date(0), new Uint8Array([1, 2]), new P(), [undefined, NaN, -0], { a: undefined, b: null }, () => 1, "", 0, false];
  const v = await value({ f: async (i) => results[i] }, `const o = []; for (let i = 0; i < 9; i++) { const r = await f(i); o.push(r === undefined ? "undef" : r); } return o`);
  assert.deepEqual(v, ["1970-01-01T00:00:00.000Z", { 0: 1, 1: 2 }, { x: 1 }, [null, null, 0], { b: null }, "undef", "", 0, false]);
});

await test("keys such as __proto__ and constructor from the host are data, not prototypes", async () => {
  const evil = JSON.parse(`{"__proto__":{"admin":true},"constructor":1,"hasOwnProperty":2,"1":"i","0":"j"}`);
  const r = await run({ evil, f: async () => evil }, `const o = await f(); return [o.admin === undefined, evil.admin === undefined, ({}).admin === undefined, Object.keys(o), o]`);
  assert.deepEqual(r.value.slice(0, 4), [true, true, true, ["0", "1", "__proto__", "constructor", "hasOwnProperty"]]);
  assert.equal(JSON.stringify(r.value[4]), JSON.stringify(evil));
});

await test("neither side can change the other's objects", async () => {
  const shared = { list: [1], n: { v: 1 } };
  const rt = Runtime.make({ globals: { shared, take: async (o) => { o.list.push("host"); o.n = null; return shared; } } });
  const r = await rt.execute(`shared.list.push("guest"); const back = await take(shared); back.n.v = 5; return [shared, back]`);
  assert.deepEqual(r.value, [{ list: [1, "guest"], n: { v: 1 } }, { list: [1], n: { v: 5 } }]);
  assert.deepEqual(shared, { list: [1], n: { v: 1 } });
  assert.deepEqual((await rt.execute(`return shared`)).value, shared);
});

await test("an argument whose getter or toJSON throws fails in the script, and the host is not called", async () => {
  let calls = 0;
  const v = await value({ f: async () => ++calls }, `const o = [];
    for (const bad of [{ get a() { throw new RangeError("ga"); } }, { toJSON() { throw 7; } }]) { try { await f(bad); } catch (e) { o.push(e.name ?? e); } } return [o, await f({})]`);
  assert.deepEqual(v, [["RangeError", 7], 1]);
});

await test("a 900 KB argument, result and log line pass through one execution", async () => {
  let calls = 0;
  const r = await run({ twice: async (x) => { calls++; return x + x; } }, `console.log("L".repeat(300000)); const v = await twice("é".repeat(225000)); return v + "!"`);
  assert.equal(r.ok, true, r.error);
  assert.deepEqual([r.value.length, r.value === "é".repeat(450000) + "!", r.logs[0].length, calls], [450001, true, 300000, 1]);
});

await test("namespaces with awkward names, data globals and empty objects are all reachable", async () => {
  const v = await value({ t: { "a\"b": async () => 1, "x-y": async () => 2, "é": async () => 3 }, e: {}, list: [1, { z: 2 }], none: null },
    `return [await t['a"b'](), await t["x-y"](), await t["é"](), Object.keys(e), list[1].z, none, Object.keys(t).length]`);
  assert.deepEqual(v, [1, 2, 3, [], 2, null, 3]);
});

await test("no host object leaks into the sandbox, not even from inside a host callback", async () => {
  const names = ["process", "require", "module", "fetch", "setTimeout", "setImmediate", "WebAssembly", "Bun", "Deno", "window", "self", "global", "XMLHttpRequest", "performance", "crypto", "Buffer"];
  const v = await value({ f: async () => ({ a: 1 }) }, `const o = await f(); const e = await f.constructor; return [${names.map((n) => `typeof ${n}`)}, Object.keys(globalThis)]`);
  assert.deepEqual(v, [...names.map(() => "undefined"), []]);
  const escape = await run({ f: async () => ({}) }, `const o = await f(); return o.constructor.constructor("return process")()`);
  assert.equal(escape.ok, false);
  // There is a `Function`, and what leads to it, but nothing makes code from text
  for (const how of ["Function('return process')()", "new Function('return process')()", "(async () => {}).constructor('return process')()",
    "(function* () {}).constructor('return process')().next()", "Reflect.construct(Function, ['return process'])()", "Function.bind(null, 'return process')()()", "o.f.constructor('return process')()"]) {
    const r = await run({ f: async () => ({}) }, `const o = { f: () => 1 }; return ${how}`);
    assert.equal(r.ok, false);
    assert.match(r.error, /Code generation from strings disallowed/);
  }
});

// ---------------------------------------------------------------- 5. Sandbox snapshots
await test("one snapshot can be resumed many times with different answers", async () => {
  const sb = await start(`const o = { n: 1, l: [] }; const v = await f(); o.n += v; o.l.push(v); return o`);
  const bytes = sb.toBytes(), [call] = sb.pendingCalls;
  for (const v of [1, 2, 3]) {
    assert.deepEqual(sb.step([ok(call, v)]).value, { n: 1 + v, l: [v] });
    assert.deepEqual((await Sandbox.fromBytes(bytes)).step([ok(call, v * 10)]).value, { n: 1 + v * 10, l: [v * 10] });
  }
  assert.deepEqual(sb.toBytes(), bytes);
  assert.equal(sb.status, "pending");
});

await test("saving and restoring twice gives the same bytes, and toBytes returns a private copy", async () => {
  const sb = await start(`const m = new Map([[1, { a: [1.5, "x"] }]]); await f(); return m.get(1)`);
  const a = sb.toBytes(), once = (await Sandbox.fromBytes(a)).toBytes();
  assert.deepEqual(once, a);
  a.fill(0);
  assert.deepEqual(sb.step([ok(sb.pendingCalls[0])]).value, { a: [1.5, "x"] });
});

await test("snapshot v13 keeps constant array templates across a host call", async () => {
  const elements = Array.from({ length: 600 }, (_, i) => i).join(",");
  const sb = await start(`
    function make() { return [${elements}]; }
    const first = make();
    first[0] = -1;
    const index = await f();
    const next = make();
    return [first[0], next[0], next[index], next.length];
  `);
  const [call] = sb.pendingCalls;
  const bytes = sb.toBytes();
  assert.equal(new DataView(bytes.buffer, bytes.byteOffset).getUint32(4, true), 13);
  const restored = await Sandbox.fromBytes(bytes);
  const result = restored.step([ok(call, 599)]);
  assert.equal(result.ok, true, result.error);
  assert.deepEqual(result.value, [-1, 0, 599, 600]);
});

await test("snapshot v14 resumes a dense switch after a host call", async () => {
  const sb = await start(`
    switch (await f()) {
      case -2: return 3;
      case -1: return 5;
      case 0: return 7;
      case 1: return 11;
      case 2: return 13;
      case 3: return 17;
      default: return 19;
    }
  `);
  const bytes = sb.toBytes(), [call] = sb.pendingCalls;
  assert.equal(new DataView(bytes.buffer, bytes.byteOffset).getUint32(4, true), 14);
  for (const [input, expected] of [[-2, 3], [-0, 7], [3, 17], ["3", 19], [1.5, 19]]) {
    const restored = await Sandbox.fromBytes(bytes);
    const result = restored.step([ok(call, input)]);
    assert.equal(result.ok, true, result.error);
    assert.equal(result.value, expected);
  }
});

await test("snapshots without array templates still resume as v12; unsupported versions are refused", async () => {
  const sb = await Sandbox.start("return await host.f(1)", { namespaces: { host: [["f", 1]] } });
  const bytes = sb.toBytes();
  const header = new DataView(bytes.buffer, bytes.byteOffset);
  assert.equal(header.getUint32(4, true), 13);
  const [call] = sb.pendingCalls;
  // A snapshot with no constant array templates has the same payload in both versions.
  header.setUint32(4, 12, true);
  assert.equal((await Sandbox.fromBytes(bytes)).step([ok(call, 42)]).value, 42);
  for (const version of [3, 5, 7, 15]) {
    header.setUint32(4, version, true);
    const done = (await Sandbox.fromBytes(bytes)).step([ok(call, 1)]);
    assert.equal(done.ok, false);
    assert.match(done.error, new RegExp(`unsupported snapshot version ${version}`));
  }
});

await test("fromBytes takes Uint8Array, ArrayBuffer, Buffer and a view into a larger buffer", async () => {
  const sb = await start(`return (await f()) + 1`), b = sb.toBytes(), [call] = sb.pendingCalls;
  const big = new Uint8Array(b.length + 9); big.set(b, 5);
  for (const src of [b, b.buffer.slice(b.byteOffset, b.byteOffset + b.length), Buffer.from(b), big.subarray(5, 5 + b.length)]) {
    assert.equal((await Sandbox.fromBytes(src)).step([ok(call, 1)]).value, 2);
  }
});

await test("a snapshot resumes in another process", async () => {
  const sb = await start(`class A { constructor(x) { this.x = x; } get d() { return this.x * 2; } } const a = new A(4); let s = "é"; const re = /b(?<n>\\d)/y; re.lastIndex = 1;
    const v = await f(); return [a.d + v.k, s, re.exec("ab7").groups.n, a instanceof A]`);
  const child = `import { Sandbox } from ${JSON.stringify(new URL("./dist/index.js", import.meta.url).href)};
    const s = await Sandbox.fromBytes(Buffer.from(process.env.SNAP, "base64"));
    console.log(JSON.stringify(s.step([{ promiseId: +process.env.PID_, ok: true, value: { k: 1 } }]).value));`;
  const args = typeof Bun !== "undefined" ? ["--no-install", "-e", child] : ["--input-type=module", "-e", child];
  const p = spawnSync(process.execPath, args, { cwd: fileURLToPath(new URL(".", import.meta.url)), timeout: 10_000, encoding: "utf8",
    env: { ...process.env, SNAP: Buffer.from(sb.toBytes()).toString("base64"), PID_: String(sb.pendingCalls[0].promiseId) } });
  assert.equal(p.stdout.trim(), `[9,"é","7",true]`, p.stderr);
});

await test("answers may arrive one by one, out of order, across restores", async () => {
  let sb = await start(`const log = []; const a = f("a").then((v) => log.push(v)), b = g("b").then((v) => log.push(v)); await Promise.all([a, b]); return log`);
  const [a, b] = sb.pendingCalls;
  assert.deepEqual([a.fnName, a.args, b.fnName, b.args], ["f", ["a"], "g", ["b"]]);
  sb = (await reload(sb)).step([ok(b, "B")]);
  assert.deepEqual([sb.status, sb.pendingCalls], ["pending", []]);
  sb = (await reload(sb)).step([]);
  assert.equal(sb.status, "pending");
  assert.deepEqual((await reload(sb)).step([ok(a, "A")]).value, ["B", "A"]);
});

await test("Promise.race with low-level stepping is won by the first answer", async () => {
  const sb = await start(`const w = await Promise.race([f(), g()]); return "won by " + w`);
  const [slow, fast] = sb.pendingCalls;
  assert.equal(sb.step([ok(fast, "fast")]).value, "won by fast");
  assert.equal(sb.step([ok(slow, "slow")]).value, "won by slow");
  assert.equal(sb.step([{ promiseId: fast.promiseId, ok: false, error: "broke", errorName: "TypeError" }]).error, "TypeError: broke");
});

await test("a call is settled once: repeated, late and unknown answers change nothing", async () => {
  const sb = await start(`const a = await f(); const b = await g(); return [a, b]`), [c1] = sb.pendingCalls;
  let s2 = sb.step([ok(c1, 1), ok(c1, 2), { promiseId: c1.promiseId, ok: false, error: "x" }, ok({ promiseId: 4_000_000 }, 3)]);
  const [c2] = s2.pendingCalls;
  assert.notEqual(c2.promiseId, c1.promiseId);
  s2 = s2.step([ok(c1, 99)]);
  assert.equal(s2.status, "pending");
  assert.deepEqual(s2.step([ok(c2, 5)]).value, [1, 5]);
});

await test("late answers to forgotten calls cannot settle promises made after garbage collection", async () => {
  let sb = await start(`(() => { for (let i = 0; i < 25; i++) f(i); })(); await g();
    let junk; for (let i = 0; i < 60000; i++) junk = [{ i }, "s" + i];
    const waits = []; for (let i = 0; i < 60; i++) waits.push(new Promise(() => {}));
    return Promise.race([...waits, g("real")]);`);
  const old = sb.pendingCalls.filter((c) => c.fnName === "f"), first = sb.pendingCalls.find((c) => c.fnName === "g");
  assert.equal(old.length, 25);
  sb = (await reload(sb)).step([ok(first)]);
  const [real] = sb.pendingCalls;
  sb = (await reload(sb)).step(old.map((c) => ok(c, "stale")));
  assert.equal(sb.status, "pending");
  assert.equal(sb.step([ok(real, "right")]).value, "right");
});

await test("resolve functions kept after their promise is collected do not settle another promise", async () => {
  const v = await value({ f: async () => 1 }, `const go = []; for (let i = 0; i < 30; i++) new Promise((r) => { go.push(r); });
    let junk; for (let i = 0; i < 60000; i++) junk = [{ i }]; await f(); for (let i = 0; i < 60000; i++) junk = [{ i }];
    const fresh = []; for (let i = 0; i < 60; i++) fresh.push(new Promise(() => {}));
    go.forEach((g, i) => g("wrong" + i));
    return Promise.race([...fresh, (async () => { for (let i = 0; i < 50; i++) await null; return "right"; })()]);`);
  assert.equal(v, "right");
});

await test("1,500 damaged snapshots are all refused with an error, and the engine keeps working", async () => {
  const sb = await start(`const m = new Map([["a", { b: [1, 2, 3] }]]); class A { x = 1 } const a = new A(); const v = await f(); return [m.get("a"), a.x, v]`);
  const good = sb.toBytes(), [call] = sb.pendingCalls, r = rng(3);
  for (let i = 0; i < 1500; i++) {
    let d = good.slice();
    if (i % 3 === 0) d[Math.floor(r() * d.length)] ^= 1 << Math.floor(r() * 8);
    else if (i % 3 === 1) d = d.slice(0, 1 + Math.floor(r() * (d.length - 1)));
    else { d = new Uint8Array(good.length + 1 + Math.floor(r() * 9)); d.set(good); }
    const s = (await Sandbox.fromBytes(d)).step([ok(call, 1)]);
    assert.equal(s.status, "error", `case ${i}`);
    assert.equal(s.errorName, "BadBytecodeError");
    assert.match(s.error, /snapshot/);
  }
  assert.deepEqual(sb.step([ok(call, 1)]).value, [{ b: [1, 2, 3] }, 1, 1]);
});

await test("empty bytes and finished sandboxes cannot be stepped", async () => {
  const empty = await Sandbox.fromBytes(new Uint8Array(0));
  assert.throws(() => empty.step([]), /without a suspended snapshot/);
  const done = await start(`return 1`);
  assert.deepEqual([done.done, done.ok, done.value, done.toBytes().length], [true, true, 1, 0]);
  assert.throws(() => done.step([]), /without a suspended snapshot/);
});

await test("status, done, ok and the error fields describe every way a script can end", async () => {
  const seen = {};
  for (const [k, code] of Object.entries({ ok: `return 1`, rejected: `throw new RangeError("r")`, syntax: `return (`, stalled: `await new Promise(() => {})`, steps: `for (;;);` })) {
    const s = await start(code, { maxSteps: 10_000 });
    seen[k] = [s.status, s.done, s.ok, s.errorKind, s.errorName];
  }
  assert.deepEqual(seen, { ok: ["ok", true, true, undefined, undefined], rejected: ["rejected", true, false, "runtime", "RangeError"], syntax: ["error", true, false, "syntax", "SyntaxError"],
    stalled: ["error", true, false, "stalled", "StalledError"], steps: ["error", true, false, "step_limit", "StepLimitError"] });
});

await test("sync functions registered with Sandbox.start are flagged and flushed at the end", async () => {
  const sb = await start(`emit("a", undefined); ui.show(1); const p = f(2); emit("b"); await p; emit("c"); return 3`, { syncFns: [["emit", 7]], syncNamespaces: { ui: [["show", 8]] } });
  assert.deepEqual(sb.pendingCalls.map((c) => [c.fnName, c.fnId, c.sync, c.args]), [["emit", 7, true, ["a", undefined]], ["show", 8, true, [1]], ["f", 1, false, [2]], ["emit", 7, true, ["b"]]]);
  const end = (await reload(sb)).step(sb.pendingCalls.map((c) => ok(c)));
  assert.equal(end.value, 3);
  assert.deepEqual(end.syncCalls.map((c) => [c.fnName, c.args]), [["emit", ["c"]]]);
});

await test("logs accumulate over step() and start empty after fromBytes()", async () => {
  const sb = await start(`console.log("one"); await f(); console.warn("two"); await f(); console.log("three", { a: 1 }, [1, 2], null, undefined)`);
  const s2 = sb.step([ok(sb.pendingCalls[0])]);
  assert.deepEqual(s2.logs, ["one", "two"]);
  const s3 = (await reload(s2)).step([ok(s2.pendingCalls[0])]);
  assert.deepEqual(s3.logs, ["three [object Object] 1,2 null undefined"]);
  assert.deepEqual(s2.step([ok(s2.pendingCalls[0])]).logEntries.map((e) => e.level), ["log", "warn", "log"]);
  assert.deepEqual(sb.logs, ["one"]);
});

// ---------------------------------------------------------------- 6. Limits
await test("maxSteps is one budget for the whole script, however often it is saved", async () => {
  const code = `let n = 0; for (;;) { for (let i = 0; i < 100; i++); await f(); console.log(++n); }`;
  const hopsWith = async (restore) => {
    let sb = await start(code, { maxSteps: 20_000 }), hops = 0;
    while (sb.status === "pending") { const [c] = sb.pendingCalls; if (restore) sb = await reload(sb); sb = sb.step([ok(c)]); assert.ok(++hops < 1000); }
    assert.equal(sb.errorKind, "step_limit");
    return hops;
  };
  const plain = await hopsWith(false);
  assert.ok(plain > 20 && plain < 200, String(plain));
  assert.equal(await hopsWith(true), plain);
});

await test("the exact step count of a script does not depend on runs, workers or data around it", async () => {
  const need = async (opts) => {
    let lo = 1, hi = 20_000;
    while (lo < hi) { const m = (lo + hi) >> 1; if ((await run({ f: async () => 1 }, `let i = 0; for (; i < 100; i++); await f(); for (; i < 200; i++); return i`, opts, { maxSteps: m })).ok) hi = m; else lo = m + 1; }
    return lo;
  };
  const a = await need({});
  assert.ok(a > 100 && a < 5000, String(a));
  assert.equal(await need({ syncFns: { x: () => 1 }, exit: true, determinism: { seed: 1 } }), a);
  assert.equal((await run({ f: async () => 1 }, `let i = 0; for (; i < 100; i++); await f(); for (; i < 200; i++); return i`, {}, { maxSteps: a, worker: true })).ok, true);
  assert.equal((await run({ f: async () => 1 }, `let i = 0; for (; i < 100; i++); await f(); for (; i < 200; i++); return i`, {}, { maxSteps: a - 1, worker: true })).errorKind, "step_limit");
});

await test("maxMemoryBytes counts what the host sends, over many small answers or in one large one", async () => {
  let sent = 0;
  const many = await run({ f: async () => { sent++; return "x".repeat(50_000); } }, `const a = []; for (;;) a.push(await f());`, { maxMemoryBytes: 1 << 20 });
  assert.equal(many.errorKind, "memory");
  assert.ok(sent > 5 && sent <= 22, String(sent));
  const once = await run({ f: async () => "x".repeat(5e6) }, `try { return (await f()).length; } catch { return "caught"; }`, { maxMemoryBytes: 1 << 20 });
  assert.equal(once.errorKind, "memory");
  // Garbage is given back, so the same traffic without keeping it is fine
  assert.equal(await value({ f: async () => "x".repeat(50_000) }, `let n = 0; for (let i = 0; i < 100; i++) n += (await f()).length; return n`, { maxMemoryBytes: 1 << 20 }), 5_000_000);
});

await test("logs, queued host calls and pending promises are paid for by the memory limit", async () => {
  for (const loop of [`console.log("x".repeat(1e5))`, `f("abcdefgh")`, `new Promise(() => {}).then(() => 1)`, `keep.push(new Promise(() => {}))`]) {
    const r = await start(`const keep = []; for (;;) { ${loop}; }`, { maxMemoryBytes: 4 << 20, maxSteps: 1e7 });
    assert.ok(["memory", "step_limit"].includes(r.errorKind), `${loop}: ${r.error}`);
    if (!loop.startsWith("new")) assert.equal(r.errorKind, "memory", loop);
  }
});

await test("limit errors cannot be caught by try, finally, catch() or allSettled", async () => {
  for (const code of [`try { for (;;); } catch { return "escaped"; }`, `try { for (;;); } finally { return "escaped"; }`,
    `return (async () => { for (;;); })().catch(() => "escaped")`, `return Promise.allSettled([(async () => { await f(); for (;;); })()])`]) {
    const r = await run({ f: async () => 1 }, code, { maxSteps: 20_000 });
    assert.equal(r.errorKind, "step_limit", `${code}: ${show(r)}`);
  }
});

await test("odd limit values are clamped, never treated as unlimited", async () => {
  const steps = async (maxSteps) => { const r = await evalSync(`let i = 0; for (; i < 1000; i++); i`, { maxSteps }); return r.ok ? r.value : r.errorKind; };
  assert.deepEqual([await steps(0), await steps(-5), await steps(0.5), await steps("500"), await steps(Infinity), await steps(2 ** 32 + 5)], ["step_limit", "step_limit", "step_limit", "step_limit", 1000, 1000]);
  assert.equal((await evalSync(`"a".repeat(1e5)`, { maxMemoryBytes: -1 })).errorKind, "memory");
  assert.equal((await evalSync(`"a".repeat(1e8)`, { maxMemoryBytes: NaN })).errorKind, "memory");
});

await test("timeoutMs covers time spent in host functions, in a worker and in process", async () => {
  for (const [worker, timeoutMs] of [[true, 1500], [false, 300]]) {
    const t0 = Date.now();
    const r = await run({ quick: async () => 1, hang: () => new Promise(() => {}) }, `console.log("up"); await quick(); console.log("still"); await hang(); return 1`, { worker }, { timeoutMs });
    const ms = Date.now() - t0;
    assert.deepEqual([r.ok, r.errorKind, r.errorName, r.logs], [false, "timeout", "TimeoutError", ["up", "still"]]);
    assert.ok(ms >= timeoutMs - 50 && ms < timeoutMs + 3000, `${ms} ms`);
  }
});

await test("AbortSignal reasons: Error, string, none, and AbortSignal.timeout", async () => {
  const out = [];
  for (const why of [new RangeError("why"), "text", undefined]) {
    const ac = new AbortController(); setTimeout(() => ac.abort(why), 5);
    const r = await run({ hang: () => new Promise(() => {}) }, `await hang()`, { worker: false }, { signal: ac.signal });
    out.push([r.ok, r.errorKind, r.errorName, r.errorMessage]);
  }
  assert.deepEqual(out.slice(0, 2), [[false, "timeout", "RangeError", "why"], [false, "timeout", "AbortError", "text"]]);
  assert.deepEqual(out[2].slice(0, 3), [false, "timeout", "AbortError"]);
  const t = await run({ hang: () => new Promise(() => {}) }, `await hang()`, {}, { signal: AbortSignal.timeout(30) });
  assert.deepEqual([t.errorKind, t.errorName], ["timeout", "TimeoutError"]);
});

await test("one AbortSignal stops only the runs that use it, before or during a host call", async () => {
  const ac = new AbortController();
  let calls = 0;
  const rt = Runtime.make({ worker: false, globals: { nap: async (n) => { calls++; await sleep(n); return n; } } });
  const pending = [rt.execute(`return await nap(2000)`, { signal: ac.signal }), rt.execute(`for (;;) await nap(1)`, { signal: ac.signal, maxSteps: 1e9 }), rt.execute(`return await nap(40)`)];
  await sleep(20); ac.abort();
  const [a, b, c] = await Promise.all(pending);
  assert.deepEqual([a.errorName, b.errorName, c.value], ["AbortError", "AbortError", 40]);
  calls = 0;
  assert.equal((await rt.execute(`await nap(1)`, { signal: ac.signal })).ok, false);
  assert.equal(calls, 0);
});

await test("worker and in-process runs give identical results", async () => {
  const code = `const r = [Math.random(), Date.now()]; emit("s"); for (const n of [1, 2]) { try { r.push(await f(n)); } catch (e) { r.push(e.name + e.message); } } console.warn("w", r.length); emit("t"); return r`;
  const seen = [];
  const opts = { determinism: { nowMs: 1e12, seed: 4 }, syncFns: { emit: (x) => { seen.push(x); } } };
  const f = async (n) => { if (n === 2) throw new TypeError("two"); return { n, u: undefined }; };
  const [a, b] = [await run({ f }, code, opts, { worker: false }), await run({ f }, code, opts, { worker: true })];
  assert.equal(a.ok, true, a.error);
  assert.deepEqual(b, a);
  assert.deepEqual(seen, ["s", "t", "s", "t"]);
  assert.deepEqual(await evalSync(`null.x`, { worker: true }), await evalSync(`null.x`));
});

await test("thousands of finished, failed and abandoned scripts do not grow the engine's memory", async () => {
  const engine = await init();
  const round = async () => {
    for (let i = 0; i < 150; i++) {
      await evalSync(`const a = []; for (let i = 0; i < 1500; i++) a.push({ i }); a.length`);
      await evalSync(`const a = []; while (1) a.push("x" + a.length)`, { maxMemoryBytes: 1 << 19 });
      await evalSync(`let x = ;`);
      const sb = await start(`const big = "y".repeat(1e5); await f(); await g()`);
      sb.step([{ promiseId: sb.pendingCalls[0].promiseId, ok: false, error: "x" }]); // the snapshot is dropped here
    }
  };
  await round(); await round();
  const before = engine.memory.buffer.byteLength;
  await round(); await round();
  assert.ok(engine.memory.buffer.byteLength <= before + (2 << 20), `${before} -> ${engine.memory.buffer.byteLength}`);
});

// ---------------------------------------------------------------- 7. Determinism, exit, options
await test("a pinned clock and seed give the same run whether or not it is saved and restored", async () => {
  const code = `const r = [Math.random()]; const d = new Date(); await f(); r.push(Math.random(), Date.now() - d, new Date().toISOString()); await f(); r.push([1, 2, 3, 4].map(() => Math.floor(Math.random() * 100))); return r`;
  const go = async (restore) => {
    let sb = await start(code, { determinism: { nowMs: 951_782_400_000, seed: 42 } });
    while (sb.status === "pending") { const [c] = sb.pendingCalls; if (restore) sb = await reload(sb); await sleep(3); sb = sb.step([ok(c)]); }
    return sb.value;
  };
  const a = await go(false);
  assert.deepEqual(await go(true), a);
  assert.deepEqual(a.slice(2, 4), [0, "2000-02-29T00:00:00.000Z"]);
  assert.equal(new Set([a[0], a[1]]).size, 2);
});

await test("seeds 0, 1, -1 and 2^53-1 give different streams of numbers in [0, 1)", async () => {
  const firsts = new Set();
  for (const seed of [0, 1, -1, Number.MAX_SAFE_INTEGER]) {
    const r = await evalSync(`const a = []; for (let i = 0; i < 2000; i++) a.push(Math.random()); [a[0], a.every((x) => x >= 0 && x < 1), a.reduce((s, x) => s + x, 0) / 2000, new Set(a).size]`, { determinism: { seed } });
    firsts.add(r.value[0]);
    assert.equal(r.value[1], true);
    assert.ok(Math.abs(r.value[2] - 0.5) < 0.05, `mean ${r.value[2]}`);
    assert.equal(r.value[3], 2000);
  }
  assert.equal(firsts.size, 4);
});

await test("determinism options of one execution override those of the Runtime field by field", async () => {
  const rt = Runtime.make({ determinism: { nowMs: 1000, seed: 1 } });
  const code = `return [Date.now(), Math.random()]`;
  const [a, b, c] = [await rt.execute(code), await rt.execute(code, { determinism: { nowMs: 0 } }), await rt.execute(code, { determinism: { seed: 2 } })].map((r) => r.value);
  assert.deepEqual([a[0], b[0], c[0]], [1000, 0, 1000]);
  assert.equal(b[1], a[1]);
  assert.notEqual(c[1], a[1]);
});

await test("exit stops the script from inside callbacks, promise handlers and finally blocks", async () => {
  for (const [code, want] of [
    [`await f(); [3, 1, 2].sort(() => quit("sort")); return 1`, "sort"],
    [`f().then((v) => quit(v + 1)).catch(() => 0); await g(); return "no"`, 2],
    [`try { await f(); quit({ a: [1] }); } catch { return "no"; } finally { console.log("never"); }`, { a: [1] }],
    [`await Promise.all([f(), (async () => { await f(); quit("all"); })()]); return "no"`, "all"],
    [`"a".replace(/a/, () => { quit(undefined); }); return "no"`, undefined],
  ]) {
    const r = await run({ f: async () => 1, g: async () => 1 }, code, { exit: "quit" });
    assert.deepEqual([r.ok, r.exited, r.value, r.logs], [true, true, want, []], code);
  }
});

await test("without the exit option there is no exit, and a custom name replaces the default one", async () => {
  assert.equal(await value({}, `return typeof exit`), "undefined");
  assert.equal(await value({}, `return typeof exit + typeof quit`, { exit: "quit" }), "undefinedfunction");
  const hook = [];
  const r = await Runtime.make({ syncFns: { exit: (v) => { hook.push(v); throw new RangeError("from hook"); } } }).execute(`exit(1)`);
  assert.deepEqual([hook, r.ok, r.errorName, r.errorMessage], [[1], false, "RangeError", "from hook"]);
});

await test("the wasm option accepts bytes and a compiled module, also for restoring", async () => {
  const bytes = await readFile(new URL("./dist/bloodjs.wasm", import.meta.url));
  const wasm = await WebAssembly.compile(bytes);
  assert.equal((await evalSync(`6 * 7`, { wasm: bytes })).value, 42);
  const sb = await start(`return (await f()) * 2`, { wasm });
  assert.equal((await Sandbox.fromBytes(sb.toBytes())).step([ok(sb.pendingCalls[0], 4)]).value, 8);
  assert.equal((await Sandbox.fromBytes(sb.toBytes(), { wasm })).step([ok(sb.pendingCalls[0], 5)]).value, 10);
});

// ---------------------------------------------------------------- 8. Host calls, limits and promises: harder cases
await test("Runtime: Promise.race between host calls is won by the call that finishes first", async () => {
  assert.equal(await value({ slow: () => sleep(60, "slow"), fast: () => sleep(1, "fast") }, `return await Promise.race([slow(), fast()])`), "fast");
});
await test("Runtime: Promise.race with a host call that never finishes still settles", async () => {
  assert.equal(await value({ hang: () => new Promise(() => {}), fast: async () => "fast" }, `return await Promise.race([hang(), fast()])`), "fast");
});
await test("Runtime: a chain of quick host calls does not wait for an unrelated slow one", async () => {
  const seen = [];
  await value({ slow: async () => { await sleep(60); seen.push("slow"); }, step: async (n) => { seen.push(n); } }, `await Promise.all([slow(), (async () => { for (const n of [1, 2, 3]) await step(n); })()])`);
  assert.deepEqual(seen, [1, 2, 3, "slow"]);
});
await test("Runtime: an async host call that is not awaited still reaches the host", async () => {
  const seen = [];
  assert.equal(await value({ save: async (x) => { seen.push(x); } }, `save(1); return 2`), 2);
  assert.deepEqual(seen, [1]);
});
await test("Runtime: async and sync host functions are entered in script order", async () => {
  const seen = [];
  await value({ a: async (x) => { seen.push(x); } }, `const p = a(1); s(2); const q = a(3); s(4); await p; await q`, { syncFns: { s: (x) => { seen.push(x); } } });
  assert.deepEqual(seen, [1, 2, 3, 4]);
});
await test("Promise.prototype.finally waits for the promise its callback returns", async () => {
  await sameRun(`const log = []; const r = await val(1).finally(async () => { await val("cleanup"); log.push("cleaned"); }); return [r, log]`, "all", 1);
});
await test("Promise.prototype.finally rejects when its callback returns a rejected promise", async () => {
  await sameRun(`try { return await val(1).finally(() => boom("cleanup failed")); } catch (e) { return e.message; }`, "all", 1);
});
await test("new Promise without a function throws a TypeError", async () => {
  await sameRun(`await val(0); const o = []; for (const x of [undefined, 1, {}]) { try { new Promise(x); o.push("made"); } catch (e) { o.push(e.name); } } return o`, "all", 1);
});
await test("a then getter is run when a promise adopts the object, and rejects it when it throws", async () => {
  await sameRun(`await val(0); const own = await { get then() { return (r) => r("own"); } }; class T { get then() { return (r) => r("class"); } } const cls = await new T();
    try { await { get then() { throw new Error("getter"); } }; return [own, cls, "none"]; } catch (e) { return [own, cls, e.message]; }`, "all", 1);
});
await test("a host result JSON cannot hold (BigInt) becomes a rejection, and execute() never throws", async () => {
  assert.equal(await value({ f: async () => 1n }, `try { return await f(); } catch (e) { return e.name; }`), "TypeError");
});
await test("a circular host result becomes a rejection, and execute() never throws", async () => {
  const o = {}; o.o = o;
  assert.equal(await value({ f: async () => o }, `try { return await f(); } catch (e) { return e.name; }`), "TypeError");
});
await test("a host rejection value without a string form does not make execute() throw", async () => {
  assert.equal(await value({ f: async () => { throw Object.create(null); } }, `try { await f(); } catch (e) { return e instanceof Error; }`), true);
});
await test("a host error whose message is not a string can still be caught by the script", async () => {
  assert.equal(await value({ f: async () => { throw Object.assign(new Error("x"), { message: 5 }); } }, `try { await f(); } catch (e) { return String(e.message); }`), "5");
});
await test("a host result nested 150 levels deep can be caught or used by the script", async () => {
  let deep = 1; for (let i = 0; i < 150; i++) deep = [deep];
  assert.equal(await value({ f: async () => deep }, `try { await f(); return "used"; } catch { return "caught"; }`).then((v) => typeof v), "string");
});
await test("an async function in syncFns that rejects at the end of a script is not an unhandled rejection", async () => {
  await run({}, `emit(1); return 1`, { syncFns: { emit: async () => { throw new Error("late"); } } });
  await sleep(5);
});
await test("a sync host error the script handles does not fail the script when it is the last call", async () => {
  const opts = { syncFns: { emit: () => { throw new Error("late"); } } };
  assert.equal(await value({ f: async () => 1 }, `emit(1).catch(() => {}); await f(); return 1`, opts), 1);
  assert.equal(await value({ f: async () => 1 }, `await f(); emit(1).catch(() => {}); return 1`, opts), 1);
});
await test("timeoutMs above 2^31 is a long timeout, not an immediate one", async () => {
  assert.equal(await value({ f: () => sleep(20, 1) }, `return await f()`, { worker: false }, { timeoutMs: 3e9 }), 1);
});
await test("execution options set to undefined keep the Runtime's limits and pinned clock", async () => {
  const over = { maxSteps: undefined, maxMemoryBytes: undefined, timeoutMs: undefined, determinism: { nowMs: undefined } };
  const go = async (opts, code) => { const r = await run({ f: () => sleep(200, 1) }, code, { worker: false, ...opts }, over); return r.ok ? r.value : r.errorKind; };
  assert.deepEqual([await go({ maxSteps: 1000 }, `let i = 0; while (i < 50000) i++; return i`), await go({ maxMemoryBytes: 1e6 }, `return "a".repeat(4e6).length`),
    await go({ timeoutMs: 30 }, `return await f()`), await go({ determinism: { nowMs: 1000 } }, `return Date.now()`)], ["step_limit", "memory", "timeout", 1000]);
});
await test("maxMemoryBytes: 0 is a limit, like maxSteps: 0", async () => {
  assert.equal((await evalSync(`"a".repeat(1e6).length`, { maxMemoryBytes: 0 })).ok, false);
});
await test("globals whose names need JSON escapes keep their names", async () => {
  assert.deepEqual((await evalSync(`[globalThis['a"b'], globalThis["c\\\\d"]]`, { globals: { "a\"b": 1, "c\\d": 2 } })).value, [1, 2]);
});
await test("logs beyond 4,096 lines between two host calls are kept or reported", async () => {
  const r = await evalSync(`for (let i = 0; i < 5000; i++) console.log(i)`);
  assert.ok(!r.ok || r.logs.length === 5000, `${r.logs.length} of 5000 lines, ok: ${r.ok}`);
});
await test("step() only settles promises that belong to host calls", async () => {
  const sb = await start(`await f(); return "finished"`);
  for (let id = 0; id < 6; id++) if (id !== sb.pendingCalls[0].promiseId) assert.notEqual(sb.step([ok({ promiseId: id }, "forged")]).status, "ok", `promise ${id}`);
});
await test("an answer delivered twice cannot settle a later host call", async () => {
  let sb = await start(`const got = []; for (let i = 0; i < 4; i++) got.push(await f(i)); return got`);
  const first = sb.pendingCalls[0];
  for (let i = 0; i < 3; i++) {
    sb = sb.step([ok(sb.pendingCalls[0], i)]);
    const again = sb.step([ok(first, "f(0) again")]);
    assert.deepEqual([again.status, again.pendingCalls], ["pending", []], `the old answer settled f(${sb.pendingCalls[0].args[0]})`);
  }
  assert.deepEqual(sb.step([ok(sb.pendingCalls[0], 3)]).value, [0, 1, 2, 3]);
});
await test("step() does not truncate promiseId to 32 bits", async () => {
  const sb = await start(`return await f()`);
  assert.notEqual(sb.step([ok({ promiseId: 2 ** 32 + sb.pendingCalls[0].promiseId }, "wrong call")]).value, "wrong call");
});
await test("Runtime: answers arrive in the order the host calls finish", async () => {
  for (const worker of [false, true]) {
    const order = await value({ f: (n) => sleep(n * 15, n) }, `const seen = []; await Promise.all([4, 1, 3, 2].map((n) => f(n).then((v) => seen.push(v)))); return seen`, { worker });
    assert.deepEqual(order, [1, 2, 3, 4]);
  }
});
await test("Runtime: the last calls of a script are made in order, however it ends, and are not waited for", async () => {
  for (const worker of [false, true]) {
    for (const [end, check] of [[`return 1`, (r) => r.value === 1], [`throw new Error("x")`, (r) => r.error === "Error: x"], [`exit(2)`, (r) => r.exited && r.value === 2], [`for (;;);`, (r) => r.errorKind === "step_limit"]]) {
      const seen = [];
      const later = async (x) => { seen.push(x); await sleep(1); throw new Error("nobody waits for this"); };
      const r = await within(5_000, run({ a: later, hang: (x) => { seen.push(x); return new Promise(() => {}); } }, `await a(0).catch(() => {}); a(1); s(2); hang(3); late({ 4: 4 }); ${end}`,
        { worker, exit: true, maxSteps: 50_000, syncFns: { s: (x) => { seen.push(x); }, late: later } }));
      assert.ok(check(r), `${end}: ${show(r)}`);
      assert.deepEqual(seen, [0, 1, 2, 3, { 4: 4 }], end);
    }
  }
  await sleep(10);
});
await test("Runtime: an error in a last sync call the script does not handle fails the run, after the other calls", async () => {
  const seen = [];
  const r = await run({}, `s(1); s(2); return 1`, { syncFns: { s: (x) => { seen.push(x); throw new RangeError(`no ${x}`); } } });
  assert.deepEqual([r.ok, r.error, seen], [false, "RangeError: no 1", [1, 2]]);
});
await test("host values and errors of any shape reach the script or reject the call", async () => {
  const nested = (n) => { let v = 1; for (let i = 0; i < n; i++) v = [v]; return v; };
  const cases = [
    [() => ({ 'a"b': 1, "c\\d": 2, "e\nf": 3 }), ["ok", { 'a"b': 1, "c\\d": 2, "e\nf": 3 }]],
    [() => () => 1, ["ok", undefined]],
    [() => ["[".repeat(300), '\\"['.repeat(200)], ["ok", ["[".repeat(300), '\\"['.repeat(200)]]],
    [() => nested(126), ["ok", nested(126)]],
    [() => nested(127), ["RangeError", "host value is nested more than 126 levels deep"]],
    [() => ({ get then() { throw new TypeError("getter"); } }), ["TypeError", "getter"]],
    [() => ({ toJSON() { throw new Error("toJSON"); } }), ["Error", "toJSON"]],
    [() => { throw Symbol("s"); }, ["Error", "Symbol(s)"]],
    [() => { throw Object.defineProperty(new Error("x"), "name", { get() { throw 1; } }); }, ["Error", "a value that has no text form was thrown"]],
  ];
  for (const [f, want] of cases) {
    assert.deepEqual(await value({ f }, `try { return ["ok", await f()]; } catch (e) { return [e.name, e.message]; }`), want[1] === undefined ? ["ok", null] : want);
  }
});
await test("a rejecting async exit hook and an odd abort reason do not reach the host as errors", async () => {
  assert.equal((await Runtime.make({ syncFns: { exit: async () => { throw new Error("hook"); } } }).execute(`exit(1)`)).value, 1);
  const stop = new AbortController();
  setTimeout(() => stop.abort(Object.create(null)), 5);
  assert.equal((await run({ f: () => sleep(1_000) }, `await f()`, { worker: false }, { signal: stop.signal })).errorName, "AbortError");
});
await test("an engine that fails gives a failed result, in a Worker too", async () => {
  // A module whose blood_alloc always returns 0
  const wasm = new WebAssembly.Module(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 7, 1, 96, 2, 127, 127, 1, 127, 3, 2, 1, 0, 5, 3, 1, 0, 1, 7, 24, 2, 6, 109, 101, 109, 111, 114, 121, 2, 0, 11,
    98, 108, 111, 111, 100, 95, 97, 108, 108, 111, 99, 0, 0, 10, 6, 1, 4, 0, 65, 0, 11]));
  for (const worker of [false, true]) {
    assert.equal((await run({}, `return 1`, { wasm, worker })).errorName, "InternalError");
    assert.equal((await evalSync(`1`, { wasm, worker })).errorName, "InternalError");
  }
});
await test("limits that are not numbers or null do not lift the Runtime's limits", async () => {
  for (const maxSteps of [null, undefined, NaN]) assert.equal((await run({}, `for (;;);`, { maxSteps: 5_000 }, { maxSteps })).errorKind, "step_limit");
  assert.equal((await evalSync(`"a".repeat(1e6).length`, { maxMemoryBytes: NaN })).errorKind, "memory");
});
await test("the logs of one run count towards the memory limit across host calls", async () => {
  const r = await run({ f: async () => 1 }, `for (;;) { console.log("x".repeat(200000)); await f(); }`, { maxMemoryBytes: 2 ** 21 });
  assert.equal(r.errorKind, "memory", r.error);
  assert.ok(r.logs.length > 5 && r.logs.length < 20, `${r.logs.length} lines`);
});
await test("finally keeps the outcome unless its callback fails, and waits for thenables", async () => {
  await sameRun(`const out = []; const p = (f) => f.then((v) => out.push(["ok", v]), (e) => out.push(["no", e.message ?? e]));
    await p(Promise.resolve(1).finally(() => 2)); await p(Promise.resolve([9]).finally([1, 2])); await p(Promise.reject(3).finally(() => val(4)));
    await p(Promise.resolve(1).finally(() => { throw new Error("c"); })); await p(Promise.reject(new Error("a")).finally(() => boom("b")));
    await p(Promise.resolve(1).finally(() => ({ then(r) { r(5); } }))); await p(Promise.resolve(1).finally(() => ({ then(r, j) { j(6); } })));
    const f = await Promise.resolve(() => 7).finally(() => val(8)); out.push(f()); return out`, "all", 1);
});
await test("a promise job keeps its promise and value alive while it collects garbage", async () => {
  assert.deepEqual(await value({}, `const junk = () => { let z; for (let i = 0; i < 60000; i++) z = [{ i, s: "x" + i }]; return z; }; let bad = 0, n = 0;
    const loop = () => n++ < 300 ? Promise.resolve({ t: "v" + n }).finally(() => { if (n % 30 === 0) junk(); }).then((v) => { if (v.t !== "v" + n) bad++; }).then(loop) : "done"; return [await loop(), bad]`,
    { maxMemoryBytes: 4e6, maxSteps: 2e8 }), ["done", 0]);
});
await test("a then getter runs once wherever a promise adopts the object", async () => {
  await sameRun(`await val(0); let n = 0; const o = (t) => ({ get then() { n++; if (t === "bad") throw new Error("bad"); return t; }, a: 1 }); const out = [];
    out.push((await o(undefined)).a, await Promise.all([o((r) => r(2))]), await (async () => o((r) => r(3)))(), await new Promise((r) => r(o((r) => r(4)))));
    out.push((await Promise.allSettled([o("bad"), 1])).map((x) => x.status)); try { await (async () => o("bad"))(); } catch (e) { out.push(e.message); }
    out.push(await new Promise((r) => { r({ get then() { r("late"); return undefined; }, a: 5 }); }).then((x) => x.a)); out.push(n); return out`, "all", 1);
});
await test("step() ignores answers to calls it does not know", async () => {
  const sb = await start(`return await f()`);
  for (const promiseId of [999, 2 ** 32, 2 ** 53 - 1]) {
    const same = sb.step([ok({ promiseId }, "?")]);
    assert.equal(same.status, "pending");
    assert.equal(same.step([ok(sb.pendingCalls[0], 1)]).value, 1);
  }
  const deep = JSON.parse("[".repeat(200) + "]".repeat(200));
  assert.throws(() => sb.step([ok(sb.pendingCalls[0], deep)]), RangeError);
  assert.equal(sb.step([ok(sb.pendingCalls[0], 1)]).value, 1);
});

// ---------------------------------------------------------------- 9. Known bugs
await test("Promise.all, race and allSettled settle one microtask after their inputs", async () => {
  await sameRun(`await val(0); const out = []; for (const k of ["all", "race", "allSettled"]) { const log = [], p = Promise[k]([1, 2]).then(() => log.push(k)); await Promise.all([p, Promise.resolve().then(() => log.push("then"))]); out.push(log); }
    return [out, await Promise.race([Promise.all([1]).then(() => "all"), Promise.resolve().then(() => "plain")])]`, "all", 1);
});
await test("a parameter default cannot read a parameter that is not initialised yet", async () => {
  await sameRun(`await val(0); const o = []; const x = 1; for (const f of [(a, b = b) => b, (a = b, b = 2) => a, (x = x) => x, (a = (() => b)(), b = 2) => a]) { try { o.push([f()]); } catch (e) { o.push(e.name); } } return o`, "all", 1);
});
await test("identifiers may contain letters outside ASCII", async () => {
  await sameRun(`const año = await val(1); const o = { é: 2 }; return año + o.é`, "all", 1);
});
await test("identifiers may contain \\u escapes", async () => {
  await sameRun("let \\u0061b = await val(1); return ab", "all", 1);
});
await test("a script that made 510,000 short-lived promises under the default limits resumes after a host call", async () => {
  assert.equal(await value({ f: async () => "back" }, `for (let i = 0; i < 510000; i++) Promise.resolve(i); return await f()`), "back");
});
await test("an object with 4,097 keys survives a host call when memory allows", async () => {
  assert.equal(await value({ f: async () => 1 }, `const o = {}; for (let i = 0; i < 4097; i++) o["p" + i] = i; await f(); return o.p4096`, { maxMemoryBytes: 2 ** 29 }), 4096);
});
await test("300,000 text keys fit in a Set with a 512 MB limit", async () => {
  const r = await evalSync(`const s = new Set(); for (let i = 0; i < 300000; i++) s.add("x" + i); s.size`, { maxMemoryBytes: 2 ** 29, maxSteps: 1e8 });
  assert.equal(r.value, 300000, r.error);
});
await test("300,000 text keys added to a Map and deleted again fit in the default limits", async () => {
  const r = await evalSync(`const m = new Map(); for (let i = 0; i < 300000; i++) { m.set("x" + i, i); m.delete("x" + i); } m.size`);
  assert.equal(r.value, 0, r.error);
});

console.log(`\n${runtimeName}: ${passed} passed, ${failed} failed, ${known} known bugs`);
process.exit(failed > 0 ? 1 : 0);
