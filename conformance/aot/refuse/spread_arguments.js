const q = [1, 2], f = (a, b) => a + b;
export const systems = [{ name: "t", run(ctx) { ctx.hud.score = f(...q); } }];
