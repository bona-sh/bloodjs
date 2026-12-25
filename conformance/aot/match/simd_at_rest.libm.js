// hypot and atan2 of things that do not move, next to things that do
// entities: 6
const a = new Float64Array(24), b = new Float64Array(24), o = new Float64Array(24);
const V = new Float64Array([0, -0, 0, -0, 1, -1, 2.5, 1e-200, 0, 0, 0, 0]);
export const systems = [{ name: 's', run(ctx) {
  const t = ctx.transforms, k = ctx.tick;
  for (let i = 0; i < 24; i++) { a[i] = V[(i + k) % 12]; b[i] = V[(i * 5 + k * 3) % 12]; }
  for (let i = 0; i < 24; i++) { if (i % 7 !== 6) o[i] = Math.hypot(a[i], b[i]); }
  for (let i = 0; i < 24; i++) { t[i] = o[i]; t[i + 24] = 1 / o[i]; }
  for (let i = 0; i < 24; i++) { if (i % 7 !== 6) o[i] = Math.atan2(a[i], b[i]) + Math.sin(b[i]) * 0; }
  for (let i = 0; i < 24; i++) { t[i + 48] = o[i]; }
  for (let i = 0; i < 24; i++) { if (i % 7 !== 6) o[i] = Math.atan2(a[i] * 0, b[i]); }
  let s = 0;
  for (let i = 0; i < 24; i++) s = s * 0.5 + o[i] + (1 / o[i] < 0 ? 3 : 0);
  ctx.hud.score = s;
} }];
