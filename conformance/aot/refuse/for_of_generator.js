function* g() { yield 1; yield 2; }
export const systems = [{ name: "t", run(ctx) { let s = 0; for (const x of g()) s += x; ctx.hud.score = s; } }];
