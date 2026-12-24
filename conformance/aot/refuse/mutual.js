// mutual recursion
function a(n) { return n <= 0 ? 0 : b(n - 1); } function b(n) { return n <= 0 ? 1 : a(n - 1); }
export const systems = [{ name: "x", run(ctx) {
  const t = ctx.transforms;
  ctx.hud.score = a(5);
} }];
