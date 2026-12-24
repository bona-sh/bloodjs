// an array name shadowed by a parameter and a block
const a = new Float32Array(3), u = new Float32Array(3);
function f(a) { { const a = u; a[0] += 1; } a[0] += 2; return a[0]; }
export const systems = [{ name: "x", run(ctx) {
  const t = ctx.transforms;
  ctx.hud.score = f(a) * 100 + f(u) + a[0] + u[0];
} }];
