// quotients used as indices
const a = new Int32Array([1,2,3,4,5,6,7,8]);
export const systems = [{ name: "s", run(ctx) {
let n = 8; let s = 0; let m = n / 2; s += a[m]; m = 7 / 2; s += a[m] === undefined ? 50 : 1; m = ctx.tick * 8 / 4; s += a[m] === undefined ? 100 : a[m]; let mid = (ctx.tick + 6) / 2; s += a[mid] === undefined ? 1000 : a[mid]; mid = (ctx.tick + 6) / 2 | 0; s += a[mid]; ctx.hud.score = s;
} }];
