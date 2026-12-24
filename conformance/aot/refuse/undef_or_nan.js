// comparing a float array read with undefined when it may be NaN
const F=new Float32Array(4);
export const systems=[{name:"x",run(ctx){F[0]=ctx.transforms[0]/0*0;ctx.hud.score=F[ctx.tick]===undefined?1:2;}}];
