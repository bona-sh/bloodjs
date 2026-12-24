// a run function replaced later
export const systems = [{ name: "x", run(ctx) { ctx.hud.score = 1; } }];
systems[0].run = (ctx) => { ctx.hud.score = 2; };
