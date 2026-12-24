// fractional values used as indices after === with an integer
const a = new Int32Array(8).fill(3);
export const systems = [{ name: "s", run(ctx) {
let x = ctx.tick * 0.5; let i = ctx.tick & 3; let s = 0; if (x === i) { a[x] += 1; s = a[x]; } if (x == 1.5 || x == 2) s += a[x | 0]; if (Math.floor(x) === x) { s += a[x] * 10; } if (Number.isInteger(x)) s += a[x]; ctx.hud.score = s;
} }];
