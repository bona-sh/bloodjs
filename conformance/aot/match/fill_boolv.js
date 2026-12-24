// fill() with booleans as value, start and end
const a=new Float64Array(6);let b=false;
export const systems=[{name:"x",run(ctx){const t=ctx.transforms;let k=0;
b=!b;a.fill(b);a.fill(b,true,3);a.fill(7,b);for(const v of a)t[k++]=v;
}}];
