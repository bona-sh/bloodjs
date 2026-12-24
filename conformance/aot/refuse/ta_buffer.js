// two views of one buffer
const v = new Float32Array([1, 2]); const w = new Int32Array(v.buffer);
export const systems = [{ name: "x", run(ctx) {
  const t = ctx.transforms;
  ctx.hud.score = w[1];
} }];
