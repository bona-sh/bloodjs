// entities: 6
const a = new Float64Array(10); for (let q = 0; q < 10; q++) a[q] = q * 1.5;
function get(i) { let j = 0; do { if (i >= 10) return 0; j++; } while (j < 3); return a[i]; }
export const systems = [{ name: 'x', run(ctx) {
  const i = (ctx.tick * 1234567890) & 0x7fffffff;
  let s = 0;
  for (let k = 0; k < 5; k++) s += get(i) + k;
  ctx.hud.score = s;
} }];
