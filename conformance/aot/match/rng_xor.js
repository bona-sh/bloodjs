// xorshift128 with module state
let x=123456789,y=362436069,z=521288629,w=88675123;function r(){const t=x^(x<<11);x=y;y=z;z=w;w=w^(w>>>19)^t^(t>>>8);return w>>>0;}
export const systems=[{name:"x",run(ctx){const t=ctx.transforms;let k=0;
for(let i=0;i<30;i++)t[i]=r()/7;ctx.hud.score=r();
}}];
