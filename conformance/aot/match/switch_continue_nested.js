// continue through two nested switches in a do-while whose condition has an effect
export const systems = [{ name: "x", run(ctx) {
const t = ctx.transforms;
let s = 0; let i = 0;
do { switch (i % 3) { case 0: switch (i % 2) { case 0: if (i > 3) continue; s += 1; break; default: s += 10; } s += 100; break; case 1: continue; } s += 1000; } while (++i < 12);
ctx.hud.score = s;
} }];
