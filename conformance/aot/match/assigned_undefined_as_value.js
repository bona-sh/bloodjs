// The value of an assignment is undefined even when the variable is never read while it holds it
const a = new Int32Array([5, 6, 7, 8]);
const d = new Float64Array([1.5, 2, 3]);
export const systems = [{ name: "s", run(ctx) {
  let y = ctx.tick | 0;
  let s = y * 2;
  let r = 0;
  const far = ctx.tick + 2;
  if ((y = a[far]) === undefined) r += 1;
  r += (y = a[far]) || 100;
  r += (y = a[far]) ?? 1000;
  if ((y = a[far]) < 9) r += 10000;
  let best = 0, cand = 0;
  best = cand = d[ctx.tick - 1];
  ctx.transforms[0] = (y = a[far]) + 1;
  ctx.transforms[1] = Math.max((y = a[far]), 2);
  ctx.transforms[2] = -(y = a[far]);
  ctx.transforms[3] = (y = a[far]) | 0;
  let b = ctx.tick > 1;
  if (b) r += 0.5;
  ctx.transforms[4] = (b = undefined) + 1;
  s += r;
  ctx.hud.score = s;
} }];
