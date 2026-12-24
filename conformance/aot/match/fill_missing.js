// fill() and fill(undefined) store NaN or 0
const a = new Float64Array(4); const b = new Uint8Array(4);
export const systems = [{ name: "x", run(ctx) {
 const T = ctx.transforms;
a.fill(1); a.fill(); b.fill(7); b.fill(undefined, 1); T[0] = a[0]; T[1] = b[0]; T[2] = b[1]; ctx.hud.score = a[3];
} }];
