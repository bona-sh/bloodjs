// products that round in f64 followed by bit operations

export const systems=[{name:"x",run(ctx){const t=ctx.transforms;let k=0;
const x=ctx.tick*94906265;const y=x*94906267;ctx.hud.score=y;t[0]=y%10;t[1]=y&255;const z=x*x*x;t[2]=z%10;t[3]=z&65535;
}}];
