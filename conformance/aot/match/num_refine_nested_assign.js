// conditions that assign the variable they compare
const a = new Int32Array(8);
export const systems = [{ name: "s", run(ctx) {
let x = ctx.tick; let s = 0;
if (x < 8 && (x = x + 5) > 0) { const v = a[x]; s += v === undefined ? 10 : 1; }
let y = ctx.tick;
if (!(y >= 8 || (y += 4) < 0)) { const v = a[y]; s += v === undefined ? 100 : 1; }
let z = ctx.tick;
const t = z < 8 ? (z = z + 6, a[z]) : 0; s += t === undefined ? 1000 : t;
ctx.hud.score = s;
} }];
