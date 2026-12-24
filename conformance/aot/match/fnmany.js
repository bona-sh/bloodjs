// missing, undefined and extra arguments
function f(a, b, c) { return (a === undefined ? 1 : 2) * 100 + (b === undefined ? 1 : 2) * 10 + (c === undefined ? 1 : 2); }
let u;
export const systems = [{ name: "x", run(ctx) {
ctx.hud.score = f(); ctx.transforms[0] = f(undefined, 1); ctx.transforms[1] = f(u, 1, void 0); ctx.transforms[2] = f(1, 2, 3, 4); ctx.transforms[3] = f(1, u);
} }];
