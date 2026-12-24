// index and value evaluation order with side effects
const A = [1, 2, 3, 4]; let i = 0;
export const systems = [{ name: "x", run(ctx) {
i = 0; A[i++] += A[i++]; A[i] = A[i] + (i = 1); ctx.hud.score = A[0] % 100 + A[1] * 100 + (A[2] % 50) * 1e4; i = 0; const v = A[i] + (i = 2) + A[i]; ctx.transforms[0] = v % 97; A[0] = 1; A[2] = 3;
} }];
