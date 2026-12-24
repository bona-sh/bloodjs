// systems changed after its declaration
export const systems = [{ name: "x", run(ctx) { ctx.hud.score = 1; } }];
systems.push({ run(ctx) { ctx.hud.score = 2; } });
