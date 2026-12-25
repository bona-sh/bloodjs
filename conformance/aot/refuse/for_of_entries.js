const q = [1, 2, 3];
export const systems = [{ name: "t", run(ctx) { let s = 0; for (const [i, x] of q.entries()) s += x * i; ctx.hud.score = s; } }];
