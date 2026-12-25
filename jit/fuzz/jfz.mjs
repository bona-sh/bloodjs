// jfz.mjs SEED FILE: a random program for the JIT: loops over numbers, arrays, objects, closures, methods
import {writeFileSync} from 'fs';
let s=(+process.argv[2]*2654435761+12345)>>>0; const R=n=>{s^=s<<13;s>>>=0;s^=s>>>17;s^=s<<5;s>>>=0;return s%n}, P=a=>a[R(a.length)];
const K=['0','1','-1','2','3','7','0.5','-0.25','1e9','2147483647','-2147483648','-0','NaN','Infinity','1.5','100','65535','1e300'];
let vars=[],depth=0,id=0,inFn=0;
const TA=()=>P(['F','F','J','Y','X','Z','H','I','I','ho.f','ho.j','G[1]','G[0]']);
const num=d=>{ if(d<=0||R(4)==0) return R(3)&&vars.length?P(vars):P(K);
  switch(R(38)){case 33: return `Math.${P(['hypot','min','max'])}(${num(d-1)}, ${num(d-1)}, ${num(d-1)})`;case 34: return `Math.${P(['trunc','fround','atan','asin'])}(${num(d-1)})`;case 35: return `Math.${P(['imul','hypot'])}(${num(d-1)}, ${num(d-1)}${P(['',', 0.3, 1.7'])})`;case 36: return `N(mp.get((${num(d-1)}) & 15))`;case 37: return P(['mp.size','st.size','tx.length','o.kind.length','lists.size']);case 26: return `(${num(d-1)} ${P(['<<','>>','>>>'])} ${P([num(d-1),'3','0','16'])})`;case 27: return `(~${num(d-1)})`;
  case 28: return `Math.${P(['round','round','sign'])}(${num(d-1)})`;case 29: return `Math.${P(['sin','cos','tan','exp','log'])}(${num(d-1)})`;case 30: return `(${num(d-1)}) ** ${P(['2','3','0.5','-1','10',num(d-1)])}`.replace(/^(.*)$/,'($1)');
  case 31: return `Math.${P(['pow','atan2'])}(${num(d-1)}, ${num(d-1)})`;case 32: return `(${P(['0.5','3','100'])} - ${num(d-1)} * ${num(d-1)})`;case 21:case 22:case 23:case 24: return `N(${TA()}[${idx(d-1)}])`;case 25: return `${TA()}.length`;
  case 0:case 1:case 2: return `(${num(d-1)} ${P(['+','-','*'])} ${num(d-1)})`;
  case 3: return `(${num(d-1)} / ${num(d-1)})`; case 4: return `(${num(d-1)} % ${num(d-1)})`;
  case 5: return `Math.${P(['floor','ceil','abs','sqrt'])}(${num(d-1)})`;
  case 6: return `Math.${P(['min','max','hypot'])}(${num(d-1)}, ${num(d-1)})`;
  case 7: return `(${num(d-1)} ${P(['&','|','^'])} ${num(d-1)})`;
  case 8: return `(${cond(d-1)} ? ${num(d-1)} : ${num(d-1)})`;
  case 9: return `N(A[${idx(d-1)}])`; case 10: return `N(B[${idx(d-1)}])`;
  case 11: return `${P(['o','p','q'])}.${P(['x','y','z'])}`;
  case 12: return `${P(['o','p','q'])}.get(${num(d-1)})`;
  case 13: return P(['cap','cnt']); case 14: return `(- ${num(d-1)})`;
  case 15: return `f${R(3)}(${num(d-1)}, ${num(d-1)})`;
  case 17: return `N(${P(['o','p','q'])}.${P(['w','nope','t'])} ?? ${num(d-1)})`;
  case 18: return `(B[${idx(d-1)}] ?? ${num(d-1)})`.replace(/^/,'N(')+')';
  case 19: return `keep[(${num(d-1)}) & 3](${num(d-1)})`;
  case 20: return `T(${P(['tx','ty','"run"','o.kind','p.kind','q.kind'])})`;
  case 16: return P(['A.length','B.length','os[1].x','os[i&3].y'.replace('i',vars.length?P(vars):'1')]);
  }};
