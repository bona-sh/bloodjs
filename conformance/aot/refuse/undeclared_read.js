// refused: read of an undeclared variable
export const systems = [{ name: "x", run(ctx) { const t = ctx.transforms;
if (ctx.tick > 10) ctx.hud.score = notDefined; else ctx.hud.score = 1;
} }];
