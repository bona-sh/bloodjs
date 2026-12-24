// undefined in an array literal
const a=[1,undefined,3];
export const systems=[{name:"x",run(ctx){const t=ctx.transforms;let k=0;
t[0]=a[1]===undefined?1:2;t[1]=a[2];
}}];
