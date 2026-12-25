// entities: 6
// After the `do ... while` the analysis knows that i < 10, so a[i] needs no check. The JIT once placed that load
// in front of the loop over k, where nothing has tested i yet.
const a = new Float64Array(10); for (let q = 0; q < 10; q++) a[q] = q * 1.5;
export const systems = [{ name: 'x', run(ctx) {
  const i = (ctx.tick * 1234567890) & 0x7fffffff;
  let s = 0, n = 0;
  for (let k = 0; k < 5; k++) {
    let j = 0;
    do { if (i >= 10) return; j++; } while (j < 3);
    s += a[i] + k;
  }
  ctx.hud.score = s;
} }];
