const o = { a: 1 };
export const systems = [{ name: "t", run(ctx) { ctx.hud.score = "a" in o ? 1 : 0; } }];
