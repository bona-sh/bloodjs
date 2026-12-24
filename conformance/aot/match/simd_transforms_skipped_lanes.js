// the step needs 62 floats of transforms and has 72; t[i * 12] past them is only skipped by its condition
// entities: 6
const o = new Float64Array(16);
export const systems = [{ name: 's', run(ctx) {
  const t = ctx.transforms;
  for (let i = 0; i < 16; i++) {
    o[i] = o[i] * 0.5 + (i < 6 ? t[i * 12] * 2 : 1) * 0.25 - 1;
  }
  ctx.hud.score = o[1];
} }];
