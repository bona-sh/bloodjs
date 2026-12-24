// ++ and -- on Uint8Array elements, wrapping and out of range
const a = new Uint8Array([254, 1, 2]);
export const systems = [{ name: "x", run(ctx) {
 const T = ctx.transforms;
const o = a[0]++; T[0] = o; T[1] = a[0]; T[2] = ++a[0]; T[3] = a[0]; T[4] = a[ctx.tick]++; T[5] = --a[ctx.tick]; T[6] = a[5]++; ctx.hud.score = a[1] + a[2] * 1000;
} }];
