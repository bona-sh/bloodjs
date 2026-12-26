// Run generated programs unchanged in Node and in both BloodJS tiers.
// Timing is intentionally separate. A fast fallback cannot pass as a JIT hit.
// --stats leaves machine code to the loops and call trees that this file counts. A run without it, which also
// compiles whole functions, has to write the same.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const bin = resolve(process.argv[2] ?? './bloodjs');
const dir = mkdtempSync(join(tmpdir(), 'bloodjs-loops-'));
const file = join(dir, 'program.js');
const counters = /jit attempted (\d+) compiled (\d+) hits (\d+) iterations (\d+) bailouts (\d+) calls (\d+)/;
const probe = (name, command, args) => {
  const result = spawnSync(command, args, { encoding: 'utf8', timeout: 30000, env: {...process.env, BLOOD_THREADS: '1'} });
  if (result.error) throw result.error;
  assert.equal(result.status, 0, name + ' ' + result.signal + '\n' + result.stderr);
  return result;
};
let programs = 0, compiled = 0, hits = 0, units = 0;
function compare(name, source, minHits, maxHits = Infinity, extraFlags = []) {
  writeFileSync(file, source);
  const expected = probe(name, process.execPath, [file]).stdout;
  const args = ['--stats', '--jit-stats', ...extraFlags, file];
  const vm = probe(name, bin, ['--jitless', ...args]);
  const native = probe(name, bin, args);
  for (const p of [vm, native]) {
    assert.equal(p.stdout, expected, name + '\n' + source);
    assert.match(p.stderr, counters, name);
    assert.match(p.stderr, /steps \d+ memory \d+/, name);
  }
  assert.equal(native.stderr.match(/steps \d+/)[0], vm.stderr.match(/steps \d+/)[0], name + ' step drift');
  assert.deepEqual(vm.stderr.match(counters).slice(1).map(Number), [0,0,0,0,0,0], name);
  const [attempted, made, ran, iterations, bailouts, calls] = native.stderr.match(counters).slice(1).map(Number);
  assert(ran >= minHits && ran <= maxHits, name + ': ' + native.stderr);
  const usual = probe(name, bin, ['--jit-stats', ...extraFlags, file]);
  assert.equal(usual.stdout, expected, name + ' with functions compiled\n' + source);
  units += Number(usual.stderr.match(/ units (\d+)/)[1]);
  assert(attempted >= ran + bailouts && made <= attempted, name);
  assert.equal(iterations + calls > 0, ran > 0, name);
  programs++;
  compiled += made;
  hits += ran;
}

