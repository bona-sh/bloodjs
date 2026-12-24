// typed array writes at invalid indices are ignored; the assignment still has the value stored
const a = new Uint8Array(4), f = new Float64Array(3);
export const systems = [{ name: "x", run(ctx) {
 const T = ctx.transforms;
for (let i = -3; i < 8; i++) { a[i] = i * 7; f[i * 0.5] = i; } a[NaN] = 5; a[-0] = 9 + ctx.tick; a[0.1 * ctx.tick] = 3; a[1e10] = 5; for (let i = 0; i < 4; i++) T[i] = a[i]; T[4] = f[0]; T[5] = f[1]; T[6] = f[2]; ctx.hud.score = (a[7] = 300);
} }];
