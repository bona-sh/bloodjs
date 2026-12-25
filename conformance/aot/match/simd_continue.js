// `continue` in some lanes of a chunk, before and after other work
// entities: 16
const a = new Float64Array(29), b = new Float64Array(29);
export const systems = [{ name: 's', run(ctx) {
  const t = ctx.transforms;
  let n = 0, last = -1;
  for (let i = 0; i < 29; i++) {
    a[i] = a[i] * 0.9 + i * 0.05 - 0.3 - Math.sqrt(a[i] * a[i] + 1) * 0.01 + t[i] / 7 * 0.01;
    t[i + 60] = a[i] * 3 - b[i] / 3 + 1;
    if (a[i] < 0.1) continue;
    b[i] = b[i] * 0.5 + a[i] * a[i] - 0.2;
    if (b[i] > 0.8) { b[i] = b[i] - 0.75; n++; continue; }
    const c = a[i] * b[i] * 2.5 + 0.1;
    if (c > 0.3) { a[i] = c * 0.5 + b[i] * 0.125; } else { b[i] = c - a[i] * 0.25; continue; }
    t[i * 3] = c * 1.5 + a[i];
    { const d = c + 1; if (d > 1.5) continue; }
    last = i;
  }
  for (let i = 0; i < 29; i++) {
    const x = Math.sqrt(a[i] * a[i] + b[i] * b[i]) / 3 + a[i] * 0.5 - b[i] * 0.25;
    t[i + 160] = x * 2 - a[i] / 7;
    if (x < 0.2) continue;
    b[i] = x * 0.5 + b[i] / 3 - a[i] * x;
  }
  for (let i = 0; i < 29; i++) { t[i + 100] = a[i]; t[i + 130] = b[i]; }
  ctx.hud.score = n * 100 + last;
} }];
