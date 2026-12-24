// a[a[a[i++]]] and updates of an element used as an index
const a = new Uint8Array([3, 2, 1, 0]);
export const systems = [{ name: "x", run(ctx) {
const t = ctx.transforms;
let i = 0; ctx.hud.score = a[a[a[i++]]] * 100 + a[a[i++] = i] * 10 + a[a[i]--]; a[0] = 3; a[1] = 2; a[2] = 1; a[3] = 0;
} }];
