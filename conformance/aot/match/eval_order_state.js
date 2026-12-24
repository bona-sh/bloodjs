// a function changes module state while the caller holds an old value
let m = 1;
function bump() { m *= 3; return m; }
export const systems = [{ name: "x", run(ctx) {
  const t = ctx.transforms;
  ctx.hud.score = m + bump() * m - (m += 1) + m * bump();
} }];
