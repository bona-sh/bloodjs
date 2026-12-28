#!/usr/bin/env node
// Compares what promise hooks see with Node: which promises an `await`, a `then`, a `finally`, a `Promise.all` or an
// async generator makes, in which order, and when their jobs start and end.
//
//   node conformance/promise_hooks.mjs [--bin ./bloodjs]
//
// Run it with Node 22.22.0, and not with a newer one: Pulse carries the library of that version, whose async hooks
// count on these very events, until it moves on (BONA-505). CI uses another version, so it does not run this. The output
// names the version it compared with.
//
// Each program writes a line such as `i2<1 r2 b3 on a3`: promise 2 was made for promise 1, 2 was settled, the job of 3
// starts, the program logs "on", and the job ends. Promises have numbers in the order in which the hooks first see them.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

const PULSE_NODE = "v22.22.0";
const at = process.argv.indexOf("--bin");
const bin = path.resolve(at < 0 ? "./bloodjs" : process.argv[at + 1]);

const CASES = {
 awaitNull: `async function f(){ log('in'); await null; log('on'); } f();`,
 awaitPromise: `const q=Promise.resolve(1); async function f(){ await q; log('on'); return 5 } f();`,
 awaitPending: `let r; const q=new Promise(a=>r=a); async function f(){ await q; log('on'); } f(); log('res'); r(1);`,
 awaitReject: `async function f(){ try { await Promise.reject(1) } catch { log('caught') } } f();`,
 awaitThrow: `async function f(){ await null; throw 1 } f().catch(()=>log('c'));`,
 throwNow: `async function f(){ throw 1 } f().catch(()=>log('c'));`,
 awaitThenable: `async function f(){ await {then(r){log('then');r(3)}}; log('on') } f();`,
 awaitTwice: `async function f(){ await 1; await 2; log('on') } f();`,
 nested: `async function g(){ await 1; return 2 } async function f(){ const x=await g(); log('x'+x) } f();`,
 returnPromise: `async function f(){ return Promise.resolve(7) } f().then(x=>log('x'+x));`,
 returnPending: `let r; async function f(){ return new Promise(a=>r=a) } f(); log('res'); r(1);`,
 resolveWithPromise: `const q=Promise.resolve(1); new Promise(r=>r(q)).then(()=>log('t'));`,
 resolveRejected: `const q=Promise.reject(1); new Promise(r=>r(q)).catch(()=>log('t'));`,
 thenReturnsPromise: `Promise.resolve(1).then(()=>Promise.resolve(2)).then(x=>log('x'+x));`,
 resolveThenable: `new Promise(r=>r({then(a){log('then');a(1)}})).then(()=>log('t'));`,
 thenPass: `Promise.resolve(1).then().then(null,()=>{}).then(x=>log('x'+x));`,
 thenThrow: `Promise.resolve(1).then(()=>{throw 2}).catch(()=>log('c'));`,
 finally: `Promise.resolve(1).finally(()=>log('f')).then(()=>log('t'));`,
 finallyReject: `Promise.reject(1).finally(()=>Promise.resolve(3)).catch(()=>log('t'));`,
 all: `Promise.all([1,Promise.resolve(2)]).then(()=>log('t'));`,
 allEmpty: `Promise.all([]).then(()=>log('t'));`,
 allSettled: `Promise.allSettled([1,Promise.reject(2)]).then(()=>log('t'));`,
 race: `Promise.race([1,Promise.resolve(2)]).then(()=>log('t'));`,
 any: `Promise.any([Promise.reject(1),Promise.resolve(2)]).then(()=>log('t'));`,
 withResolvers: `const w=Promise.withResolvers(); w.promise.then(()=>log('t')); w.resolve(1); w.resolve(2); w.reject(3);`,
 asyncGen: `async function* g(){ log('a'); yield 1; log('b'); await 3; return 2 } const i=g(); i.next().then(x=>{log('n'+x.value); return i.next()}).then(x=>log('n'+x.value));`,
 asyncGenQueue: `async function* g(){ yield 1; yield 2 } const i=g(); i.next(); i.next(); i.next();`,
 forAwait: `async function* g(){ yield 1; yield 2 } (async()=>{ for await (const x of g()) log('v'+x) })();`,
 forAwaitSync: `(async()=>{ for await (const x of [1,Promise.resolve(2)]) log('v'+x) })();`,
 genReturn: `async function* g(){ yield 1 } const i=g(); i.next(); i.return(5).then(()=>log('r'));`,
 genStar: `async function* h(){ yield 1 } async function* g(){ yield* h() } const i=g(); i.next(); i.next();`,
 enableLater: `off(); const q=Promise.resolve(1); q.then(()=>{ log('t'); on(); }); q.then(()=>log('u')); (async()=>{await q; log('w')})();`,
 enableInside: `off(); async function f(){ await 1; on(); log('x'); await 2; log('y') } f();`,
 disableInside: `async function f(){ await 1; off(); log('x'); await 2; on(); log('y') } f();`,
 subclass: `class P extends Promise{} new P(r=>r(1)).then(()=>log('t')); (async()=>{ await new P(r=>r(1)); log('w') })();`,
 microtask: `queueMicrotask(()=>log('m'));`,
 executorThrow: `new Promise(()=>{throw 1}).catch(()=>log('t'));`,
 selfResolve: `let r; const q=new Promise(a=>r=a); r(q); q.catch(()=>log('t'));`,
 tryCatchFinally: `async function f(){ try { await 1; } finally { await 2; log('f') } } f();`,
 closures: `const f=async x=>x; f(1); f(f(2));`,
 method: `class A { static async m(){ await this.k; } } A.k=Promise.resolve(); A.m();`,
 awaitSelfLoop: `async function f(n){ if(n) await f(n-1); log('n'+n) } f(3);`,
 allPending: `let r; const q=new Promise(a=>r=a); Promise.all([q,3]).then(()=>log('t')); r(1);`,
 allRejects: `Promise.all([Promise.reject(1),new Promise(()=>{})]).catch(()=>log('t'));`,
 finallyPending: `let r; const q=new Promise(a=>r=a); Promise.resolve(1).finally(()=>q).then(()=>log('t')); queueMicrotask(()=>{log('m');r(2)});`,
 finallyThrows: `Promise.resolve(1).finally(()=>{throw 2}).catch(()=>log('t'));`,
 finallyRejected: `Promise.resolve(1).finally(()=>Promise.reject(2)).catch(x=>log('t'+x));`,
 finallyDisabled: `Promise.resolve(1).finally(()=>{off();return Promise.reject(2)}).catch(x=>log('t'+x));`,
 finallyReenabled: `off(); Promise.resolve(1).finally(()=>{on();return 3}).then(x=>log('t'+x));`,
 forAwaitSyncReject: `(async()=>{ try { for await (const x of [Promise.reject(2)]) log('v') } catch(e) { log('c'+e) } })();`,
 forAwaitBreak: `async function* g(){ try { yield 1; yield 2 } finally { await 5; log('f') } } (async()=>{ for await (const x of g()) break; log('end') })();`,
 genThrow: `async function* g(){ try { yield 1 } catch(e) { log('c'+e); yield 3 } } const i=g(); i.next(); i.throw(5).then(x=>log('n'+x.value));`,
 genBodyThrows: `async function* g(){ await 1; throw 2 } g().next().catch(e=>log('c'+e));`,
 genQueueAwaits: `async function* g(){ await 1; yield 2; await 3; yield Promise.resolve(4) } const i=g(); i.next().then(()=>log('1')); i.next().then(()=>log('2')); i.next().then(()=>log('3'));`,
 calls: `async function g(x){ if(x%3) await x; return x } async function f(){ let s=0; for(let i=0;i<200;i++) s+=await g(i); log(s) } f();`,
 thenable2: `const t={then(a){log('then');a({then(b){log('then2');b(1)}})}}; (async()=>{ log(await t) })();`,
 ctorThrows: `const p=Promise.resolve(1); Object.defineProperty(p,"constructor",{get(){log('get'); throw 42}}); new Promise(r=>r(p)).catch(e=>log(e));`,
 ctorCounts: `const p=Promise.resolve(1); let n=0; Object.defineProperty(p,"constructor",{get(){log('get'+ ++n); return Promise}}); new Promise(r=>r(p)).then(v=>log('v'+v));`,
 ctorNoObject: `const p=Promise.resolve(1); p.constructor=5; new Promise(r=>r(p)).catch(e=>log(e.message));`,
 ctorUndefined: `const p=Promise.resolve(1); p.constructor=undefined; new Promise(r=>r(p)).then(v=>log('v'+v));`,
 speciesThrows: `const p=Promise.resolve(1); p.constructor={get [Symbol.species](){log('species'); throw 43}}; new Promise(r=>r(p)).catch(e=>log(e));`,
 speciesNull: `const p=Promise.resolve(1); p.constructor={[Symbol.species]:null}; new Promise(r=>r(p)).then(v=>log('v'+v));`,
 speciesClass: `const p=Promise.resolve(1); p.constructor={[Symbol.species]:class extends Promise{constructor(f){super(f); log('new')}}}; new Promise(r=>r(p)).then(v=>log('v'+v));`,
 speciesNoConstructor: `const p=Promise.resolve(1); p.constructor={[Symbol.species]:()=>{}}; new Promise(r=>r(p)).catch(e=>log(e.message));`,
 speciesPlain: `const p=Promise.resolve(1); p.constructor={[Symbol.species]:function(f){log('fn'); f(()=>log('res'),()=>log('rej'))}}; new Promise(r=>r(p)).then(v=>log('v'+v));`,
 speciesOrder: `const p=Promise.resolve(1); p.constructor={[Symbol.species]:function(f){log('fn'); f(v=>{log('res'+v); if(v===2) throw 5},e=>log('rej'+e))}}; let n=0; const t=()=>{log('t'+n); if(++n<6) queueMicrotask(t)}; p.then(v=>{log('h'+v); return 2}); p.then(()=>{throw 3}); p.then(); queueMicrotask(t); new Promise(r=>r(p)).then(v=>log('v'+v));`,
 subclassAdopted: `class P extends Promise{constructor(f){super(f); log('new')}} const p=P.resolve(1); new Promise(r=>r(p)).then(v=>log('v'+v));`,
 ctorThrowsLater: `let r; const p=new Promise(a=>r=a); Object.defineProperty(p,"constructor",{get(){throw 42}}); new Promise(a=>a(p)).catch(e=>log(e)); r(1);`,
 ctorWithoutHooks: `off(); const p=Promise.resolve(1); Object.defineProperty(p,"constructor",{get(){log('get'); throw 42}}); new Promise(r=>r(p)).catch(e=>log(e)); class P extends Promise{constructor(f){super(f); log('new')}} const q=P.resolve(1); new Promise(r=>r(q)).then(v=>log('v'+v));`,
 speciesLater: `const p=Promise.resolve(1), q=new Promise(r=>r(p)); q.catch(e=>log(e)); Object.defineProperty(Promise,Symbol.species,{configurable:true,get(){log('species');throw 43}});`,
 speciesLaterWithoutHooks: `off(); const p=Promise.resolve(1), q=new Promise(r=>r(p)); q.catch(e=>log(e)); Object.defineProperty(Promise,Symbol.species,{configurable:true,get(){log('species');throw 43}});`,
 keptThen: `const kept=[]; setHooks(p=>{kept.push(p)}); (async()=>{ await 5; try { await Promise.reject(3) } catch {} return 7 })(); let n=0; const w=()=>{ if(++n<20) return queueMicrotask(w); off(); kept.forEach((p,i)=>p.then(v=>log(i+':'+v),e=>log(i+'!'+e))) }; w();`,
 thenInHook: `let busy=false,n=0; setHooks(p=>{ if(busy) return; busy=true; const i=n++; p.then(v=>log(i+':'+v),e=>log(i+'!'+e)); busy=false }); (async()=>{ await 5; await Promise.resolve(6); return 7 })();`,
 manyAwaits: `const f=async function(i){ const own={i}; await i; if(own.i!==i||this.k!==i) log('lost') }; for(let i=0;i<200;i++) f.call({k:i},i);`,
 hot: `async function f(){ let s=0; for(let i=0;i<300;i++) s+=await i; log(s) } f();`,
};

