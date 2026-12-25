// an index that assigns a local, `a[k = i * 2]`, whose lanes are then read as a value
// entities: 6
const a = new Float64Array(20), o = new Float64Array(20);
export const systems = [{ name: 's', run(ctx) {
  for (let i = 0; i < 10; i++) {
    let k = 0;
    a[k = i * 2] = o[i] * 0.5 + 1;
    o[i] = k * 0.5 + 1;
  }
  ctx.hud.score = a[4];
} }];
