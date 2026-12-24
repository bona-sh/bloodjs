// a function changes an array element while the caller holds an old value
const a = new Float64Array(4);
function bump(b) { b[1] += 2; return b[1]; }
export const systems = [{ name: "x", run(ctx) {
  const t = ctx.transforms;
  ctx.hud.score = a[1] + bump(a) * a[1] - (a[1] += 1) + a[1] * bump(a);
} }];
