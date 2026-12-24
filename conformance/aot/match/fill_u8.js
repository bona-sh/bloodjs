// fill() converts its value once per element type, also undefined and out-of-range numbers
const a=new Uint8Array(6);const u=new Uint32Array(5);const s=new Uint16Array(4);const f=new Float32Array(4);const z=new Int32Array(2);
export const systems=[{name:"x",run(ctx){const t=ctx.transforms;let k=0;
a.fill(-1.5);a.fill(300,1,2);u.fill(-1);u.fill(4294967297.9,1,2);s.fill(65537+0.5,1);f.fill(0.1);f.fill(1e39,1,2);a.fill(z[ctx.tick+2],4);f.fill(z[ctx.tick+1],2);for(const v of a)t[k++]=v;for(const v of u)t[k++]=v;for(const v of s)t[k++]=v;for(const v of f)t[k++]=v;
}}];
