function twice(x) { return x + x; }
export const systems = [{ name: "x", run(ctx) { ctx.hud.score = twice(ctx.tick) + twice(new Number(ctx.tick)); } }];
