const q = new Float32Array(3);
export const systems = [{ name: "t", run(ctx) { const [a, b] = q; ctx.hud.score = a + b; } }];
