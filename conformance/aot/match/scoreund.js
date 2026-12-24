// hud.score set from an integer array read that is out of range
const a=new Int32Array(2);
export const systems=[{name:"x",run(ctx){const t=ctx.transforms;let k=0;
ctx.hud.score=a[ctx.tick];t[0]=isNaN(ctx.hud.score)?1:2;
}}];
