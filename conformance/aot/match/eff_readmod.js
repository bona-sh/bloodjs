// a module variable read before a call that writes it
let g = 1; function f() { g = 10; return 1; }
export const systems = [{ name: "x", run(ctx) {
g = 1; ctx.hud.score = g + f(); g = 1; ctx.transforms[0] = f() + g; g = 1; g += f(); ctx.transforms[1] = g; g = 1; ctx.transforms[2] = g * (g = 5) + g; g = 1; ctx.transforms[3] = (g < f()) ? 1 : 2; g = 1; ctx.transforms[4] = Math.max(g, f(), g);
} }];
