// random: nested effects in expressions and loops
function put(t, k, r) { let s = r; if (r > 1e30 || r < -1e30) s = r * 1.4996968138956309e-241; else if (r < 1e-30 && r > -1e-30) s = r * 6.668014432879854e+240; const p = Math.fround(s); t[k*3] = p; const q = Math.fround(s - p); t[k*3+1] = q; t[k*3+2] = s - p - q; }
const I=new Int32Array([0,-1,5,2147483647,-2147483648,3,0,1]);const U=new Uint32Array([4294967295,0,7,2147483648,1,2,3,4]);const B=new Uint8Array(8);const F=new Float64Array([0.5,-0,1e20,-7,0,0,0,0]);let g=2;let gf=0.25;let gb=true;
function f1(a, b) { if (a > b) return a - b; g += 1; return b; }
function f2(a) { gf = a; return g; }
function f3(c, a) { return c ? a : -g; }
function f4(a, c) { return a < 3 ? c : !c; }
export const systems=[{name:"x",run(ctx){const t=ctx.transforms;let k=20;
for(let q=0;q<6;q++){ let x=q-3; let y=q*0.5; let z=-(q&1); let b=q>3; let u; if(q>1)u=q-4;
put(t, k++, Math.imul(I[(Number((I[q] > 0)) + (U[(g) & 3]++)) & 3], (((x && F[q&3]) / (-q)) - (B[q] & 15))));
put(t, k++, f3(Number.isInteger(ctx.tick | 0), (F[(U[(x) & 3]++) & 7] *= Math.sign(t.length))));
put(t,k++,x);put(t,k++,y);put(t,k++,z);put(t,k++,b?1:0);}
put(t,k++,g);put(t,k++,gf);put(t,k++,gb?1:0);for(let i=0;i<8;i++){put(t,k++,I[i]);put(t,k++,U[i]);put(t,k++,B[i]);put(t,k++,F[i]);}
if(!(g<1e6&&g>-1e6))g=1;
}}];
