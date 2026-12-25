const o = { get v() { return 2; }, w: 1 };
export const systems = [{ name: "t", run(ctx) { ctx.hud.score = o.w; } }];
