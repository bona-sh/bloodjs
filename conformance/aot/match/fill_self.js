// fill() arguments that assign the variable read by an earlier argument
const a=new Float64Array(6);let g=2;
export const systems=[{name:"x",run(ctx){const t=ctx.transforms;let k=0;
a.fill((g=3),g-1,g=5);t[0]=g;for(const v of a)t[++k]=v;g=2;
}}];
