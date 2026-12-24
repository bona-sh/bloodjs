// fill arguments with side effects and negative positions
const a = new Float64Array(10); let c = 0; function b() { return ++c; }
export const systems = [{ name: "x", run(ctx) {
  const t = ctx.transforms;
  a.fill(b(), b(), b() + 4); a.fill(a[3], a[0]); a.fill(c, -2, -1); let s = 0; for (const x of a) s = s * 1.5 + x; ctx.hud.score = s; if (c > 8) c = 0;
} }];
