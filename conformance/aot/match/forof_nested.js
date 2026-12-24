// for-of over an array that its body and an inner loop modify
const a = new Int32Array([1, 2, 3]);
export const systems = [{ name: "x", run(ctx) {
const t = ctx.transforms;
let s = 0; for (const x of a) { for (const y of a) { if (y === x) continue; if (y > 2) break; s = s * 10 + x * y; } a[x - 1] = 4 - x; } ctx.hud.score = s;
} }];
