// A switch whose cases all return, and a flag that is set before do-while tests it
const a = [0, 0, 0];
function p(k) { switch (k) { case 0: return 2; case 5: case 1: return 1; default: return 0; } }
function on(k) { switch (k) { case 2: return true; default: return false; } }
export const systems = [{ name: "x", run(ctx) {
  a[p(ctx.tick)] += 1;
  let n = 0, more;
  do { n += ctx.tick; more = n < 17; } while (more);
  let skip;
  let i = 0;
  do { i++; skip = i % 2 === 0; if (skip) continue; n += i; } while (i < 6);
  ctx.hud.score = a[0] * 1e4 + a[1] * 1e3 + a[2] * 100 + n + (on(ctx.tick) ? 0.5 : 0);
} }];
