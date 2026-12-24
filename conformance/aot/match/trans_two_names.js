// transforms passed under two names, read and written past the end
function h(a, b, i) { a[i] = b[i + 1] + 1; b[i + 1] = a[i] * 0.5; return a[i] - b[i]; }
export const systems = [{ name: "x", run(ctx) {
  const t = ctx.transforms;
  let s = 0; for (let i = 0; i < 100; i++) s += h(t, ctx.transforms, i) || 0; ctx.hud.score = s;
} }];
