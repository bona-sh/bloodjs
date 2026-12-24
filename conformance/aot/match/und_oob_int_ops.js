// every operator on an integer element that may be undefined
const a = new Uint32Array([1,4294967295,3]);
export const systems = [{ name: "x", run(ctx) {
 const T = ctx.transforms;
let i = ctx.tick - 3; ctx.hud.score = a[i] | 0; T[0] = a[i] >>> 0; T[1] = a[i] >>> 1; T[2] = a[i] << 1; T[3] = ~a[i]; T[4] = a[i] & 7; T[5] = -a[i]; T[6] = !a[i]; T[7] = a[i] == a[i+1]; T[8] = a[i] === a[-1]; T[9] = a[i] < 5; T[10] = a[i] >= 0; T[11] = a[i] !== a[i];
} }];
