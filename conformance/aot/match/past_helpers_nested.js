// nested helpers read past the end of two arrays
function g(a, i) { return i < a.length ? a[i] : -1; } function h(a, b, i) { return g(a, i) + g(b, i + 6); }
const loc = new Float32Array([1, 2, 3]);
export const systems = [{ name: "x", run(ctx) {
  const t = ctx.transforms;
  let s = 0; for (let i = 0; i < 40; i += 5) s = s * 0.5 + h(t, loc, i) + h(loc, t, i); ctx.hud.score = s;
} }];
