// sums over neighbours that pass a test, computed without a branch
// entities: 20
const next = new Int32Array(20), head = new Int32Array(4);
export const systems = [{ name: 's', run(ctx) {
  const t = ctx.transforms;
  head.fill(-1);
  for (let i = 0; i < 20; i++) { t[i * 12] = (i * 7 % 11) * 0.5; t[i * 12 + 1] = i === 9 ? NaN : (i * 5 % 9) * 0.5; const h = i & 3; next[i] = head[h]; head[h] = i; }
  let seen = 0;
  for (let i = 0; i < 20; i++) {
    const px = t[i * 12], py = t[i * 12 + 1];
    let n = 0, sx = -0, sy = -0, ax = 0, ints = 0;
    for (let h = 0; h < 4; h++) {
      let j = head[h];
      while (j !== -1) {
        const b = j * 12, dx = t[b] - px, dy = t[b + 1] - py, d2 = dx * dx + dy * dy;
        if (d2 < 9 && d2 > 0) { n++; ax += t[b + 1] * 0.5; ints += j; if (d2 < 2.5) { sx -= dx / d2; sy -= dy / d2; } else { sy += dx; } }
        j = next[j];
      }
    }
    if (n > 0) { const inv = 1 / n; ax = ax * inv; seen += n; }
    t[i * 12 + 4] = n; t[i * 12 + 5] = 1 / sx; t[i * 12 + 6] = sy; t[i * 12 + 7] = ax; t[i * 12 + 8] = ints;
  }
  ctx.hud.score = seen;
} }];
