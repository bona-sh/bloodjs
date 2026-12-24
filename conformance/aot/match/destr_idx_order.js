// destructuring assignment to elements whose index changes
const a = new Float64Array(4); let i = 0;
export const systems = [{ name: "x", run(ctx) {
  const t = ctx.transforms;
  i = 0; [a[i++], a[i++], i] = [i + 1, i + 2, 3]; ctx.hud.score = a[0] + a[1] * 10 + a[2] * 100 + i * 1000; [i, a[i]] = [1, 5]; ctx.hud.score += a[1] * 1e4 + a[3] * 1e6;
} }];
