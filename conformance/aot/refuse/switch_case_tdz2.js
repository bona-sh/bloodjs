// case jumps over the let it assigns: ReferenceError in JS
export const systems = [{ name: "x", run(ctx) {
const t = ctx.transforms;
switch (ctx.tick) { case 1: let y = 1; case 2: y = 2; ctx.hud.score = y; }
} }];
