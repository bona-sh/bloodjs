// The call is only possible while ranges are still being widened; the other branch contradicts itself
function f(k) { const q = k - 1; return q * q; }
export const systems = [{ name: "x", run(ctx) {
  let n = 0;
  for (let i = 0; i < 9; i++) if (n < 5) n++;
  if (n > 100) ctx.hud.score = f(n);
  const m = ctx.tick & 1;
  if (m < m) { const d = m * 2; ctx.hud.score = d + 1; }
  ctx.transforms[0] = n;
} }];
