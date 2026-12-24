// compound assignments whose right side changes the target or the index
const a = new Float64Array(4); const o = { x: 1 };
let i = 0;
function bump() { a[0] = a[0] + 5; o.x += 7; i = (i + 1) % 4; return 2; }
export const systems = [{ name: "x", run(ctx) {
  const t = ctx.transforms;
  a[0] += bump(); o.x += bump(); a[i] += bump(); a[i++ & 3] -= bump(); a[bump() & 3] = bump() + i;
  ctx.hud.score = a[0] + a[1] * 10 + a[2] * 100 + a[3] * 1000 + o.x * 1e4 + i * 1e7;
} }];
