// FNV hash into Uint32Array with wrapping compound assignments
const m=new Uint32Array(4);
export const systems=[{name:"x",run(ctx){const t=ctx.transforms;let k=0;
let h=2166136261;for(let i=0;i<40;i++){h^=i;h=Math.imul(h,16777619);m[i&3]+=h;m[(i+1)&3]*=3;m[2]-=h>>>1;}for(const v of m)t[k++]=v;ctx.hud.score=h>>>0;
}}];