const idx=d=>R(3)?`((${num(d)}) & 15)`:R(4)?P(vars.length?vars:['3']):num(d);
const cond=d=>{switch(R(12)){case 9: return `${P(['tx','ty','o.kind','q.kind'])} ${P(['===','!=='])} ${P(['tx','ty','"run"','"b"','o.kind','p.kind'])}`;case 10: return `typeof ${P(['B['+idx(0)+']','o.nope','p.w','q.w','tx','o.t','bump','flag'])} ${P(['===','!=='])} ${P(['"number"','"undefined"','"object"','"string"','"function"'])}`;case 11: return P(['o.nope','q.w === undefined','p.nope != null','q.w','(o.t ?? flag)','tx']);case 0:return `${num(d)} === ${num(d)}`;case 1:return `${num(d)} !== ${num(d)}`;case 2:return `!(${num(d)} ${P(['<','<=','>','>='])} ${num(d)})`;case 3:return d>0?`(${cond(d-1)} && ${cond(d-1)})`:'true';case 4:return d>0?`(${cond(d-1)} || ${cond(d-1)})`:'false';case 5:return P(['o.t','o.t !== null','o.t == null','p === o.t','os[2] === q','B[3] === undefined','flag','!flag','q.t']);case 6: return `${num(d)}`;default:return `${num(d)} ${P(['<','<=','>','>='])} ${num(d)}`}};
const stmt=(d,ind)=>{const t='  '.repeat(ind);switch(R(80)){
  case 73: case 74: {const e=P(['x','y','m1','m3','z']);return `${t}for (const w of ${P(['M','M','[...os, ...M]','[...forms, o, ...M]'])}) { const u = w.${e}; if (${P(['u','w.'+e])} ${P(['===','!=='])} ${P(['w.'+P(['x','y','z','m2']),'tx','undefined','null',num(1),'o.t','B[(cap | 0) & 15]'])}) cnt += 1; ${P(['','r2 += N(w.'+P(['x','m2','kind'])+');','w.'+e+' = '+num(1)+';','if (typeof u === "number") r2 += u + w.'+e+';'])} }\n`}
  case 75: case 76: return `${t}{ let ne = 0; for (let j = 0; j < 16; j++) { const g = B[j], k = ${P(['B[(j + 1) & 15]','A[j]','hold[j & 7]','M[j].y','j === 3 ? tx : j','-0','tx + ""'])}; if (g ${P(['===','!=='])} k) ne++; ${P(['','else if (g === g) ne += 2;','if (k !== k) ne += 3;'])} } cnt += ne; }\n`;
  case 77: return `${t}{ const u = ${P(['o','p','q','M[(cap | 0) & 15]','M[('+num(1)+') & 15]'])}; delete u.${P(['w','m1','y','x','m3'])}; ${P(['','u.y = '+num(1)+';','u.x = '+num(1)+';','u.nope = 4;'])} r2 += N(u.x); }\n`;
  case 78: return `${t}for (const w of ${P(['M','os','forms'])}) { r2 += N(w.x) + N(w.${P(['y','nope','m1','kind'])}); ${P(['w.x = '+num(1)+';','w.x += 1;','w.m2 = '+num(1)+';',''])} }\n`;
  case 79: return `${t}{ const u = ${P(['o','q','M[7]','M[(cnt | 0) & 15]'])}; u.${P(['late','m5','y'])} = ${num(1)}; cnt += N(u.${P(['late','m5','y','x'])}); if (${cond(0)}) delete u.${P(['late','m5'])}; }\n`;
  case 70: return `${t}{ const kk = ${P(["'x'","tx","'m' + "+R(6),"'nope'","ty"])}, u = ${P(['o','p','q','M[(cap | 0) & 15]'])}; r2 += N(u[kk]); if (typeof u[kk] === 'number') u[kk] = ${num(1)}; }\n`;
  case 71: return `${t}{ const u = {}; for (const k in ${P(['o','p','M[(cap | 0) & 15]'])}) { if (o[k] !== u[k]) u[k] = ${P(['o[k]','k','k.length'])}; } M[(${num(1)}) & 15].y = u; r2 += Object.keys(u).length; }\n`;
  case 72: return `${t}for (const k of ['x', 'y', ${P(["'z'","'m3'","tx","2"])}]) { const u = ${P(['M[(cap | 0) & 15]','q','p'])}; r2 += N(u[k]); cnt += N(o[k]); if (N(u[k]) < ${num(0)}) u[k] = cap; }\n`;
  case 62:case 63: return `${t}{ const u = [${P(['','1, ',num(1)+', '])}...${P(['A','B','C','pairs[(cap | 0) & 7]','[]','hold[0]','[o, null]']).replace('hold[0]','(Array.isArray(hold[0]) ? hold[0] : C)')}${P(['',', '+num(1),', ...C'])}]; r2 += u.length + N(u[${idx(1)}]); u.push(${num(0)}); cnt += N(u.pop()); hold[(${num(1)}) & 7] = u; }\n`;
  case 64: return `${t}{ const u = { ${P(['','x: 5, ','m2: '+num(1)+', '])}...${P(['o','p','q','M[(cap | 0) & 15]','undefined','null','{ x: 2 }'])}${P(['',', x: '+num(1),', kk: 3',', ...M[2]'])} }; r2 += N(u.x) + N(u.kk) + N(u.m2); u.zz = ${num(0)}; M[(${num(1)}) & 15].y = u; }\n`;
  case 65: return `${t}if (${P(["'x'","'m1'","'m3'","tx","'nope'"])} in ${P(['o','q','M[(cap | 0) & 15]'])}) cnt += 1; else r2 -= ${num(1)};\n`;
  case 66: return `${t}for (const k in ${P(['o','p','M[(cap | 0) & 15]','{ a: 1, b: 2 }','null'])}) { r2 += k.length; if (k === 'y') ${P(['break','continue','cnt++'])}; }\n`;
  case 67: return `${t}r2 += N(${P(['Math.max','Math.min','Math.hypot','bump','N','((x, y, z) => z === undefined ? x : y)','keep[1]'])}(${P(['','2, '])}...${P(['pairs[(cap | 0) & 7]','[1, 2, 3]','C','C.slice(0, 3)','[]'])}));\n`;
  case 68: return `${t}{ const w = [${num(1)}, 2]; while (w.length) { const u = w.pop(); r2 += N(u); if (w.length < 6 && u > ${num(0)}) { w.push(u - 1, 1); if (cnt++ > 1e6) break; } if (r2 !== r2 || cnt % 50 > 45) break; } cnt += w.length + N([].pop()) + N(C.pop()); }\n`;
  case 69: return `${t}r2 += N(forms[(${num(1)}) & 7].area(...pairs[(${num(1)}) & 7]));\n`;
  case 51: return `${t}mp.set(${P(['('+num(1)+') & 15',num(1),'tx','o'])}, ${P([num(1),num(1),'o','undefined','ty','[1, 2]'])});\n`;
  case 52:case 53: {const v='l'+id++;return `${t}for (let j = 0; j < ${R(12)}; j++) { const ky = (${num(1)} + j) & 15; let ${v} = lists.get(ky); if (!${v}) { ${v} = [${num(1)}, j]; lists.set(ky, ${v}); } let top = -99; for (const y of ${v}) if (y < ${num(0)} && y > top) top = y; r2 += top; if (${v}.length < 9) ${v}.push(j); }\n`}
  case 54: return `${t}{ const u = ${P(['('+num(1)+') & 7','tx','p',num(1)])}; if (st.has(u)) { st.delete(u); cnt++; } else st.add(u); if (st.size > 20) st.clear(); }\n`;
  case 55:case 56: return `${t}{ const u = ${P(['tx','ty','o.kind','"lamp_"'])} + ${P(['(('+num(1)+') & 63)','ty','"x"'])}; cnt += u.length + (u.startsWith(${P(['"a"','tx','"la"'])}) ? 1 : 0); r2 += N(u.charCodeAt(${idx(1)})); if (u.length < 30) tx = u; mp.set(u, ${num(0)}); if (mp.size > 40) mp.clear(); }\n`;
  case 57: return `${t}r2 += ${P(['A','B','C'])}.indexOf(${num(1)}) + (${P(['B','C','os'])}.includes(${P([num(1),'o','null','undefined'])}) ? 1 : 0); for (const u of ${P(['A','C','B'])}.slice(${P(['','1','2, 5','-3','0, 99'])})) cnt += N(u);\n`;
  case 58: return `${t}for (const k of Object.${P(['keys','keys'])}(${P(['o','p','q','M[3]','M[9]'])})) { if (k === 'x') cnt++; r2 += k.length; }\n`;
  case 59: return `${t}for (const [k, v] of Object.entries(${P(['o','p','q','M[3]','M[9]'])})) { r2 += k.length; if (typeof v === 'number') cnt += v; }\n`;
  case 60: return `${t}for (const [u, v] of pairs) { const d = Math.hypot(u - ${num(0)}, v, ${num(1)}); if (d < ${num(1)}) r2 = Math.max(r2, d); pairs[(${num(1)}) & 7] = [${num(1)}, u]; }\n`;
  case 61: return `${t}if (${P(['Array.isArray('+P(['A','o','hold[1]'])+')','Number.isInteger('+num(1)+')','isNaN('+num(1)+')','Number.isFinite('+num(1)+')','Object.hasOwn(M[5], '+P(['"x"','"m3"','tx'])+')'])}) cnt += 2; else r2 += ${num(1)};\n`;
  case 48: return `${t}r2 += N(forms[(${num(1)}) & 7].${P(['area','area','size'])}(${num(1)}));\n`;case 49: return `${t}for (const u of forms) { cnt += u.area(${num(1)}) - u.x; ${P(['','u.x += 1;','if (u.zz !== undefined) r2 += 1;'])} }\n`;case 50: return `${t}forms[(${num(1)}) & 7] = new ${P(['P1','P2','P3','P4'])}(${num(1)});\n`;case 43:case 44: return `${t}{ const u = many[(${num(1)}) & 7]; r2 += N(u.${P(['get','add','add'])}(${num(1)})); cnt += u.${P(['get','two'])}(${num(1)}); }\n`;case 45: return `${t}r2 += N(each(k => ${num(1)} + k${P([''," * cap",' + cnt'])}, ${R(9)}));\n`;case 46: return `${t}for (const u of many) { cnt += u.${P(['get','add','two'])}(${num(1)}); if (${cond(1)}) break; }\n`;case 47: return `${t}many[(${num(1)}) & 7] = box(${num(1)});\n`;case 39:case 40: {const v='q'+id++,p=()=>P(['x','y','m1','m2','m3','m4','m5']);return `${t}for (let j = 0; j < M.length; j++) { const ${v} = M[j]; r2 += ${v}.x + N(${v}.${p()}) + (${v}.${p()} ?? ${num(0)}); if (${v}.${p()} === undefined) cnt++; ${P(['',`${v}.x = ${num(1)};`,`${v}.x += j; `,`${v}.y = ${v};`])} }\n`}
  case 41: return `${t}M[(${num(1)}) & 15].${P(['x','y','m1','m3'])} ${P(['=','='])} ${num(2)};\n`;
  case 42: return `${t}r2 += N(M[(${num(1)}) & 15].${P(['m1','m2','m6'])});\n`;
  case 33:case 34: {const v='l'+id++;return P([
   `${t}{ const ${v} = [${num(1)}, ${num(1)}, o, 'a']; cnt += ${v}[0]; hold[(${num(1)}) & 7] = ${v}; ${v}.push(${num(1)}); r2 += ${v}.length; }\n`,
   `${t}{ const ${v} = { x: ${num(1)}, y: ${num(1)}, k: null }; ${v}.x += ${num(1)}; hold[(${num(1)}) & 7] = ${v}; cnt += ${v}.x - ${v}.y; }\n`,
   `${t}{ const ${v} = { x: 1, y: hold[(${num(1)}) & 7], k: [] }; ${v}.k.push(${num(1)}); hold[(${num(1)}) & 7] = ${v}.k; }\n`,
   `${t}{ const ${v} = []; for (let j = 0; j < ${R(9)}; j++) ${v}.push({ j, w: ${num(1)} }); for (const g of ${v}) r2 += g.j; hold[(${num(1)}) & 7] = ${v}; }\n`,
   `${t}{ const ${v} = {}; hold[(${num(1)}) & 7] = ${v}; }\n`])}
  case 35: {const v='l'+id++;return `${t}{ const ${v} = hold[(${num(1)}) & 7]; if (Array.isArray(${v}) && ${v}.length > 0 && typeof ${v}[0] === 'number') r2 += N(${v}[0]); else if (${v} && ${v}.k !== undefined) r2 += N(${v}.x); }\n`}
  case 36: {const v='i'+id++;return `${t}for (let ${v} = 0; ${v} < ${P([20,60,300])}; ${v}++) { const h1 = [${v}, ${num(0)}], h2 = { a: h1, b: ${v} }; hold[${v} & 7] = ${P(['h1','h2','[h1, h2]'])}; r2 += h2.a[0] + h2.b; }\n`}
  case 37: {const v='l'+id++;return `${t}{ let ${v} = ${num(1)}; const g1 = k => ${v} + k + cap, g2 = k => { ${v} = k; return cnt; }; g2(${num(1)}); r2 += N(g1(${num(1)})); hold[${R(8)}] = g1; }\n`}
  case 38: return `${t}{ const g = hold[${R(8)}]; if (typeof g === 'function') r2 += N(g(${num(1)})); }\n`;
  case 28:case 29:case 30: if(d>0){const n=vars.length,v='e'+id++,a=P(['A','C','A','F','J','Y','X','H','I']);vars.push(v);const r=`${t}for (const ${v} of ${a}) {\n`+(R(3)?'':`${t}  if (${cond(1)}) ${P(['break','continue'])};\n`)+(a=='C'&&R(2)?`${t}  if (C.length < 30) C.push(${v} + 1);\n`:'')+block(0,ind+1).replace(new RegExp(v+' (=|\\+=|-=|\\*=) ','g'),'cnt $1 ')+`${t}}\n`;vars.length=n;return r} return '';
  case 31: return `${t}for (const w of os) { w.x += ${num(1)}; if (${cond(1)}) break; }\n`;
  case 32: return `${t}A[(${num(1)}) & 15] += ${num(1)}; ${TA()}[(${num(1)}) & 15] += ${num(1)}; cnt += F[(${num(1)}) & 15];\n`;case 22:case 23:case 24:case 25: return `${t}${TA()}[${idx(1)}] ${P(['=','=','+='])} ${P([num(2),num(2),num(2),'flag','undefined','null'])};\n`;case 26:case 27: if(d>0){const n=vars.length,v='i'+id++,a=TA(),b=TA();vars.push(v);const r=`${t}for (let ${v} = 0; ${v} < ${P([a+'.length','16','n'])}; ${v}++) {\n${t}  ${a}[${v}${P(['',' + 1',' - 1'])}] = ${b}[${v}] ${P(['+','-','*'])} ${num(1)};\n`+block(0,ind+1)+`${t}}\n`;vars.length=n;return r} return '';
  case 0:case 1:case 2: {const e=num(3); if(R(2)&&vars.length){const w=vars.filter(v=>!v.startsWith('i'));if(w.length)return `${t}${P(w)} ${P(['=','=','+=','-=','*='])} ${e};\n`} const v='v'+id++; const r=`${t}let ${v} = ${e};\n`; vars.push(v); return r;}
  case 3: return `${t}A[${idx(1)}] = ${num(2)};\n`.replace(/A\[(.*?)\] = /,(m,x)=>`A[(${x}) & 15] = `);
  case 4: return `${t}B[(${num(1)}) & 15] = ${P([num(2),num(2),num(2),'o','null','undefined','true'])};\n`;
  case 5: return `${t}${P(['o','p','q'])}.${P(['x','y','z'])} ${P(['=','+=','-='])} ${num(2)};\n`;
  case 6: return `${t}${P(['cap','cnt'])} ${P(['=','+='])} ${num(2)};\n`;
  case 7: return `${t}if (C.length < 40) C.push(${num(2)}); else C.length = ${R(5)};\n`;
  case 8: return `${t}${P(['o','p','q'])}.t = ${P(['null','p','q','o','undefined'])};\n`;
  case 9: return `${t}flag = ${cond(1)};\n`;
  case 10: return `${t}os[(${num(1)}) & 3] = ${P(['o','p','q'])};\n`;
  case 11:case 12: if(d>0){const n=vars.length;let r=`${t}if (${cond(2)}) {\n`+block(d-1,ind+1);vars.length=n;r+=`${t}}`;if(R(2)){r+=` else {\n`+block(d-1,ind+1);vars.length=n;r+=`${t}}`}return r+'\n'} return '';
  case 13:case 14: if(d>0){const n=vars.length,v='i'+id++;vars.push(v);const r=`${t}for (let ${v} = ${P(['0','1','-3'])}; ${v} < ${P(['3','7','A.length','C.length','n'])}; ${v}++) {\n`+block(d-1,ind+1)+(R(3)?'':`${t}  if (${cond(1)}) ${P(['break','continue'])};\n`)+block(0,ind+1)+`${t}}\n`;vars.length=n;return r} return '';
  case 15: if(d>0){const n=vars.length,v='i'+id++;vars.push(v);const r=`${t}let ${v} = ${R(6)}; while (${v}-- > 0) {\n`+block(d-1,ind+1)+`${t}}\n`;vars.length=n;return r} return '';
  case 18: return `${t}{ let c${id} = ${num(1)}; keep[(${num(1)}) & 3] = k => { c${id} += k; return c${id}; }; bump(keep[${R(4)}](${num(1)})); }\n`.replace(/$/,m=>{id++;return m});
  case 19: {const v='i'+id++;return `${t}for (let ${v} = 0; ${v} < ${R(9)}; ${v}++) { ${R(3)?'':`keep[${v} & 3] = k => ${v} + k; `}let d${v} = ${v} * 2; const e = () => d${v}; d${v} += 1; cnt += e() + ${v}; }\n`}
  case 20: return `${t}${P(['tx','ty','o.kind','p.kind','q.kind'])} = ${P(['"run"','"a"','"b"','tx','ty','o.kind','"a" + ('+num(0)+')'])};\n`;
  case 21: return `${t}if (${P(['tx','ty'])}.length > 30) tx = "a";\n`;
  case 16: return `${t}bump(${num(1)});\n`;
  case 17: return inFn&&R(3)==0?`${t}if (${cond(1)}) return ${num(2)};\n`:'';
  }};
