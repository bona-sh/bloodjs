// locals changed under conditions, booleans, ternaries, and values of || and &&
// entities: 16
const a = new Float64Array(26);
export const systems = [{ name: 's', run(ctx) {
  const t = ctx.transforms;
  for (let i = 0; i < 26; i++) a[i] = (i * 5 % 9 - 4) * 0.5 + (i === 11 ? NaN : 0);
  for (let i = 0; i < 26; i++) {
    let x = a[i], y;
    const neg = x < 0;
    let far = false;
    if (neg) { x = -x * 1.5 + 0.25; y = x * 2; } else if (x > 1) { y = x - 0.5; far = x > 1.5; }
    if (y > 2) { const x = y * 0.5; y = x + 1; far = !far; }
    const z = far ? x * 3 - 1 : neg ? x / 3 : x || 9;
    const w = (x && z) + (a[i] || -7) * 0.5;
    t[i] = x; t[i + 26] = y; t[i + 52] = z; t[i + 78] = w; t[i + 104] = far; t[i + 130] = neg && !far ? z : w;
  }
  ctx.hud.score = t[5] + t[60];
} }];
