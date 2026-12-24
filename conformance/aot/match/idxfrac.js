// fractional, huge and NaN indices
const a = [5, 6, 7]; const t = new Float32Array([1, 2, 3]);
export const systems = [{ name: "x", run(ctx) {
const z = ctx.tick / 2; ctx.hud.score = (a[z] === undefined ? 100 : a[z]); t[z] = 9; ctx.transforms[0] = t[1] + t[2]; ctx.transforms[1] = a[1e9] === undefined ? 3 : 4; ctx.transforms[2] = t[4294967296] === undefined ? 3 : 4; ctx.transforms[3] = t[NaN] === undefined ? 3 : 4;
} }];
