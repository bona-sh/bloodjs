const f = (...a) => a.length;
export const systems = [{ name: "t", run(ctx) { ctx.hud.score = f(1, 2); } }];
