// booleans in an array literal
const a=[true,false];
export const systems=[{name:"x",run(ctx){const t=ctx.transforms;let k=0;
t[0]=a[0]?1:2;
}}];
