// fill with NaN and undefined as start and end
const a = new Float32Array(4);
export const systems = [{ name: "x", run(ctx) {
 const T = ctx.transforms;
a.fill(0); a.fill(1, NaN, 2); a.fill(2, 1, undefined); a.fill(3, true, 2); a.fill(4, 2, NaN); ctx.hud.score = a[0]*1000 + a[1]*100 + a[2]*10 + a[3];
} }];