const block=(d,ind)=>{let r='';for(let i=R(3)+1;i>0;i--)r+=stmt(d,ind);return r};
let o=`'use strict';
class V { constructor(x, y) { this.x = x; this.y = y; this.z = 0; this.t = null; this.kind = 'run'; } get(k) { return this.x * k + this.y; } }
class W extends V { constructor(x) { super(x, 1); this.w = x; } get(k) { this.z += 1; return this.w - k; } }
class U { constructor() { this.kind = 'b'; this.t = null; this.z = 3; this.y = 0.5; this.x = 9; } get(k) { return k < 0 ? this : this.x; } }
class P1 { constructor(x) { this.x = N(x); } area(k) { return this.x + k; } size() { return 1; } }
class P2 extends P1 { area(k) { return this.x * k; } size() { return super.size() + 1; } }
class P3 extends P1 { area(k) { return k - this.x; } get zz() { return 5; } }
class P4 extends P2 { area(k) { return super.area(k) - 1; } size() { return this.x; } }
const N = v => typeof v === 'number' ? v : v === undefined ? -7 : v === null ? -8 : 11;
const T = v => v === 'run' ? 1 : v === 'a' ? 2 : typeof v === 'string' ? 3 : 4;
function make(n) {
  const A = [], B = [], C = []; let cap = 0, cnt = 1.5, flag = false;
  for (let i = 0; i < 16; i++) { A.push(i * 3 - 5); B.push(i % 3 ? i * 0.5 : i); }
  const o = new V(1, 2), p = new W(3), q = ${P(['new V(0.5, -1)','new W(7)','new U()'])}; q.get = undefined; delete q.get; const os = [o, p, q, o];
  const F = new Float64Array(16), J = new Int32Array(16), Y = new Uint8Array(16), X = new Float32Array(20), Z = new Uint32Array(16), H = new Uint16Array(9), I = new Int16Array(16); const ho = { f: F, j: new Int32Array(16).fill(5) }, G = [new Uint8Array(12).fill(200), X]; for (let i = 0; i < 16; i++) { F[i] = i / 3; J[i] = i * 1e8; Y[i] = i * 37; Z[i] = -i; I[i] = i * 4099; }
  const mp = new Map(), st = new Set([1, 2]), lists = new Map(), pairs = []; for (let i = 0; i < 8; i++) { mp.set(i, i * 1.1); pairs.push([i * 0.37, i - 3]); } let tx = 'run', ty = 'b', r2 = 0; const M = []; for (let i = 0; i < 24; i++) { const w = i % 7 === 6 ? new V(i, 2) : i % 11 === 10 ? new U() : i % 13 === 12 ? { get m2() { return this.x + 1; }, x: 1, set m1(v) { this.x = v; } } : { x: i }; for (let b = 0; b < 5; b++) if (b !== 1 && b !== 0 && ((i * 5) >> b) & 1) w['m' + (b + 1)] = b * i; if (i % 4) w.y = i; if (i === 20) Object.freeze(w); M.push(w); }
  const hold = [1, 2, 3, 4, 5, 6, 7, 8]; const keep = [k => k, k => -k, k => k + 1, k => 2];
  const box = n => ({ get: k => n + k, add(k) { n += k; if (!(n < 1e6 && n > -1e6)) n = 1; return n; }, two: k => { const g = j => j * n; return g(k) + g(1); } }); const many = []; for (let i = 0; i < 8; i++) many.push(box(i));
  const each = (g, n) => { let t = 0; const h = j => { t += g(j); return t; }; for (let i = 0; i < n; i++) h(i); return t; };
  const forms = [0, 1, 2, 3, 4, 5, 6, 7].map(i => new [P1, P2, P3, P4][i & 3](i));
  const bump = k => { cnt += k; if (cnt > 1e6 || cnt !== cnt) cnt = 0; cap++; };
`;
o=o.replace(' q.get = undefined; delete q.get;',R(4)?'':' q.get = undefined; delete q.get;').replace("return k < 0 ? this : this.x;","return k < 0 ? this.y : this.x;");
for(let f=0;f<3;f++){vars=['a','b'];inFn=1;const b=block(1,2).replace(/f[0-2]\(/g,m=>+m[1]<f?m:'N(');o+=`  const f${f} = (a, b) => {\n${b}    return ${num(2).replace(/f[0-2]\(/g,m=>+m[1]<f?m:'N(')};\n  };\n`}
vars=['n'];
o+=`  const run = (n) => {\n    let r = 0;\n`;vars.push('r');o+=block(3,2)+block(2,2)+`    return ${num(2)};\n  };\n`;
o+=`  const show = () => JSON.stringify([F, J, Y, X, Z, H, I, ho.j, G[0]].map(a => Array.from(a)).flat().concat([[...mp].map(([k, v]) => N(k) + ':' + N(v)).join(), [...st].map(N).join(), JSON.stringify([...lists]), JSON.stringify(pairs), M.map(w => N(w.x) + '|' + N(w.m1) + '|' + N(w.m3) + '|' + N(w.m5)).join(), r2, JSON.stringify(hold, (k, v) => typeof v === 'function' ? 'f' : v instanceof V || v instanceof U ? 'obj' : v), tx, ty, many.map(u => u.get(0)).join(), forms.map(u => u.area(2) + '/' + u.size()).join(), o.kind, q.kind, keep.map(g => g.length), A, B.map(N), C, cap, cnt, flag, o.x, o.y, o.z, p.x, p.y, p.z, q.x, q.y, q.z, o.t === null, p.t === q, os.map(k => [o, p, q].indexOf(k))].flat()).map(v => typeof v === 'number' ? (Object.is(v, -0) ? '-0' : String(v)) : v));
  return { run, show, M };\n}\n`;
o+=`${+process.argv[2]%4?'':"for (let i = 0; i < 1500; i++) { const t = {}; t['zz' + i] = i; }\n"}let h = 0, log = []; const add = t => { for (let i = 0; i < t.length; i++) h = (h * 31 + t.charCodeAt(i)) % 1000000007; };
const m = [make(3), make(9)];
for (let k = 0; k < 60; k++) { ${R(4)?'':'if (k === 25) Object.prototype.m3 = 77; if (k === 40) delete Object.prototype.m3; if (k === 45) Object.setPrototypeOf(m[0].M[5], { m4: 3 }); '}let r; try { r = m[k % 5 === 4 ? 1 : 0].run(k % 7 === 6 ? k + 0.5 : k % 11); } catch (e) { r = e.name; } const t = String(Object.is(r, -0) ? '-0' : r) + m[0].show() + m[1].show(); add(t); if (k % 6 === 0) log.push(h); }
console.log(log.join(' '));\n`;
// Now and then so many shared variables that they are kept in scope arrays
if(+process.argv[2]%3===0){const z=[...Array(260)].map((_,i)=>'z'+i);o=o.replace("  const mp = new Map()",`  let ${z.map((v,i)=>v+' = '+i).join(', ')}; const zs = () => { ${z.map(v=>v+'++').join('; ')}; return z7; };\n  const mp = new Map()`).replace('let r = 0;\n','let r = zs() & 3;\n').replace(/\b(65535|100)\b/g,'z9');}
writeFileSync(process.argv[3],o);
