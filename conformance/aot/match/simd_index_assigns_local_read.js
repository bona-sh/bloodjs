// the same where the element is read
// entities: 6
const a = new Float64Array(20), o = new Float64Array(20);
export const systems = [{ name: 's', run(ctx) {
  a[ctx.tick] = 2.5;
  for (let i = 0; i < 10; i++) {
    let k = 0;
    const v = a[k = i + 3] * 0.5 + 1;
    o[i] = v * k + v / 3 - v * v;
  }
  ctx.hud.score = o[4];
} }];
