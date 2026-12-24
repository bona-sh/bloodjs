// rotating array elements by destructuring
const v = new Float64Array([1, 2, 3]);
export const systems = [{ name: "x", run(ctx) {
  const t = ctx.transforms;
  [v[0], v[1], v[2]] = [v[1], v[2], v[0] + v[1]]; ctx.hud.score = v[0] * 1e4 + v[1] * 100 + v[2];
} }];
