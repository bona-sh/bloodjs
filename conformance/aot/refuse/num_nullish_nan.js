// ?? on an element that may be NaN or undefined
const a = new Float32Array([0, 1]);
export const systems = [{ name: "s", run(ctx) {
a[0] /= 0; ctx.hud.score = a[ctx.tick] ?? 7;
} }];
