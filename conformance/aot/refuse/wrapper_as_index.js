const a = [1, 2, 3], i = new Number(1);
export const systems = [{ name: "x", run(ctx) { ctx.hud.score = a[i] + ctx.tick; } }];
