// inverse hyperbolic tangent on integers, -0 and nested calls
function put(t, k, r) { let s = r; if (r > 1e30 || r < -1e30) s = r * 1.4996968138956309e-241; else if (r < 1e-30 && r > -1e-30) s = r * 6.668014432879854e+240; const p = Math.fround(s); t[k*3] = p; const q = Math.fround(s - p); t[k*3+1] = q; t[k*3+2] = s - p - q; }
const I=new Int32Array([0,1,-1,2,3,100,-2147483648,2147483647]);
export const systems = [{ name: "x", run(ctx) {
const t = ctx.transforms;
for(let i=0;i<9;i++){put(t,i,Math.atanh(I[i]));put(t,i+8,Math.atanh(-(I[i]&3)));put(t,i+16,Math.atanh(Math.atanh(I[i]*0.01)));put(t,i,1/Math.atanh(I[i]*-0));}
} }];
