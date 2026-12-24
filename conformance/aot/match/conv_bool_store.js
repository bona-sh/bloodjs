// booleans stored in every typed array kind
const a = new Uint8Array(4), f = new Float32Array(4), g = new Float64Array(4), i = new Int32Array(4), u = new Uint32Array(4), w = new Uint16Array(4);
export const systems = [{ name: "x", run(ctx) {
 const T = ctx.transforms;
const b = ctx.tick > 3; a[0] = b; f[0] = b; g[0] = !b; i[0] = b; u[0] = !b; w[0] = b; T[0] = a[0]; T[1] = f[0]; T[2] = g[0]; T[3] = i[0]; T[4] = u[0]; T[5] = w[0]; T[6] = b; ctx.hud.score = b + b - !b * 2;
} }];
