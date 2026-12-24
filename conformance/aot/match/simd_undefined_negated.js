// c[i + 3] is undefined for i >= 17, and only negated where q > -100
// entities: 6
const a = new Float64Array(20), c = new Int32Array(20), o = new Float64Array(20);
export const systems = [{ name: 's', run(ctx) {
  a[ctx.tick] = 2.5; c[ctx.tick] = ctx.tick * 3 - 7;
  for (let i = 0; i < 20; i++) {
    const q = c[i + 3];
    o[i] = Math.sqrt(a[i]) * 0.5 + a[i] * 0.25 - (q > -100 ? Math.clz32(-q) : 2) / 3;
  }
  ctx.hud.score = o[1] + o[19];
} }];
