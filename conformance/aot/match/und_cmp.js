// == and === of a maybe undefined integer with undefined, null, false and 0
const a = new Int32Array([0, 5]);
export const systems = [{ name: "x", run(ctx) {
 const T = ctx.transforms;
const x = a[ctx.tick - 1]; T[0] = x == undefined; T[1] = x === undefined; T[2] = x == null; T[3] = x === null; T[4] = x != undefined; T[5] = x !== undefined; T[6] = x != null; T[7] = x !== null; T[8] = undefined == x; T[9] = null == x; T[10] = x == false; T[11] = x == 0; ctx.hud.score = x === 5 ? 1 : 2;
} }];
