// -0 as an index is element 0
const a = [5, 6, 7]; const t = new Float32Array([1, 2, 3]);
export const systems = [{ name: "x", run(ctx) {
const z = -(ctx.tick * 0); ctx.hud.score = a[z] + t[z] * 10; t[z] += 1; ctx.transforms[z] = 4;
} }];
