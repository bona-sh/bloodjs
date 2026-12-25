const f = (a, b = a + 1) => a * b;
let kept, n = 0, m = 3;
export const systems = [{ name: "t", run(ctx) {
  const [, b, c = 7, d = 5] = [1, 2, 3], [] = [9];
  let x = b, y = ctx.tick;
  [x, y] = [y, x];
  [y, , x = 4] = [x + 1, 8, undefined];
  kept ??= ctx.tick; n ||= 2; m &&= m + 1;
  let p = 1.5; p **= 2;
  const t = ctx.transforms;
  t[0] = b; t[1] = c; t[2] = d; t[3] = x; t[4] = y; t[5] = kept; t[6] = n; t[7] = m; t[8] = p; t[9] = f(ctx.tick);
  ctx.hud.score = 1_000 + (x, y);
} }];
