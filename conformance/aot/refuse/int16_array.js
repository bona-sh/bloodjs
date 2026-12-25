const q = new Int16Array(3);
export const systems = [{ name: "t", run(ctx) { q[0] = 70000; ctx.hud.score = q[0]; } }];
