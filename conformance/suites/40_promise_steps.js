// Promises step by step: what Promise.all and the others call and when, thenables, other constructors, and the order of
// callbacks.

// `L` notes a value; the notes are the result.
const T = (name, code) => ({ name, strict: true, async: true, code: `
  const out = [], S = (v) => v instanceof Error ? v.name + ':' + v.message : typeof v === 'function' ? 'fn' : JSON.stringify(v, (k, x) => x === undefined ? 'undef' : x instanceof Error ? x.name : x), L = (v) => { out.push(S(v)); };
  ${code}
  return out;` });

// Notes when the callbacks run, between those of a chain of plain ones.
const O = (name, code) => ({ name, strict: true, async: true, code: `
  const log = [], L = (x) => () => { log.push(x); }; let chain = Promise.resolve();
  ${code}
  for (let i = 1; i < 30; i++) chain = chain.then(L(i));
  await chain; return log.join(' ');` });

export default {
  id: "40_promise_steps",
  title: "Promises Step by Step",
  spec: "ECMA-262 §27.2, §27.5, §27.6",
  tests: [
    T("iterator_closes_when_then_throws", `
      const it={n:0,[Symbol.iterator](){return this},next(){L('next'+this.n);return{value:Promise.resolve(this.n++),done:false}},return(){L('return');return {}}};
      const p=Promise.resolve(1); p.then=()=>{throw new Error('t')}; it.next=()=>{L('n');return{value:p,done:false}};
      for (const m of ['all','allSettled','any','race']) L(await Promise[m](it).catch(e=>e.message));`),
    T("what_return_does_is_hidden_by_the_first_error", `
      const p=Promise.resolve(1); Object.defineProperty(p,'then',{get(){throw new Error('g')}});
      for (const r of [()=>{throw new Error('r')},null,undefined,5,()=>5]) { const it={[Symbol.iterator](){return this},next:()=>({value:p,done:false}),return:r}; L(await Promise.all(it).catch(e=>e.message)); }`),
    T("iterator_that_fails_is_not_closed", `
      for (const next of [()=>{throw new Error('n')},()=>5,()=>({get done(){throw new Error('d')}}),()=>({done:false,get value(){throw new Error('v')}})]) { const it={[Symbol.iterator](){return this},next,return(){L('ret')}}; L(await Promise.race(it).catch(e=>e.name)); }`),
    T("items_go_through_a_replaced_resolve", `
      const old=Promise.resolve; Promise.resolve=function(v){L('res'+v);L(this===Promise);return old.call(this,v)};
      try { L(await Promise.all([1,2])); L(await Promise.any([3])); L(await Promise.race([4,5])); L(await Promise.allSettled([6])); } finally { Promise.resolve=old }`),
    T("iterator_closes_when_resolve_throws", `
      const old=Promise.resolve;
      function* g(){ try { let i=0; for(;;) yield i++ } finally { L('closed') } } Promise.resolve=function(v){ if(v===2) throw new Error('two'); return old.call(this,v)};
      try { const ps=['all','allSettled','any','race'].map(m=>Promise[m](g())); Promise.resolve=old; for(const p of ps) L(await p.catch(e=>e.message)) } finally { Promise.resolve=old }`),
    T("resolve_that_is_not_a_function", `
      const old=Promise.resolve; let ps; Promise.resolve=5;
      try { ps=[Promise.all([1]),Promise.race({get [Symbol.iterator](){L('it');return 5}})]; } finally { Promise.resolve=old } for(const p of ps) L(await p.catch(e=>e.name+e.message))`),
    T("resolve_that_gives_other_values", `
      const old=Promise.resolve; const R=[()=>5,()=>null,()=>({}),()=>({then:5}),()=>({then(a){a(9)}}),()=>({then(a,b){b(8)}})]; const ps=[];
      try { for(const r of R){ Promise.resolve=r; for(const m of ['all','allSettled','any','race']) ps.push(Promise[m]([1])); } } finally { Promise.resolve=old } for(const p of ps) L(await p.catch(e=>[e.name,e.errors]))`),
    T("functions_given_to_then_called_twice", `
      const mk=(f)=>{const p=Promise.resolve(0);p.then=f;return p};
      for(const m of ['all','allSettled','any','race']) { L(await Promise[m]([mk((a,b)=>{a(1);a(2);b(3)}),mk((a,b)=>{b(4);a(5);b(6)}),7]).catch(e=>[e.message,e.errors])); L(await Promise[m]([mk((a,b)=>{b(4);b(5)}),mk((a,b)=>{b(6)})]).catch(e=>[e,e.message,e.errors])) }`),
    T("functions_given_to_then", `
      let q=[]; const p=Promise.resolve(0); p.then=(a,b)=>{q.push([a,b])};
      for(const m of ['all','allSettled','any','race']) { q=[]; Promise[m]([p,p]); L(q.map(x=>x.map(f=>[f.name,f.length,typeof f,Object.isExtensible(f),'prototype' in f]))); L([q[0][0]===q[1][0],q[0][1]===q[1][1],q[0][0]===q[0][1]]); L(q[0][0](1)); try{ new q[0][0]() }catch(e){L(e.name)} }`),
    T("then_that_calls_at_once_or_late", `
      const p=Promise.resolve(0); p.then=(a)=>{a('s')}; const r=Promise.all([p,p]); let s='pend'; r.then(v=>{s=v}); await null; L(s); const late=[]; const q=Promise.resolve(0);
      q.then=(a)=>late.push(a); const r2=Promise.all([q,1,q]); r2.then(v=>L(v)); await null; await null; late[1]('b'); L('mid'); late[0]('a'); await null; await null; L('end');`),
    T("resolved_with_a_thenable_only_once", `
      let r; const p=new Promise(x=>r=x); let a,b; r({then(x,y){a=x;b=y;}}); await null; await null; r(5); let s='pend'; p.then(v=>{s=v},e=>{s='E'+e}); await null; await null;
      L(s); b(1); a(2); b(3); await null; await null; L(s);`),
    T("thenables_that_throw", `
      for (const t of [(a,b)=>{throw 1},(a,b)=>{a(2);throw 3},(a,b)=>{b(4);throw 5},(a,b)=>{a({then(c){c(6)}});b(7);throw 8},(a,b)=>{a({then(c){throw 9}});a(1)}]) L(await new Promise(r=>r({then:t})).then(v=>['ok',v],e=>['no',e]));
      try { await {then(a){a(Promise.reject(3))}} } catch(e){L(e)}`),
    T("promises_with_another_constructor", `
      const p=Promise.resolve(1); p.constructor=Object; const q=Promise.resolve(p); L(q===p); L(await q); Object.defineProperty(p,'constructor',{get(){throw new Error('c')}});
      try{ Promise.resolve(p) }catch(e){L(e.message)} L(await Promise.all([p]).catch(e=>e.message));`),
    T("statics_with_another_constructor", `
      function C(ex){ this.log=[]; ex(v=>{this.log.push(['res',v])},e=>{this.log.push(['rej',e&&e.name||e])}) } C.resolve=function(v){L('r'+S(v));return Promise.resolve(v)};
      for(const m of ['all','allSettled','any','race']) { const c=Promise[m].call(C,[1,Promise.reject(2),3]); await 0; await 0; await 0; L([c instanceof C,c.log]); } L(Promise.resolve.call(C,4).log);
      L(Promise.reject.call(C,5).log); const c=new C(()=>{}); L(Promise.resolve.call(C,c)===c); L(Promise.all.call(C,5).log); C.resolve=undefined; L(Promise.all.call(C,[]).log);`),
    T("statics_with_a_bad_constructor", `
      const T=(f)=>{try{L(f())}catch(e){L([e.name,e.message.startsWith('Promise')?e.message:''])}};
      for(const m of ['all','resolve','reject','any']) for (const c of [undefined,3,{},()=>1,function(){},function(e){e()},function(e){e(1,2)},function(e){e();e(()=>{},()=>{})},function(e){e(()=>{},()=>{});e(()=>{},()=>{})},function(e){e(1);e(2)}, class A{constructor(e){e(()=>{},()=>{})}}, async()=>{}, function*(){}, Math.max]) T(()=>typeof Promise[m].call(c,[]));`),
    T("catch_and_finally_of_anything_with_then", `
      const T=(f)=>{try{L(f())}catch(e){L([e.name,e.message.replace('number ','')])}}; const th={then(...a){return a.map(x=>typeof x)}};
      T(()=>Promise.prototype.catch.call(th,1)); T(()=>Promise.prototype.catch.call(th)); T(()=>Promise.prototype.finally.call(th,1));
      T(()=>Promise.prototype.finally.call(th,()=>1)); T(()=>Promise.prototype.finally.call(5,()=>1)); T(()=>Promise.prototype.finally.call({then:7},()=>1));
      T(()=>Promise.prototype.finally.call(null)); T(()=>Promise.prototype.catch.call({then:7})); T(()=>Promise.prototype.then.call(5));
      T(()=>Promise.prototype.catch.call(undefined)); T(()=>Promise.prototype.catch.call('s',1));`),
    T("finally_calls_then", `
      const p=Promise.resolve(1); let n=0; p.then=function(...a){n++;L(a.map(f=>[typeof f,f&&f.name,f&&f.length]));return Promise.prototype.then.apply(this,a)};
      L(await p.finally(()=>{L('f');return 3})); L(await p.finally(()=>{throw 4}).catch(e=>e)); L(await p.finally(5)); L(await p.finally(()=>Promise.reject(6)).catch(e=>e));
      const z=Promise.reject(7); z.then=p.then; L(await z.finally(()=>1).catch(e=>e)); L(n); const y=Promise.resolve(1);
      y.then=function(...a){L('y');return Promise.prototype.then.apply(this,a)}; L(await Promise.resolve(8).finally(()=>y));
      L(await Promise.reject(9).finally(()=>y).catch(e=>e)); const w=Promise.resolve(1); w.then=()=>{throw 10}; L(await Promise.resolve(8).finally(()=>w).catch(e=>e));
      w.then=()=>11; L(await Promise.resolve(8).finally(()=>w));`),
    T("when_finally_settles", `
      const a=[];
      const t=(n)=>Promise.resolve().then(()=>a.push(n+1)).then(()=>a.push(n+2)).then(()=>a.push(n+3)).then(()=>a.push(n+4)).then(()=>a.push(n+5)).then(()=>a.push(n+6));
      Promise.resolve().finally(()=>{throw 1}).catch(()=>a.push('x')); Promise.resolve().finally(()=>Promise.reject(1)).catch(()=>a.push('y'));
      Promise.reject().finally(()=>({then(r){r()}})).catch(()=>a.push('z')); Promise.resolve().finally(()=>new Promise(r=>Promise.resolve().then(r))).then(()=>a.push('w'));
      await t('t'); await 0; await 0; L(a.join());`),
    T("rejections_before_an_iterator_fails", `
      function* g(){ yield Promise.reject(1); throw 2 } L(await Promise.all(g()).catch(e=>e)); L(await Promise.any(g()).catch(e=>e));`),
    T("items_are_handled_one_by_one", `
      const a=[]; function* g(){ L('g0'); yield {get then(){L('then');return undefined}}; L('g1'); yield {then(r){L('called');r(5)}}; L('g2') } const p=Promise.all(g());
      L('after'); L((await p).length);`),
    T("promises_resolved_with_themselves", `
      let r; const p=new Promise(x=>r=x); r(p); L(await p.catch(e=>e.name)); let r2; const q=new Promise(x=>r2=x); r2(q.then(()=>1)); let r3,r4;
      const a=new Promise(x=>r3=x), b=new Promise(x=>r4=x); r3(b); r4(a); await 0; L('ok')`),
    T("messages_of_the_constructor", `
      for (const f of [()=>Promise(),()=>new Promise(),()=>new Promise(5)]) try{f()}catch(e){L(e.message)}`),
    O("order_when_a_promise_resolves_to_a_promise", `
      Promise.resolve().then(() => Promise.resolve(4)).then(L('then'));
      (async () => Promise.resolve(1))().then(L('async'));
      new Promise((r) => r(Promise.reject(2))).catch(L('rejected'));
      let go; const late = new Promise((r) => { go = r; }); new Promise((r) => r(late)).then(L('late')); late.then(L('first')); go(1); late.then(L('second'));
      (async () => { await null; return (async () => { await null; return 1; })(); })().then(L('nested'));
      (async () => { try { return await Promise.reject(1); } catch (e) { return Promise.resolve(2); } finally { L('f')(); } })().then(L('caught'));`),
    O("order_of_finally", `
      Promise.resolve(1).finally(() => {}).then(L('value'));
      Promise.reject(1).finally(() => 5).catch(L('rejected'));
      Promise.resolve(1).finally(() => Promise.resolve(3)).then(L('promise'));
      Promise.resolve(1).then(() => { throw 1; }).finally(() => { throw 2; }).catch(L('throws'));
      Promise.resolve(1).finally().then(L('nothing'));`),
    O("order_of_thenables_and_combined_promises", `
      new Promise((r) => r({ then(f) { f(1); } })).then(L('thenable'));
      Promise.all([1, Promise.resolve(2), { then(f) { f(3); } }]).then(L('all'));
      Promise.race([Promise.resolve(1), 2]).then(L('race'));
      Promise.allSettled([Promise.reject(1)]).then(L('settled'));
      Promise.any([Promise.reject(1), 2]).then(L('any'));`),
    O("order_of_async_generators", `
      async function* g() { yield Promise.resolve(1); yield* [Promise.resolve(2)]; return Promise.resolve(3); }
      (async () => { for await (const x of g()) L('g' + x)(); L('end')(); })();
      (async () => { const it = g(); await it.next(); await it.return(Promise.resolve(9)); L('return')(); })();
      (async () => { for await (const x of [Promise.resolve(1), 2]) L('list' + x)(); })();`),
    T("await_and_yield_call_next_and_return_without_arguments", `
      const mk = (own) => ({ [Symbol.asyncIterator]() { return this; }, i: 0, next(...a) { L(['next', ...a]); return { value: this.i++, done: false }; }, return(...a) { L(['return', ...a]); return {}; }, ...own });
      for await (const x of mk()) if (x === 1) break;
      async function* g() { yield* mk({ throw: undefined }); } const it = g(); await it.next(5); await it.next(6);
      L(await it.throw(7).catch((e) => e.name));`),
  ],
};
