// the same inside Math.imul
// entities: 6
const tbl = new Int32Array(24), o = new Float64Array(24);
export const systems = [{ name: 's', run(ctx) {
  const t = ctx.transforms;
  for (let i = 0; i < 24; i++) tbl[i] = i * 7 - 60;
  const u = tbl[ctx.tick * 6];
  for (let i = 0; i < 24; i++) {
    const v = tbl[i * 2], y = Math.sqrt(i * 1.5 + o[i]) / 3 + o[i] * 0.25;
    o[i] = y * 0.5 + (v !== undefined ? Math.imul(-v, 3) : 7) * 0.5 + Math.sqrt(y * y + 1) / 7;
  }
  for (let i = 0; i < 24; i++) t[i] = o[i];
  ctx.hud.score = o[3] + o[21];
} }];
