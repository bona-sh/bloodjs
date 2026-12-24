// refused: Math.random is not deterministic
export const systems = [{ name: "x", run(ctx) { const t = ctx.transforms;
ctx.hud.score = Math.random();
} }];
