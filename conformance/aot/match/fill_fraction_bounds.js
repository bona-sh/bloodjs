// Bounds of fill are truncated before their sign is looked at
const a = new Float32Array(8);
export const systems = [{ name: "s", run(ctx) {
  a.fill(ctx.tick, -0.5);
  a.fill(9, 2.7, 4.9);
  a.fill(7, 0, -0.25);
  a.fill(5, -2.5, -0.5 - ctx.tick % 2);
  for (let i = 0; i < 8; i++) ctx.transforms[i] = a[i];
} }];
