// x + (x = 2) * x and updates of x in one expression
export const systems = [{ name: "x", run(ctx) {
const t = ctx.transforms;
let x = 1; let y = x + (x = 2) * x + (x *= 3) - x++ - --x; ctx.hud.score = y * 100 + x;
} }];
