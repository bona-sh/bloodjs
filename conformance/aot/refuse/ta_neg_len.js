// negative array length throws
const v = new Float32Array(-1);
export const systems = [{ name: "x", run(ctx) {
  const t = ctx.transforms;
  ctx.hud.score = v.length;
} }];
