// the same with a q that all iterations share, undefined from tick 2 on
// entities: 6
const a = new Float64Array(20), c = new Int32Array(20), o = new Float64Array(20);
export const systems = [{ name: 's', run(ctx) {
  a[ctx.tick] = 2.5; c[ctx.tick] = ctx.tick * 3 - 7;
  const q = c[ctx.tick * 13];
  for (let i = 0; i < 20; i++) o[i] = Math.sqrt(a[i]) * 0.5 + a[i] * 0.25 - (q > -100 && a[i] < 5 ? Math.abs(q) : 2) / 3;
  ctx.hud.score = o[1];
} }];
