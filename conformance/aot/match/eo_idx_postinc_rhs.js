// a[i++] op= uses of i on both sides
const a = new Float64Array(8);
export const systems = [{ name: "x", run(ctx) {
const t = ctx.transforms;
let i = 1; a[i++] += i; a[i++] = i; a[i] = i = 5; a[--i] -= i++; ctx.hud.score = a[0] + a[1] * 3 + a[2] * 7 + a[3] * 11 + a[4] * 13 + a[5] * 17 + i * 1000;
} }];
