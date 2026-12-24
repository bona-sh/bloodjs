// a nested call modifies the variable of an earlier argument
function put(t, k, r) { let s = r; if (r > 1e30 || r < -1e30) s = r * 1.4996968138956309e-241; else if (r < 1e-30 && r > -1e-30) s = r * 6.668014432879854e+240; const p = Math.fround(s); t[k*3] = p; const q = Math.fround(s - p); t[k*3+1] = q; t[k*3+2] = s - p - q; }
const F=new Float32Array(16);const D=new Float64Array(16);const I=new Int32Array(16);const U=new Uint32Array(16);const S=new Uint16Array(16);const B=new Uint8Array(16);let g=1;let gi=2;let gb=false;function inc(){g+=1;return g;}function setg(x){g=x;return x*2;}function rd(){return g*10;}function two(a,b){return a*100+b;}function three(a,b,c){return a*10000+b*100+c;}

export const systems=[{name:"x",run(ctx){const t=ctx.transforms;let k=0;let i=0;let x=0;let y=0;
put(t,k++,D[inc() & 7] = inc());put(t,k++,x);put(t,k++,y);put(t,k++,i);put(t,k++,g);for(let q=0;q<4;q++){put(t,k++,I[q]);put(t,k++,D[q]);put(t,k++,F[q]);put(t,k++,U[q]);put(t,k++,S[q]);put(t,k++,B[q]);}
}}];
