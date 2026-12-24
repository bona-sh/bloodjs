// a module variable narrowed by a condition and then changed by a call
let g = 0;
const a = new Int32Array(8);
function bump() { g += 5; return 1; }
export const systems = [{ name: "s", run(ctx) {
g = ctx.tick & 7; let s = 0;
if (g < 8 && bump() && g < 100) { const v = a[g]; s += v === undefined ? 100 : 1; }
g = 2;
if (g >= 0 && g < 4) { bump(); s += a[g] === undefined ? 1000 : 1; bump(); s += a[g] === undefined ? 1000 : 1; }
ctx.hud.score = s + g;
} }];
