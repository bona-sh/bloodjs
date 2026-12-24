// fill with negative, fractional and infinite bounds
const a = [0, 1, 2, 3, 4, 5], t = new Float32Array(6);
export const systems = [{ name: "x", run(ctx) {
a.fill(7, 1, -1); t.fill(3, -2); a.fill(2, 4, 100); t.fill(1, 1.9, 2.9); let s = 0; for (let i = 0; i < 6; i++) s = s * 10 + a[i]; ctx.hud.score = s; for (let i = 0; i < 6; i++) ctx.transforms[i] = t[i]; t.fill(5, undefined, 1); ctx.transforms[7] = t[0]; t.fill(6, NaN, Infinity); t.fill(8, -Infinity, -5); ctx.transforms[8] = t[0] * 10 + t[1];
} }];
