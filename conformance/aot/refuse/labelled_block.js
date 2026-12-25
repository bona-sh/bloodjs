export const systems = [{ name: "t", run(ctx) { let n = 0; a: { n = 1; if (ctx.dt > 0) break a; n = 2; } ctx.hud.score = n; } }];
