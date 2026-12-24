// loops over transforms.length in both directions, one write past the end

export const systems=[{name:"x",run(ctx){const t=ctx.transforms;let k=0;
for(let i=0;i<t.length;i++)t[i]+=i;t[t.length]=1;t[t.length-1]=2;for(let i=t.length;i-->0;)t[i]*=2;t[t.length-ctx.tick]+=0.5;
}}];
