// -0 stored in arrays and read back
const a = new Float64Array(4); const p = [0, 0, 0];
export const systems = [{ name: "s", run(ctx) {
a[ctx.tick & 3] = -(ctx.tick & 1) * 0; p[1] = -0 * ctx.tick; p[0] = p[1] + p[1]; ctx.hud.score = 1 / a[ctx.tick & 3]; ctx.transforms[0] = p[0]; ctx.transforms[1] = p[1]; ctx.transforms[2] = -p[2]; ctx.transforms[3] = p[2] * -5;
} }];
