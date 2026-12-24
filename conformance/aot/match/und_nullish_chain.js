// ?? chains over reads that may be out of range
const a = new Int32Array([1,2,3]);
export const systems = [{ name: "x", run(ctx) {
 const T = ctx.transforms;
ctx.hud.score = a[ctx.tick] ?? a[ctx.tick - 3] ?? 99; T[0] = a[10] ?? a[ctx.tick + 1] ?? 7; T[1] = a[-1] ?? 3; T[2] = a[0.5] ?? 4; T[3] = a[ctx.tick * 0.5] ?? 5; T[4] = a[NaN] ?? 6;
} }];
