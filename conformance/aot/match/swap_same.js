// [a, a] = [..]: the last target wins, all values are read first
export const systems = [{ name: "x", run(ctx) {
const t = ctx.transforms;
let a = 1; [a, a] = [a + 1, a + 5]; ctx.hud.score = a;
} }];
