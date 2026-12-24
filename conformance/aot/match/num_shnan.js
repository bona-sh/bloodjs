// NaN and Infinity as shift counts
const a = new Float64Array(2);
export const systems = [{ name: "s", run(ctx) {
a[0] = 0 / 0; a[1] = -1 / 0; let s = 0; let x = -5 - ctx.tick;
for (let i = 0; i < 4; i++) s = s * 3 + (x << a[i]) + (x >> a[i]) + (x >>> a[i]) + (a[i] >>> 1) + (a[i] | x);
ctx.hud.score = s;
} }];
