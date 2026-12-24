// case expressions that change the discriminant variable: it was read once
export const systems = [{ name: "x", run(ctx) {
const t = ctx.transforms;
let k = 1, s = 0; switch (k) { case k++: s += 1; case k++: s += 10; break; default: s = 7; } ctx.hud.score = s * 10 + k;
} }];
