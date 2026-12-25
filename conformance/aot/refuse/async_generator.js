async function* g() { yield 1; }
export const systems = [{ name: "t", run(ctx) { g(); ctx.hud.score = 1; } }];
