// division that looks like a regular expression
const xs = [8, 4];
export const systems = [{ name: "x", run(ctx) {
let a = 8, g = 2, i = 3; ctx.hud.score = xs[0] /a/ g; ctx.transforms[0] = i++ /a/ g; ctx.transforms[1] = i /a/g;
} }];
