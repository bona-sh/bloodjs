// the same with a condition that does not depend on the loop variable
// entities: 6
const o = new Float64Array(12);
export const systems = [{ name: 's', run(ctx) {
  const t = ctx.transforms;
  for (let k = 0; k < 10; k++) {
    for (let i = 0; i < 12; i++) o[i] = o[i] * 0.5 + (k < 6 ? t[k * 12 + i] * 2 : 1);
  }
  ctx.hud.score = o[1];
} }];
