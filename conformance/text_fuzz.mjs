// Random JSON, regular expressions and string switches, compared with Node in the compiled and the interpreted modes.
// Regular expressions see no surrogates unless the other side is a BloodJS: without /u they match whole characters here.
// node conformance/text_fuzz.mjs ./bloodjs [--seed N] [--count N] [--against OTHER_BLOODJS]
import {spawnSync} from 'node:child_process';
import {mkdtempSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
const a=process.argv.slice(2),opt=(n,d)=>{const i=a.indexOf(n);return i<0?d:+a.splice(i,2)[1]};
const ai=a.indexOf('--against'),other=ai<0?null:a.splice(ai,2)[1];
const seed=opt('--seed',1),count=opt('--count',100),bin=a[0]??'./bloodjs',dir=mkdtempSync(join(tmpdir(),'text-fuzz-'));
let x;const rnd=n=>{x^=x<<13;x^=x>>>17;x^=x<<5;return (x>>>0)%n},pick=v=>v[rnd(v.length)];
const bits=['a','b','ab','0','7',' ','"','\\','\n','\t','\x00','\x1f','\x7f','é','ß','Ω','€','日本','😀','\ud800','\udc00','\ud83d','\ufdd0','\uffff','\u2028','/','abcdefgh','0123456789abcdef','K','\u212a','ſ','_','-'];
const text=max=>{let s='';const plain=rnd(3)===0;for(let n=rnd(max);n>0;n--)s+=plain?pick(['a','b','c',' ','xyz','1']):pick(bits);return s};
const value=d=>{const k=rnd(d>3?6:9);return k===0?null:k===1?rnd(2)===0:k===2?rnd(100000)-500:k===3?rnd(1000)/8:k<6?text(24):k<8?Object.fromEntries(Array.from({length:rnd(6)},(_, i)=>[rnd(4)?'k'+i:text(5),value(d+1)])):Array.from({length:rnd(5)},()=>value(d+1))};
const spoil=s=>{if(!s.length)return s;const i=rnd(s.length);return rnd(2)?s.slice(0,i)+pick(['"','\\','\\u12','\\ud800','\n','\x01',',','}',']','é','']) +s.slice(i+rnd(2)):s.slice(0,i)};
const atom=(d,f)=>{const k=rnd(d>2?10:15);return k<4?pick(['a','b','c','k','S','0','_','-',' ','é','ab','abc','xyz']):k===4?'.':k===5?pick(['\\d','\\w','\\s','\\S','\\W','\\D']):k===6?pick(['[a-c]','[^a]','[0-9é]','[^\\s"]','[A-Z]','[\\w-]']):k===7?pick(['^','$','\\b','\\B']):k===8?pick(['\\/','\\n','\\u00e9',other?'\\ud83d':'\\t']):k===9?'(?:'+pick(['ab','a|b','abc|xy|z','é|a','b0|c0'])+')':k===10?'('+re(d+1,f)+')':k===11?'(?:'+re(d+1,f)+')':k===12?'(?='+re(d+1,f)+')':k===13?'(?!'+re(d+1,f)+')':'(?<='+re(d+1,f)+')'};
const re=(d,f)=>{let s='';for(let n=1+rnd(4);n>0;n--){let t=atom(d,f);if(/^(\^|\$|\\b|\\B|\(\?[=!<])/.test(t)){s+=t;continue}if(t.length>1&&!/^[\\[(.]/.test(t))t='(?:'+t+')';s+=t+pick(['','','','','*','+','?','{1}','{2}','{1,3}','{0,2}','+?','*?'])}return rnd(5)===0?s+'|'+atom(d,f):s};
const words=['if','in','do','for','let','new','try','var','case','else','enum','null','this','true','void','with','break','catch','class','é','日本','😀','\ud800','','a','constructor','__proto__','length','1','10'];
let bad=0,slow=0;for(let n=0;n<count;n++){x=(Math.imul(seed+n,0x9E3779B1)>>>0)||1;for(let i=0;i<8;i++)rnd(2);
  const out=['const L=[];const show=v=>L.push(JSON.stringify(v)+"|"+(typeof v==="string"?v.length:""));'];
  for(let i=0;i<25;i++){const v=value(0);let s=JSON.stringify(v,null,rnd(4)?0:rnd(4));if(rnd(3)===0)s=spoil(s);out.push(`try{const v=JSON.parse(${JSON.stringify(s)});show(v);show(JSON.stringify(v));L.push(JSON.stringify(v,null,1).length)}catch(e){L.push(e.name)}`)}
  for(let i=0;i<30;i++){let f=pick(['','','g','y','gy'])+pick(['','i'])+pick(['','','m'])+pick(['','','s'])+pick(['','','u']);let r;for(;;){const p=re(0,f);try{r=new RegExp(p,f);break}catch{}}
    const subs=Array.from({length:4},()=>rnd(3)?text(rnd(4)?10:50):Array.from({length:rnd(40)},()=>pick(['a','b','c','k','0',' ','ab','xyz','é','-'])).join('')).map(s=>other?s:s.replace(/[\ud800-\udfff]/g,'~'));
    out.push(`{const r=new RegExp(${JSON.stringify(r.source)},${JSON.stringify(f)});for(const s of ${JSON.stringify(subs)}){for(const at of [0,${rnd(8)},${rnd(60)}]){r.lastIndex=at;for(let q=0;q<4;q++){const m=r.exec(s);L.push(m?m.index+":"+m.map(v=>v===undefined?"-":JSON.stringify(v)).join()+":"+r.lastIndex:"no"+r.lastIndex)}r.lastIndex=at;L.push(r.test(s),s.search(r),s.replace(r,"<$&>").length,s.split(r,9).length)}}}`)}
  {const w=words.slice();for(let i=w.length-1;i>0;i--){const j=rnd(i+1);[w[i],w[j]]=[w[j],w[i]]}const c=w.slice(0,3+rnd(24));if(rnd(3)===0)c.push(pick(c));const at=rnd(c.length+1);let b='';c.forEach((v,i)=>{if(i===at)b+='default:o+="d";'+(rnd(2)?'break;':'');b+=`case ${JSON.stringify(v)}:o+=${i}+",";`+(rnd(3)?'break;':'')});
    out.push(`function sw(v){let o="";switch(v){${b}}return o}const W=${JSON.stringify(words)}.concat([1,10,null,undefined,true,{length:2},["if"],new String("if"),{toString(){return "if"}},Symbol.iterator,10n,NaN]);for(let q=0;q<60;q++)for(const v of W){L.push(sw(v));if(typeof v==="string")L.push(sw(("#"+v).slice(1)))}`)}
  out.push('let h=0;for(const l of L){const s=String(l);for(let i=0;i<s.length;i++)h=(Math.imul(h,31)+s.charCodeAt(i))|0}console.log(h+"\\n"+L.map(l=>escape(String(l))).join("\\n"));');
  const f=join(dir,n+'.js');writeFileSync(f,out.join('\n'));
  const run=(b,...p)=>{const r=spawnSync(b,[...p,f],{encoding:'utf8',timeout:60000,maxBuffer:1<<28});return r.stdout+(r.status?r.stderr:'')};
  const want=other?run(other,'--unlimited'):run(process.execPath);for(const m of [[],['--jitless'],...(n%25?[]:[['--gc-stress']])]){const got=run(bin,'--unlimited',...m);if(got!==want&&/step budget|execution limit|StepBudget/i.test(got.slice(-300))){slow++;continue}if(got!==want){bad++;const p=want.split('\n'),q=got.split('\n');let i=1;while(i<p.length&&p[i]===q[i])i++;console.log(`seed ${seed+n} ${m}: ${f} line ${i} of ${p.length}\n  want ${p[i]?.slice(0,160)}\n  got  ${q[i]?.slice(0,160)}`)}}}
console.log(`${count} programs, ${bad} differ, ${slow} runs stopped at the step limit of a regular expression`);process.exit(bad?1:0);