try {
  const expressions = ['x+i', 'x-i', 'x^i', 'x&i', 'x|i', '(x+i)&1023', '(x-i)&65535',
    '(x^i)>>>3', '(x+i)>>>0', 'x<<i', 'x>>i', 'x>>>i', 'x+i-3', '((x^i)+13)&4095'];
  const cases = [];
  for (let k = 0; k < expressions.length; ++k) {
    const x = [0, 17, -700, -2147483648, 2147483647][k%5];
    const start = k%2 ? -43 : 1;
    const end = 9001 + k * 37;
    const op = k%3 ? '<' : '<=';
    const loop = 'for(let i=' + start + '; i' + op + 'n; ++i)';
    const expr = expressions[k];
    const field = expr.replaceAll('x', 'obj.total');
    const method = expr.replaceAll('x', 'this.value');
    const pre = '(function (n) {';
    const post = '})(' + end + ');';
    cases.push(pre + 'let x=' + x + ';' + loop + 'x=' + expr + ';console.log(x);' + post);
    cases.push(pre + 'const obj={total:' + x + '};' + loop + 'obj.total=' + field + ';console.log(obj.total);' + post);
    cases.push(pre + 'class C{constructor(){this.value=' + x + ';} apply(i){this.value=' + method + ';}} const o=new C();' + loop + 'o.apply(i);console.log(o.value);' + post);
    cases.push(pre + 'function f(x,i){return ' + expr + ';} let x=' + x + ';' + loop + 'x=f(x,i);console.log(x);' + post);
  }
  for (let i=0; i<cases.length; i+=16) {
    compare('generated ' + i, cases.slice(i,i+16).join('\n'), 1);
  }
  // A literal equal to the next bytecode PC must not be treated as a branch.
  const shifted = Array.from({length:30}, (_, i) =>
    '(()=>{const src=new Uint8Array(8196),dst=new Uint8Array(8192);const view=src.subarray(2,8194);' +
    '0;'.repeat(i) + 'for(let i=0;i<view.length;i++)view[i]=i*17;console.log(view[8191],src[1],src[8194]);})();');
  compare('offset byte stores at different PCs', shifted.join('\n'), shifted.length, shifted.length);
  // Grow the frame pool first. This keeps array callbacks on their fast
  // dispatch path, including when the callback has to re-enter the VM.
  compare('nested array callbacks after deep recursion', [
    'const results=[];function warm(){warm()}function each(){[1].forEach(each)}',
    'function mapped(){[1].map(mapped)}function filtered(){[1].filter(filtered)}',
    'for(const f of [warm,each,mapped,filtered,each]){try{f();results.push(false)}catch(e){results.push(e instanceof RangeError)}}',
    'console.log(results.join(","),[1,2,3].map(x=>x+1).join(","));'
  ].join('\n'), 0, 0, ['--max-steps','10000000']);
  compare('recursive tree', 'function f(n){if(n<=1)return n;return f(n-1)+f(n-2);}console.log(f(21),f(18));', 2, 2);
  compare('recursive branches', 'function g(x,y,z){return y>=x?z:g(g(x-1,y,z),g(y-1,z,x),g(z-1,x,y));}console.log(g(13,8,3));', 1, 1);
  compare('recursive rebinding', 'function f(n){if(n<=1)return n;return f(n-1)+f(n-2);}const orig=f; console.log(f(19)); f=x=>12; console.log(orig(19));', 1, 1);
  compare('signed arguments', [
    'function choose(a,b){if(a<=b)return b;return choose(a-1,b)+choose(a-3,b);}',
    'function four(a,b,c,d){if(a<=0)return b+c-d;return four(a-1,b,c,d)+four(a-2,b,c,d);}',
    'console.log(choose(22,-3),four(16,-8,12,5));'
  ].join('\n'), 2, 2);
  compare('recursive arithmetic bailout', [
    'function fact(n){if(n<=1)return 1;return fact(n-1)*n;}',
    'function sign(n){if(n<=0)return 0;return sign(n-1)*(n-40);}',
    'console.log(fact(35),1/sign(35));'
  ].join('\n'), 0, 0);
  const comparisons = ['<','>=','<=','>','===','!=='];
  const branchCases = comparisons.map(op =>
    '(function(x){let s=0; for(let i=0;i<35;i++) for(let j=0;j<32;j++) {' +
    'if(x' + op + 'j) s+=j; else s-=i; if(x' + op + '0)s+=1;else s+=2;' +
    '} console.log(s);})(0/0);');
  compare('unordered numeric branches', branchCases.join('\n'), comparisons.length);
  const inputs = '[0,-0,1.5,-2,3,7.25,-15,1/0,-1/0,0/0,5e-324,1e308,4294967297]';
  const rem = [1, 2, 8, 3, -4, 0.5, 0].map((m,i) =>
    'function rem' + i + '(x){let r=0;for(let i=0;i<10;i++)for(let j=0;j<9;j++)r=x%(' + m +
    ');return r;} for(const x of ' + inputs + '){const r=rem' + i + '(x);console.log(String(r),1/r);}');
  compare('remainder and signed zero', rem.join('\n'), rem.length);
  compare('invariant and changing remainder divisors', [
    'function rem(x,d){let r=0;for(let i=0;i<12;i++)for(let j=0;j<12;j++)r=x%d;return r;}',
    'for(const d of [48,-7,1,3.5,11,8,1024,2,1.25,17,0,-0,NaN,Infinity]){',
    'for(const x of [-0,0,0.25,-0.5,-48,49.25,1.9999999999999998,-2.9999999999999996,31.999999999999996,',
    '2251799813685247.75,-2251799813685248,5e-324,1e50,1/0,0/0]){const r=rem(x,d);console.log(String(r),1/r);}}',
    'function shift(){let r=0,d=5;for(let i=0;i<32;i++)for(let j=0;j<24;j++){r+=j%d;d+=0.125;}console.log(r);}shift();'
  ].join('\n'), 6);
  compare('guard effects before a numeric region', [
    'let effects=0;const a={valueOf(){effects++;return 2}};',
    'function run(x){let s=0;for(let i=0;i<25;i++)for(let j=0;j<60;j++)s+=x*j;return s;}',
    'console.log(run(2),run(a),effects);'
  ].join('\n'), 1, 1);
  compare('inline numeric closure with live captures', [
    'function outer(){let scale=1.25,limit=31;',
    'function term(i,j){return (i*j+0.25)*scale;}',
    'function sum(){let s=0;for(let i=0;i<limit;i++){for(let j=0;j<19;j++){s+=term(i,j);}}return s;}',
    'term(1,2);console.log(sum());scale=-0.75;limit=20;console.log(sum());scale=2;console.log(sum());}outer();'
  ].join('\n'), 2, 3);
  compare('inline target replacement and observable effects', [
    'let effects=0, f=function(a,b){return (a+b)/1.5};',
    'function reduce(n){let s=0;for(let i=0;i<n;i++){for(let j=0;j<17;j++){s+=f(i,j);}}return s;}',
    'f(1,2);console.log(reduce(43));f=function(a,b){return a*b+4;};f(1,2);console.log(reduce(43));',
    'f=function(a,b){effects++;return a*b+4;};console.log(reduce(43),effects);'
  ].join('\n'), 2, 2);
  compare('writes shared with a helper and rollback on late array miss', [
    'let scale=0;function add(x,y){return x+y+scale;}',
    'function go(a,k){let s=0;for(let i=0;i<19;i++)for(let j=0;j<23;j++){scale+=1;s+=add(i,j);a[i===18?k:0]=s;}console.log(s,scale,a.join(","));}',
    'add(0,0);go([1,2],1);go([1,2],2);go([1,2],1);'
  ].join('\n'), 2, 2);
  compare('same helper with many distinct captured values', [
    'function make(bias){function term(x,y){return x+y+bias;}term(1,2);',
    'return function(){let s=0;for(let i=0;i<14;i++)for(let j=0;j<23;j++)s+=term(i,j);return s;}}',
    'let sum=0;for(let k=0;k<30;k++)sum+=make(k*0.5)();console.log(sum);'
  ].join('\n'), 30, 30);
  compare('inline calls with branch-dependent counts', [
    'function g(x){return ((x*0.25)|0)^13;}',
    'function test(n){let s=0;for(let i=0;i<n;i++){for(let j=0;j<21;j++){if(j%2===1)s+=g(i);else s-=j;}}return s;}',
    'g(0);console.log(test(30),test(49));'
  ].join('\n'), 2, 2);
  compare('inline helper with late guard failure', [
    'function square(x){return x*x;}',
    'function update(a,n,k){for(let i=0;i<n;i++){for(let j=0;j<20;j++){a[0]+=square(i+j);a[i===n-1?k:1]=j;}}console.log(a.join(","));}',
    'square(0);update([0,0],29,1);update([0,0],29,2);update([0,0],29,1);'
  ].join('\n'), 2, 2);
  compare('helper reads an uninitialized local', [
    'function f(x,y){var z;return z+x+y;}',
    'function run(){let s=0;for(let i=0;i<23;i++){for(let j=0;j<21;j++)s+=f(i,j);}return s;}',
    'f(1,2);console.log(run(),run());'
  ].join('\n'), 0, 0);
  compare('rectangular row indexing and changed widths', [
    'function fold(a,b,n){for(let k=0;k<18;k++)for(let i=0;i<a.length;i++)for(let j=0;j<n;j++)b[i][j]=b[i][j]+a[i][j]*k;console.log(b.join("|"));}',
    'fold([[1,2,3],[8,-.5,11]],[[0,0,0],[0,0,0]],3);fold([[1,2],[8,9]],[[0,0],[0,0]],2);',
    'let row=[1,2];fold([row,row],[[0,0],[0,0]],2);fold([[2,3],[4,5]],[row,row],2);'
  ].join('\n'), 3, 3);
  compare('matrix rollback on column and row bounds', [
    'function run(a,k,l){let s=0;for(let i=0;i<32;i++)for(let j=0;j<16;j++){a[0][1]=a[0][1]+1; s+=a[k][l];}console.log(s,a.join("|"));}',
    'let a=[[1,2],[3,4]];run(a,1,0);run(a,0,2);run(a,1,-1);run(a,0,0);',
    'try{run(a,2,0);}catch(e){console.log(e.name,a.join("|"));}'
  ].join('\n'), 2, 2);
  compare('observable rows and shared flat output', [
    'function run(a,b){let s=0;for(let i=0;i<30;i++)for(let j=0;j<12;j++){b[0]=b[0]+1;s+=a[j&1][0];}console.log(s,b[0]);}',
    'let v=[2,3],a=[v,[4,5]];run(a,v);run([[1],[2,3]],[0]);',
    'let count=0; Object.defineProperty(v,"0",{get(){count++;return 1;}});run(a,[0]);console.log(count);'
  ].join('\n'), 0, 0);
  compare('captured loop counter and guarded row access', [
    'function run(a){var i,j;function current(){return i+":"+j;}let s=0;',
    'for(i=0;i<20;i++)for(j=0;j<16;j++)s+=a[i&1][j&1];console.log(s,current());}',
    'run([[0,1],[2,3]]);'
  ].join('\n'), 1, 1);
  compare('late matrix misses replay earlier writes once', [
    'function run(a,r,c){let s=0;for(let i=0;i<20;i++)for(let j=0;j<12;j++){a[1][0]+=1;',
    'let y=i===19?r:0,x=j===11?c:0; s+=a[y][x];}console.log(s,a.join("|"));}',
    'let a=[[0,1],[2,3]];run(a,0,1);run(a,0,2);run(a,1,-1);run(a,1,0.5);',
    'try{run(a,-1,0);}catch(e){console.log(e.name,a.join("|"));}',
    'try{run(a,.25,0);}catch(e){console.log(e.name,a.join("|"));}'
  ].join('\n'), 1, 1);
  compare('frozen matrix rows, row getters and uninitialized captures', [
    'function bump(a){"use strict";for(let i=0;i<20;i++)for(let j=0;j<14;j++)a[i&1][j&1]+=1;}',
    'let a=[[1,2],Object.freeze([3,4])];try{bump(a);}catch(e){console.log(e.name,a.join("|"));}',
    'let count=0,row=[1,2],table=[row];Object.defineProperty(table,1,{get(){count++;return row;}});',
    'bump(table);console.log(count,row.join(","));',
    'function f(k){var x;function read(){return x;}for(let i=0;i<20;i++){if(i===k)x=i;for(let j=0;j<15;j++)x=x+1;}return read();}',
    'console.log(f(30),f(8));'
  ].join('\n'), 0);
  compare('append to a fresh output and observe lengths', [
    'function expand(row,n) {let out=[],sum=0;for(let i=0;i<n;i++)for(let k=0;k<row.length;k++){',
    'if(i%3!==1)sum+=out.push(row[k]+i);sum+=out.length;}console.log(sum,out.length,out.join(","));}',
    'expand([2,.1,0,42],40);expand([-1.5,NaN,Infinity,-Infinity],24);',
    'function fill(n){let a=[];for(let i=0;i<n;i++)a.push(i*i+1);console.log(a.length,a[0],a[n-1]);}fill(3000);'
  ].join('\n'), 3, 3);
  // The interpreter must see the original heap and number of steps
  // when the job finishes but the guest cannot afford its appends.
  writeFileSync(file, 'function fill(n){let a=[];for(let i=0;i<n;i++)a.push(i*i+1);return a.length;}console.log(fill(3000));');
  for (const [option,limit,kind] of [['--max-steps','5999','StepBudgetExceeded'],['--max-mem','40000','MemoryLimitExceeded']]) {
    const errors = ['--jitless','--no-units',null].map(how => {
      const r = spawnSync(bin, [...(how ? [how] : []),'--jit-stats',option,limit,file],
        {encoding:'utf8', timeout:30000, env:{...process.env,BLOOD_THREADS:'1'}});
      assert.equal(r.signal, null);
      assert.notEqual(r.status, 0);
      assert.equal(r.stdout, '');
      const error = r.stderr.split('\n').find(line=>line.includes('JsError.'+kind));
      assert(error, r.stderr);
      if (how === '--no-units') assert.match(r.stderr, /hits 0 iterations 0 bailouts 1 calls 0/);
      return error;
    });
    assert.equal(errors[0],errors[1]);
    assert.equal(errors[0],errors[2]);
  }
  compare('oversized append followed by smaller success', [
    'function fill(n){let a=[];for(let i=0;i<n;i++)for(let j=0;j<n;j++)a.push(i-j);console.log(a.length,a.join(","));}',
    'fill(65);fill(55);'
  ].join('\n'), 1, 1);
  compare('push preserves receiver guards', [
    'function fill(a){for(let i=0;i<18;i++)for(let j=0;j<15;j++)a.push(i-j);console.log(a.length,a[1]);}',
    'let count=0,a=[];a.push=function(k){count+=k;};fill(a);console.log(count);fill([42]);',
    'try{fill(Object.freeze([]));}catch(e){console.log(e.name);}',
    'let x=[];Object.defineProperty(x,"length",{writable:false});try{fill(x);}catch(e){console.log(e.name);}',
    'let other=[];Array.prototype.push=function(v){count+=v;};fill(other);console.log(count);'
  ].join('\n'), 0, 0);
  compare('push late guard preserves mutations and aliases', [
    'function run(a,b,row){let s=0;for(let i=0;i<24;i++)for(let j=0;j<12;j++){b[0]+=1;s+=a.push(row[i]);}',
    'console.log(s,b[0],a.length,a.join(","));}let r=[];for(let i=0;i<24;i++)r.push(i);',
    'run([],[0],r);r.pop();run([],[1],r);',
    'function observe(a,b){let x=0;for(let i=0;i<20;i++)for(let j=0;j<30;j++){a.push(i+j);x+=b.length;}console.log(x,b.length);}',
    'let out=[];observe(out,out);'
  ].join('\n'), 1, 1);
  compare('loop return restores the live result register', [
    'function find(a,n){let i=0,s=0;for(;;){for(let j=0;j<a.length;j++){s+=a[j];if(s>=n)return i*10000+j;}i++;}}',
    'console.log(find([1,2,3,4,5],310),find([7,-2,8,11],810));'
  ].join('\n'), 2, 2);
  compare('break and conditional backedges publish state once', [
    'function step(a,n){let i=0,s=0;for(;;){for(let k=0;k<8;k++){a[k]+=i;s+=a[k];}i++;if(i>=n)break;}',
    'return s+":"+a.join(",");}console.log(step([0,1,2,3,4,5,6,7],28));',
    'function loop(a,n){let i=1,sum=0;while(i<=n){for(let k=0;k<a.length;k++)sum+=a[k]+i;i++;}return sum;}',
    'console.log(loop([4,9,12,3.5],200));'
  ].join('\n'), 2, 2);
  compare('data-dependent exits with invalid indexed reads', [
    'function find(a,k){let i=0,s=0;for(;;){for(let j=0;j<8;j++){a[0]+=1;s+=a[j];if(i>=k)return s;}i++;}}',
    'let a=[0,1,2,3,4,5,6];console.log(find(a,40),a.join(","));'
  ].join('\n'), 0, 0);
  compare('multiple return sites keep their own continuations', [
    'function test(a,n){let i=0;for(;;){for(let j=0;j<a.length;j++)a[j]+=1;',
    'if(i===n)return a[1];if(i>7)return a[2];i++;}}',
    'console.log(test([1,2,3],4),test([1,2,3],20));'
  ].join('\n'), 0, 0);
  compare('dense read/write', [
    'let a=[2,3,5,7,11,13,17,19],b=[0,0,0,0,0,0,0,0],s=0;',
    'for(let i=0;i<10000;i++){let k=i&7;b[k]=(b[k]+a[k]*i)&65535;s+=b[k];}',
    'console.log(s,b.join(","));'
  ].join('\n'), 1, 1);
  compare('array rollback and cache guard', [
    'function run(a,b,k){let s=0;for(let i=0;i<8000;i++){a[0]=a[0]+1;s+=b[i===7999?k:0];}console.log(s,a[0]);}',
    'const a=[3,4],b=[5,6];run(a,b,1);run(a,b,2);run(a,b,1);run(a,a,1);',
    'let count=0; Object.defineProperty(b,"0",{get(){count++;return 10;}});run(a,b,1);console.log(count);'
  ].join('\n'), 2, 2);
  compare('masked indices and changed length', [
    'function scan(a){let s=-1;for(let i=0;i<12000;i++){let x=(s^(i*13))&7; s=a[x]^(s>>>5);} return s;}',
    'let t=[-1,0,3,7,32,0xffffffff,-11,0x80000000]; console.log(scan(t)); t.pop();console.log(scan(t));',
    't.push(29);console.log(scan(t));'
  ].join('\n'), 2, 2);
  compare('nonintegral and disallowed array writes', [
    '"use strict";function run(a,x){for(let i=0;i<6000;i++){a[0]=a[0]+1; a[x]=i; a[1]=a[1]+1;} console.log(a[0],a[1],a[x]);}',
    'run([1,2,3],0.5);run([1,2,3],-1);try{run(Object.freeze([1,2,3]),0);}catch(e){console.log(e.name);}'
  ].join('\n'), 0, 0);
  compare('transient numeric miss', [
    'function rem(x){let r=1;for(let i=0;i<32;i++)for(let j=0;j<16;j++)r=x%8;return 1/r;}',
    'let a=rem(1e308);let total=0;for(let k=0;k<10;k++)total+=rem(4); console.log(a,total);'
  ].join('\n'), 10, 10);
  const repeat = 'function f(n){let x=3;for(let i=0;i<n;i++) x=(x+i)&65535;return x;} for(let k=0;k<20;k++) console.log(f(5000+k));';
  compare('warm reentry', repeat, 20, 20);
  compare('large sum', 'let x=0;for(let i=0;i<1000000;i++) x+=i; console.log(x);', 1, 1);
  compare('call result', 'function shift(x,i){return (x-i)&65535;} function fold(n){let x=56; for(let j=0;j<n;j++) x=shift(x,j); return x;} console.log(fold(42000));', 1, 1);
  compare('method replacement', [
    'class T {constructor(){this.k=0;} move(i){this.k+=i;}}',
    'function run(o,n){for(let i=0;i<n;i++) o.move(i); console.log(o.k);}',
    'const t=new T(); run(t,12345); t.other=1; run(t,12345);',
    'T.prototype.move=function(i){this.k-=i;}; run(t,12345);',
    'let seen=0; t.move=function(i){seen++;this.k+=i;}; run(t,12345); console.log(seen);'
  ].join('\n'), 2, 3);
  compare('accessors', [
    'let reads=0,writes=0,value=3;',
    'const t={get k(){reads++;return value;},set k(v){writes++;value=v;},add(i){this.k+=i;}};',
    'for(let i=0;i<9123;i++)t.add(i); console.log(value,reads,writes);'
  ].join('\n'), 0, 0);
  compare('side effects', [
    'let seen=0;function f(s,i){if(i%3===0)seen++;return (s+i)&1023;}',
    'let a=4;for(let i=0;i<15000;i++)a=f(a,i);console.log(a,seen);'
  ].join('\n'), 0, 0);
  compare('unsupported operands', [
    'let n=0; const a={v:"x",add(i){this.v=(this.v+i)&7;}};',
    'for(let i=0;i<8042;i++) a.add(i);',
    'const o={v:7,valueOf(){n++;return 3;}}; let s=0;',
    'for(let i=0;i<5010;i++)s+=o;console.log(a.v,s,n);'
  ].join('\n'), 0, 1);
  compare('dynamic bound', 'let n=20010; for(let k=0;k<n;k++)n-=1; console.log(n);', 0, 0);
  compare('overflow', 'let n=1;for(let i=1;i<10000;i++)n=n*i;console.log(n);', 0, 0);
  compare('deadline', repeat, 0, 0, ['--deadline-ms','20000']);
  compare('interpreter only', repeat, 0, 0, ['--no-fast-paths']);
  console.log(programs + ' batches, ' + cases.length + ' generated loops, ' + hits + ' native hits, ' + compiled + ' compilations, ' + units + ' functions and loops compiled as units. Outputs and steps match.');
} finally {
  rmSync(dir, {recursive: true, force: true});
}
