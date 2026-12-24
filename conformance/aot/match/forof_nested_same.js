// two for-of loops over one array that changes
const a = new Int32Array([1, 2, 3]);
export const systems = [{ name: "x", run(ctx) {
  const t = ctx.transforms;
  let s = 0; for (const x of a) for (const x of a) { s = s * 2 + x; if (x === 2) a[2]++; } ctx.hud.score = s;
} }];
