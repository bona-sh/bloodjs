// assignment to a const
const K = 3;
export const systems = [{ name: "x", run(ctx) {
if (ctx.tick > 100) K = 4; ctx.hud.score = K;
} }];
