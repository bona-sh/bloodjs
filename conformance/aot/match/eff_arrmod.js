// an element read before a call that writes the array
const A = [1, 2]; function f() { A[0] = 50; return 1; }
export const systems = [{ name: "x", run(ctx) {
A[0] = 1; ctx.hud.score = A[0] + f(); A[0] = 1; A[0] += f(); ctx.transforms[0] = A[0]; A[0] = 1; const x = A[0], y = f(); ctx.transforms[1] = x + y; A[0] = 1; ctx.transforms[2] = A[0] * 2 + f() * A[0];
} }];
