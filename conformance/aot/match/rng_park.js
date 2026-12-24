// Park-Miller generator: products just below 2^53
let s=1;function r(){s=s*16807%2147483647;return s;}
export const systems=[{name:"x",run(ctx){const t=ctx.transforms;let k=0;
for(let i=0;i<30;i++)t[i]=r();ctx.hud.score=s;
}}];
