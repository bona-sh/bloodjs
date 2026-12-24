// sign, abs, fround, negation and sqrt of -0, denormals and undefined
const e = [0, -0, 5, -5, 0.5, -1e-320, 1e308];
export const systems = [{ name: "s", run(ctx) {
let k = 0;
for (let i = 0; i < 8; i++) { const v = e[i]; ctx.transforms[k++] = Math.sign(v); ctx.transforms[k++] = Math.abs(v); ctx.transforms[k++] = Math.fround(v); ctx.transforms[k++] = -v; ctx.transforms[k++] = Math.max(v, -0); ctx.transforms[k++] = Math.min(v, 0); ctx.transforms[k++] = Math.sqrt(v);}
} }];
