// a function that returns an array
const a = new Float32Array([1, 2]); function g() { return a; }
export const systems = [{ name: "x", run(ctx) {
  const t = ctx.transforms;
  ctx.hud.score = g()[1];
} }];
