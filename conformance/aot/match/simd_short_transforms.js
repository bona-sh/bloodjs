// a loop over more entities than there are: reads give undefined, stores nothing
// entities: 5
const a = new Float64Array(8);
export const systems = [{ name: 's', run(ctx) {
  const t = ctx.transforms;
  let s = 0;
  for (let i = 0; i < 8; i++) {
    const b = i * 12;
    t[b] = t[b] * 0.5 + t[b + 1] * 0.25 + 1;
    a[i] = t[b] * 2 + t[b + 11] * 0.5 - 0.5;
    t[b + 6] = a[i] - t[b] * 0.125;
  }
  for (let i = 0; i < 8; i++) if (a[i] > 0) s += a[i];
  ctx.hud.score = s;
} }];
