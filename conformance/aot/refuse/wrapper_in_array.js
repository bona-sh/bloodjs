const a = [1, new Number(2), 3];
export const systems = [{ name: "x", run(ctx) { ctx.hud.score = a[1] + ctx.tick; } }];
