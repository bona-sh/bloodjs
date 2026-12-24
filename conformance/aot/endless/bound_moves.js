// The end is always one step ahead
function chase(n) { let steps = 0; for (let i = 0; i < n; i++) { if (n > 2 && n < 1000) n++; if (n >= 1000) { i = 0; n = 5; } steps = i; } return steps; }
export const systems = [{ name: 's', run(ctx) { const unused = chase(ctx.tick); ctx.hud.score = ctx.tick; } }];
