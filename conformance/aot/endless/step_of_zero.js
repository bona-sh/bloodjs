function walk(step) { let n = 0; for (let i = 0; i < 9; i += step) n++; return n; }
export const systems = [{ name: 's', run(ctx) { const unused = walk(3 - ctx.tick); ctx.hud.score = ctx.tick; } }];
