// a value that is a boolean or a number
let b = true;
export const systems = [{ name: "x", run(ctx) {
const t = ctx.tick; ctx.hud.score = (b == 1 ? 1 : 0) + (b === 1 ? 10 : 0) + (b === true ? 100 : 0) + ((t > 1) === b ? 1000 : 0) + ((t > 1) == 0 ? 1e4 : 0); let m = t & 1 ? b : 1; ctx.transforms[0] = m === 1 ? 1 : 2; ctx.transforms[1] = m == true ? 1 : 2;
} }];
