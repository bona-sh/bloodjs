const o = { a: 1 }, p = { ...o, b: 2 };
export const systems = [{ name: "t", run(ctx) { ctx.hud.score = p.a; } }];
