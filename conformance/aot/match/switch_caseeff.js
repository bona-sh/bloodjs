// case expressions with side effects run in order
let n = 0; function f(x) { n++; return x; }
export const systems = [{ name: "x", run(ctx) {
n = 0; switch (f(2)) { case f(1): n += 100; case f(2): n += 1000; case f(3): n += 1e4; break; default: n += 1e5; case f(4): n += 1e6; } ctx.hud.score = n;
} }];
