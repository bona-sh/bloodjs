// array destructuring evaluates the elements in order
export const systems = [{ name: "x", run(ctx) {
  const t = ctx.transforms;
  let i = ctx.tick; const [a, b = 5, c] = [i, i += 2, i * 10]; i = 0; ctx.hud.score = a + b * 10 + c * 100 + i;
} }];
