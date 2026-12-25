const o = { *g() { yield 1; } };
export const systems = [{ name: "t", run(ctx) { o.g(); ctx.hud.score = 1; } }];
