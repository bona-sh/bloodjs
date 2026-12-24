// an integer variable narrowed by === to a fractional range
export const systems = [{ name: "s", run(ctx) {
let x = ctx.tick & 7; let y = 0.2 + (ctx.tick & 1) * 0.6; let s = 0;
if (x === y) { s = x * 2 + (x | 0) + (x % 3) + (x << 2); if (x > 0.3) { s += x; } ctx.transforms[x] = x; }
ctx.hud.score = s + x;
} }];
