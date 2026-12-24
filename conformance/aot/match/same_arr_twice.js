// the same array passed for three parameters
const a = new Float32Array([1, 2, 3, 4]);
function mul(d, x, y) { d[0] = x[0] * y[1]; d[1] = x[1] + y[0]; d[2] = x[0]; return d[0] + d[1] + d[2]; }
export const systems = [{ name: "x", run(ctx) {
  const t = ctx.transforms;
  ctx.hud.score = mul(a, a, a); t[0] = a[0]; if (ctx.tick === 3) a.fill(0.5, 1);
} }];
