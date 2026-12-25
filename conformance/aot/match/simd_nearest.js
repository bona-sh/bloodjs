// the nearest of many, with ties, NaN and values carried between chunks
// entities: 25
export const systems = [{ name: 's', run(ctx) {
  const t = ctx.transforms;
  for (let i = 0; i < 25; i++) { t[i * 12] = (i * 7 % 11) - 5; t[i * 12 + 1] = (i * 5 % 9) - 4; }
  t[7 * 12] = NaN;
  let score = 0;
  for (let i = 0; i < 25; i++) {
    const px = t[i * 12] + ctx.tick * 0.5, py = t[i * 12 + 1];
    let best = 1e9, at = -1, second = 1e9;
    for (let j = 0; j < 25; j++) {
      const dx = t[j * 12] - px, dy = t[j * 12 + 1] - py;
      const d = dx * dx + dy * dy + Math.abs(dx - dy) * 0.5;
      if (d < best) { second = best; best = d; at = j; }
    }
    let far = -1;
    for (let j = 24; j >= 0; j--) {
      const dx = t[j * 12] - px, dy = t[j * 12 + 1] - py;
      const d = Math.sqrt(dx * dx + dy * dy) * 1.5 - dx / 3;
      if (d >= far) far = d;
    }
    t[i * 12 + 5] = at; t[i * 12 + 6] = best; t[i * 12 + 7] = second; t[i * 12 + 8] = far;
    score = score * 0.75 + at;
  }
  ctx.hud.score = score;
} }];
