// x++ on a variable that is undefined in some iterations
function put(t, k, r) { let s = r; if (r > 1e30 || r < -1e30) s = r * 1.4996968138956309e-241; else if (r < 1e-30 && r > -1e-30) s = r * 6.668014432879854e+240; const p = Math.fround(s); t[k*3] = p; const q = Math.fround(s - p); t[k*3+1] = q; t[k*3+2] = s - p - q; }
const A=new Int32Array([4,5,6]);const F6=new Float64Array(2);const F3=new Float32Array(2);const I8=new Int32Array(2);const U3=new Uint32Array(2);const U1=new Uint8Array(2);function idf(a){return a;}function id2(a,b){if(a===undefined)return b;return a;}
export const systems=[{name:"x",run(ctx){const t=ctx.transforms;let k=0;
for(let q=0;q<5;q++){let x; if(q&1) x=q*3-4; let y; if(q>2)y=q-2; const res=(x&&=2); put(t,k++,res); put(t,k++,x);}
}}];
