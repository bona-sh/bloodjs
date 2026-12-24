// undefined from an integer array through results, parameters and defaults
const a = new Int32Array(3); function g(i) { return a[i]; } function h(v) { return v === undefined ? -5 : v * 2; } function k(v = 11) { return v; }
export const systems = [{ name: "x", run(ctx) {
  const t = ctx.transforms;
  ctx.hud.score = h(g(ctx.tick)) + h(g(1)) * 10 + k(g(ctx.tick)) * 100; a[1] = ctx.tick; a[2] = -3;
} }];
