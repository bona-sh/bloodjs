// Narrowing an integer with a bound between -1 and 0 leaves 0, not -0
export const systems = [{ name: "s", run(ctx) {
  let v = 3 - ctx.tick;
  if (v >= -0.5 && v <= 0) ctx.transforms[0] = 1 / v;
  if (!(v < -0.2) && v < 1) ctx.transforms[1] = 1 / v;
  let s = 0;
  for (let i = 0; i >= -0.5; i--) s += 1 / i;
  ctx.hud.score = s;
} }];
