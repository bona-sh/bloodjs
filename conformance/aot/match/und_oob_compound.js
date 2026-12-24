// +=, ||=, &&=, ??= on elements that may be out of range
const a = new Int32Array(3);
export const systems = [{ name: "x", run(ctx) {
 const T = ctx.transforms;
a[ctx.tick] += 5; a[ctx.tick - 1] ||= 7; a[ctx.tick - 2] &&= 9; ctx.hud.score = (a[ctx.tick - 1] ??= 11) + a[0] * 10 + a[1] * 100 + a[2] * 1000; T[0] = (a[ctx.tick] ??= 5); T[1] = (a[ctx.tick] ||= 6);  T[2] = (a[ctx.tick] &&= 8);
} }];
