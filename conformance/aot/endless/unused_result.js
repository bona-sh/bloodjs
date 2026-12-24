// The call changes nothing and nobody uses its result, but it does not come back
function spin(x) { while (x === 3) {} return x; }
export const systems = [{ name: 's', run(ctx) { let unused = spin(ctx.tick); ctx.hud.score = ctx.tick; } }];
