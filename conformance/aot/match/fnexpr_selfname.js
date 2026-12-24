// names of function expressions shadowed inside them
const f = function g(n) { const h = 2; return h + n; }; const k = function g(n) { const g = 2; return g + n; }; const j = function g(g) { return g; }; const m = function g(n) { var g = n; return g + 1; };
export const systems = [{ name: "x", run(ctx) {
  const t = ctx.transforms;
  ctx.hud.score = f(1) + k(2) * 10 + j(4) * 100 + m(1) * 1000;
} }];
