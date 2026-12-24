// while ((v = a[i++]) !== undefined)
const a = new Uint8Array([3, 1, 0, 5]);
export const systems = [{ name: "x", run(ctx) {
 const T = ctx.transforms;
let i = ctx.tick - 1, v, n = 0; while ((v = a[i++]) !== undefined) { n += v; } ctx.hud.score = n * 10 + i; T[0] = v; for (let j = 0, w; (w = a[j++]); ) T[1] = w; let k = 0; while (a[k]) k++; T[2] = k; k = 0; while (a[k++] != null); T[3] = k;
} }];
