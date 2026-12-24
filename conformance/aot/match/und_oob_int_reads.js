// reads out of range, at fractional, negative, NaN and infinite indices
const a = new Uint32Array([1,4294967295,3]), f = new Float64Array([1.5, 2.5]);
export const systems = [{ name: "x", run(ctx) {
 const T = ctx.transforms;
T[0] = a[-1]; T[1] = a[3]; T[2] = a[1.5]; T[3] = a[ctx.tick - 2]; T[4] = f[ctx.tick]; T[5] = f[-0] ; T[6] = a[-0]; T[7] = f[Infinity]; T[8] = f[-Infinity]; T[9] = f[1e20]; T[10] = f[ctx.tick / 2]; ctx.hud.score = a[ctx.tick - 1] + 1;
} }];
