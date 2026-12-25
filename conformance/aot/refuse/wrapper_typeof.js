export const systems = [{ name: "x", run(ctx) { ctx.hud.score = typeof new Number(1) === "object" ? 1 : 0; } }];
