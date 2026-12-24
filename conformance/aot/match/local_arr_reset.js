// an array made in a function is new on every call
function f(n) { const b = new Float64Array(4); b[n & 3] += n; b[0] += 1; return b[0] + b[1] * 10 + b[2] * 100; }
export const systems = [{ name: "x", run(ctx) {
  const t = ctx.transforms;
  ctx.hud.score = f(1) + f(2) * 3 + f(0);
} }];
