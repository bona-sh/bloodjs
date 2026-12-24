// mulberry32: ToInt32, imul and >>> chains
let a=1;function r(){a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;}
export const systems=[{name:"x",run(ctx){const t=ctx.transforms;let k=0;
for(let i=0;i<30;i++)t[i]=r();ctx.hud.score=r();
}}];
