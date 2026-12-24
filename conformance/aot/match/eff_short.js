// short circuits with side effects, constant conditions
let n = 0; function f(v) { n++; return v; }
export const systems = [{ name: "x", run(ctx) {
n = 0; f(0) && f(1); f(1) || f(0); f(1) ? f(2) : f(3); f(undefined) ?? f(2); n += 0; ctx.hud.score = n; true && f(1); false || f(1); false && f(1); ctx.transforms[0] = n;
} }];
