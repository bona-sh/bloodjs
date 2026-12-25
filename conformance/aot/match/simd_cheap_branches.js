// assignments in a branch that only some lanes take: computed for all and dropped, or not even computed
// entities: 6
const c = new Int32Array(20), a = new Float64Array(20), o = new Float64Array(20), p = new Float64Array(20);
export const systems = [{ name: 's', run(ctx) {
  const t = ctx.transforms;
  for (let i = 0; i < 20; i++) { a[i] = (i * 7 + ctx.tick) % 11 - 5; c[i] = i * 3 - 20; }
  const q = c[ctx.tick * 5];
  // integer arithmetic on undefined, in the lanes and in all of them
  for (let i = 0; i < 20; i++) { const u = c[i * 2]; let x = 0.5; if (u !== undefined) { x = -u; } if (a[i] > 0) o[i] = x + a[i]; }
  for (let i = 0; i < 20; i++) { const u = c[i + 3]; let x = 0.5; if (u > -100) x = Math.abs(u) * 0.5; else x = 7; if (a[i] < 3) o[i] += x * 0.5; }
  for (let i = 0; i < 20; i++) { let x = a[i]; if (q !== undefined) { const y = q * 3 - 1; x = y * 0.5 + x; } if (a[i] < 3) o[i] += x * 0.25; }
  for (let i = 0; i < 20; i++) { let x = a[i]; if (a[i] > 0 && q > -100) { x = q * 3 - 1; } if (a[i] < 4) o[i] -= x * 0.25; }
  // reads past the end of the transforms and of an array
  for (let i = 0; i < 20; i++) { let x = 1; if (i < 6) { x = t[i * 12] * 2; } if (a[i] < 3) p[i] = x + a[i]; }
  for (let i = 0; i < 20; i++) { let x = 1; if (i < 9) { const j = i * 2; x = a[j] + 0.5; } if (a[i] < 3) p[i] += x; }
  // branches in branches, booleans, and both sides
  for (let i = 0; i < 20; i++) {
    let x = a[i] * 1.5, hit = false;
    if (x > 2) { x = 2; hit = true; } else { x = x + 0.25; if (x < -3) { x = -3; hit = a[i] < -4; } }
    if (hit) p[i] = p[i] * 0.5 + x; else o[i] += x;
  }
  for (let i = 0; i < 20; i++) { t[i] = o[i]; t[i + 36] = p[i]; }
  ctx.hud.score = o[3] + p[19];
} }];
