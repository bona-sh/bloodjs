// reads past either end of an array in the last or first lanes
// entities: 12
const a = new Float32Array(17), b = new Float64Array(17), c = new Int32Array(17);
export const systems = [{ name: 's', run(ctx) {
  const t = ctx.transforms;
  for (let i = 0; i < 17; i++) { a[i] = i * 0.5 + ctx.tick; c[i] = i * 3 - 9; }
  for (let i = 0; i < 17; i++) { b[i] = a[i + 2] * 0.5 + a[i] * 0.25 - a[i - 1] * 0.125; }
  for (let i = 0; i < 17; i++) { t[i] = b[i]; t[i + 17] = (c[i + 1] || 77) * 0.5 + a[i] / 3 + 1; }
  for (let i = 0; i < 17; i++) { t[i + 34] = (i > 0 ? a[i - 1] : -1) * 0.5 + (i < 16 ? a[i + 1] : -2) * 0.25 + b[3]; }
  for (let i = 0; i < 17; i++) { if (i >= 2 && a[i - 2] * 2 - 3 > c[i] * 0.5) { t[i + 51] = a[i - 2] * 1.5 + c[i - 2] * 0.5; } }
  let s = 0;
  for (let i = 0; i < 17; i++) if (b[i] < 1e9) s += b[i] * 0.5;
  ctx.hud.score = s;
} }];
