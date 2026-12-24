function inner(x) { while (x === 3) {} return 1; }
function outer(x) { return inner(x) + 1; }
export const systems = [{ name: 's', run(ctx) { outer(ctx.tick); ctx.hud.score = ctx.tick; } }];
