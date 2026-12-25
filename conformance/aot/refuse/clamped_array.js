const q = new Uint8ClampedArray(3);
export const systems = [{ name: "t", run(ctx) { q[0] = 300; ctx.hud.score = q[0]; } }];
