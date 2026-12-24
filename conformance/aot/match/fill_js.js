// fill() on a plain array: negative start and end
const a=[1,2,3,4,5];
export const systems=[{name:"x",run(ctx){const t=ctx.transforms;let k=0;
a.fill(ctx.tick,1,-1);for(const v of a)t[k++]=v;a.fill(0.5,-2);for(const v of a)t[k++]=v;
}}];
