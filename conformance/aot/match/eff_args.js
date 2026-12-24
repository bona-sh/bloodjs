// argument evaluation order with x++ and assignments
let g = 1; function f() { g++; return g; } function h(a, b, c) { return a * 100 + b * 10 + c; }
export const systems = [{ name: "x", run(ctx) {
g = 1; ctx.hud.score = h(g, f(), g); let l = 1; ctx.transforms[0] = h(l, l++, l); ctx.transforms[1] = h(l, l = 7, l); ctx.transforms[2] = h(f(), f(), f());
} }];
