// a callback reads a let before it is initialised
const a = new Float32Array(3); function each(f) { for (let i = 0; i < 3; i++) f(i); } function g(i) { a[i] = z + i; } each(g); let z = 5;
export const systems = [{ name: "x", run(ctx) {
  const t = ctx.transforms;
  ctx.hud.score = a[1];
} }];
