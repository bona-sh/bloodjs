const q = [1, 2, 3];
export const systems = [{ name: "t", run(ctx) { const [a, b] = q; ctx.hud.score = a + b; } }];
