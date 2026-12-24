// ?? on a transforms element cannot tell undefined from NaN

export const systems=[{name:"x",run(ctx){const t=ctx.transforms;let k=0;
t[ctx.tick*1000]=1;t[11999999]=2;t[12000000]=3;t[ctx.tick]=t[11999999]??5;
}}];
