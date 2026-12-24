// chained, compound and counting assignments, swaps, and indices computed on the way
// entities: 16
const a = new Float64Array(24), b = new Float32Array(24), c = new Uint8Array(24);
export const systems = [{ name: 's', run(ctx) {
  const t = ctx.transforms;
  for (let i = 0; i < 24; i++) { a[i] = b[i] = c[i] = i * 12.7 - ctx.tick * 0.5 - 3; }
  for (let i = 0; i < 24; i++) { a[i] += b[i] * 0.5 - 1; b[i] *= a[i] * 0.125 + 1; a[i]++; c[i]--; c[i] += a[i] * 0.5; }
  for (let i = 0; i < 24; i++) { const h = a[i]; a[i] = b[i] * 1.5 + 0.1; b[i] = h * 0.5 - 0.1; }
  for (let i = 0; i < 12; i++) { const h = a[i] * 0.5; a[i] = a[23 - i] * 0.5 + 1; a[23 - i] = h + 1.5; }
  for (let i = 0; i < 24; i++) { const x = a[i] * 0.5; t[i] = t[i + 24] = Math.fround(x * 3 - 1); t[i + 48] = (t[i] = x * 2) + 1; }
  for (let i = 0; i < 24; i++) { t[i + 72] = c[i]; t[i + 96] = b[i]; t[i + 120] = a[i]; }
  ctx.hud.score = a[3] + b[4] + c[5];
} }];
