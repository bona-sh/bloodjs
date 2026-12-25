const o = { [Symbol.iterator]: 1 };
export const systems = [{ name: "t", run(ctx) { ctx.hud.score = 1; } }];
