const o = { a: 1, b: 2 };
export const systems = [{ name: "t", run(ctx) { let a, b; ({ a, b } = o); ctx.hud.score = a + b; } }];