const NODE = `((stop) => (init, before, after, settled) => { stop?.(); stop = init && require("node:v8").promiseHooks.createHook({ init, before, after, settled }); })()`;

const program = (source, set) => `"use strict";
const out = [], ids = new Map();
const id = (p) => p === undefined ? "-" : (ids.has(p) || ids.set(p, ids.size + 1), ids.get(p));
const log = (x) => { out.push(String(x)); };
const setHooks = ${set};
const on = () => setHooks((p, parent) => { out.push("i" + id(p) + "<" + id(parent)); }, (p) => { out.push("b" + id(p)); },
  (p) => { out.push("a" + id(p)); }, (p) => { out.push("r" + id(p)); });
const off = () => setHooks();
on();
${source}
`;

const dir = mkdtempSync(path.join(os.tmpdir(), "bloodjs-hooks-"));
const file = path.join(dir, "program.js");
const run = (command, args, text) => {
  writeFileSync(file, text);
  const r = spawnSync(command, [...args, file], { encoding: "utf8", timeout: 120_000 });
  if (r.error) throw r.error;
  assert.equal(r.status, 0, `${command} ${args.join(" ")}: ${r.signal}\n${r.stderr}`);
  return r.stdout.trim();
};
let wrong = 0;
try {
  for (const [name, source] of Object.entries(CASES)) {
    const want = run(process.execPath, [], `${program(source, NODE)}setImmediate(() => { off(); console.log(out.join(" ")); });`);
    for (const way of [[], ["--jitless"]]) {
      // No job is left after this many turns of the queue
      const end = "let turns = 0; const wait = () => { if (++turns < 2000) __pulse_enqueue_microtask(wait); else { off(); console.log(out.join(\" \")); } }; wait();";
      const got = run(bin, ["--esm-host", ...way], program(source, "__pulse_set_promise_hooks") + end);
      if (got === want) continue;
      wrong++;
      console.log(`${name} ${way}\n  Node    ${want.slice(0, 1500)}\n  BloodJS ${got.slice(0, 1500)}`);
      break;
    }
  }
} finally { rmSync(dir, { recursive: true, force: true }); }
console.log(`${Object.keys(CASES).length - wrong} of ${Object.keys(CASES).length} programs as in Node ${process.version}${process.version === PULSE_NODE ? ", whose library Pulse carries until BONA-505" : `. What counts is ${PULSE_NODE}, whose library Pulse carries until BONA-505`}`);
process.exitCode = wrong ? 1 : 0;
