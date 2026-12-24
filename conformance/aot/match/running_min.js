// running minimum that starts undefined
const a = new Float64Array([3, 1, 2]);
export const systems = [{ name: "x", run(ctx) {
 const T = ctx.transforms;
let m; for (let i = 0; i < 3; i++) if (m === undefined || a[i] < m) m = a[i]; ctx.hud.score = m; a[1] = 5; let mi; for (let i = 0; i < 3; i++) if (mi === undefined || a[i] < a[mi]) mi = i; T[0] = mi;
} }];
