// an array chosen by a condition
const a = new Float32Array(3); const b = new Float32Array(3);
export const systems = [{ name: "x", run(ctx) {
  const t = ctx.transforms;
  const c = ctx.tick & 1 ? a : b; c[0] = 1; ctx.hud.score = a[0];
} }];
