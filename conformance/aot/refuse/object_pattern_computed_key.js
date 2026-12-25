const o = { a: 2 };
export const systems = [{ name: "t", run(ctx) { const k = "a"; const { [k]: x } = o; ctx.hud.score = x; } }];
