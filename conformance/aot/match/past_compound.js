// compound assignment past the end of transforms
let n = 0; function k() { return n++; }
export const systems = [{ name: "x", run(ctx) {
  const t = ctx.transforms;
  t[k() * 12] += k(); t[n + 20] -= 3; t[(n += 5) % 60] *= 2; ctx.hud.score = n + (t[0] || 0);
} }];
