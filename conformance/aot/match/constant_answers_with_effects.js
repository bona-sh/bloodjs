// The answer is known when compiling, but the argument still has to run
const a = new Int32Array(4);
export const systems = [{ name: "s", run(ctx) {
  let q = 0, b = false, y = 0;
  let r = 0;
  const k = ctx.tick > 2;
  if (Number.isInteger((q++, k))) r += 1;
  if (Number.isSafeInteger((q++, k))) r += 2;
  if (Number.isFinite((b = k))) r += 4;
  if (Number.isNaN((q++, undefined))) r += 8;
  if (Number.isNaN((y = a[ctx.tick + 9]))) r += 16;
  if (b) r += 32;
  ctx.hud.score = r * 100 + q;
} }];
