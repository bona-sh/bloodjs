// 16.16 fixed point: mul by splitting, div, sqrt, lerp
const FP = 16, ONE = 1 << FP;
const toFix = (x) => (x * ONE) | 0, toF = (x) => x / ONE;
function fmul(a, b) { const ah = a >> 16, al = a & 0xffff, bh = b >> 16, bl = b & 0xffff; return ((ah * bh) << 16) + ah * bl + al * bh + ((al * bl) >>> 16) | 0; }
function fdiv(a, b) { return (a / b * ONE) | 0; }
function isqrt(n) { let x = n, r = 0, bit = 1 << 30; while (bit > x) bit >>= 2; while (bit !== 0) { if (x >= r + bit) { x -= r + bit; r = (r >> 1) + bit; } else r >>= 1; bit >>= 2; } return r; }
let px = toFix(1.5), vx = toFix(-0.75), py = toFix(3), vy = 0;
const G = toFix(-9.81), DT = toFix(1 / 60);
export const systems = [{ name: "f", run(ctx) {
  let bounces = 0;
  for (let i = 0; i < 40; i++) {
    vy = vy + fmul(G, DT) | 0; px = px + fmul(vx, DT) | 0; py = py + fmul(vy, DT) | 0;
    if (py < 0) { py = -py; vy = -fmul(vy, toFix(0.8)); bounces++; }
    if (px < -ONE || px > 2 * ONE) vx = -vx;
  }
  ctx.transforms[0] = toF(px); ctx.transforms[1] = toF(py); ctx.transforms[2] = isqrt(fmul(px, px) + fmul(py, py)) / 256; ctx.transforms[3] = toF(fdiv(px, py));
  ctx.hud.score += bounces + (vy >>> 0) / 7;
} }];
