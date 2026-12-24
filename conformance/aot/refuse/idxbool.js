// a boolean index
const a = [5, 6, 7]; const t = new Float32Array([1, 2, 3]);
export const systems = [{ name: "x", run(ctx) {
const b = ctx.tick > 2; ctx.hud.score = a[b] === undefined ? 1 : 2; ctx.transforms[0] = t[b] === undefined ? 1 : 2;
} }];
