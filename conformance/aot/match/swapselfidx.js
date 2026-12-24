// evaluation order of destructuring assignment to elements
const A = [1, 2, 3, 4];
export const systems = [{ name: "x", run(ctx) {
let i = 0; [A[i++], A[i++]] = [A[i + 2], A[i + 3]]; ctx.hud.score = A[0] * 1000 + A[1] * 100 + A[2] * 10 + A[3] + i * 1e4;
} }];
