// refused: misspelt property of a config object
const cfg = { speed: 1 };
export const systems = [{ name: "x", run(ctx) { const t = ctx.transforms;
ctx.hud.score = cfg.sped * 2;
} }];
