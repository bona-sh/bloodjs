// destructuring swaps of elements with index effects
const a = new Float32Array([1, 2, 3, 4]);
export const systems = [{ name: "x", run(ctx) {
const t = ctx.transforms;
let i = 0; [a[i], a[i + 1]] = [a[i + 1], a[i]]; [a[i++], a[i++]] = [a[i], a[i + 1]]; ctx.hud.score = a[0] * 1000 + a[1] * 100 + a[2] * 10 + a[3] + i * 10000;
} }];
