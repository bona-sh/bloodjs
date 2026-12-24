// subarray shares memory
const v = new Float32Array(4); const w = v.subarray(1, 3);
export const systems = [{ name: "x", run(ctx) {
  const t = ctx.transforms;
  w[0] = 1; ctx.hud.score = v[1];
} }];
