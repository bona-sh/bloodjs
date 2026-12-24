// `break` in the middle of what would be a chunk: nothing after it may run
// entities: 16
const a = new Float64Array(30);
export const systems = [{ name: 's', run(ctx) {
  const t = ctx.transforms;
  for (let k = 0; k < 9; k++) {
    for (let i = 0; i < 30; i++) {
      a[i] = a[i] * 0.5 + i * 0.25 + k * 0.1;
      t[i] = t[i] * 0.5 + a[i] * 0.125 - 0.5;
      if (i === k) break;
      t[i + 40] = a[i] * 2 - t[i] * 0.5 + 0.1;
    }
  }
  let s = 0;
  for (let k = 0; k < 6; k++) {
    for (let i = 0; i < 12; i++) { s += a[i] * 0.5 - t[i] * 0.25; if (s > 20 + k) break; }
  }
  ctx.hud.score = s;
} }];
