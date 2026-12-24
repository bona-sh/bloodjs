function walk(on) { let s = 0; if (on) for (let i = 0; i < Infinity; i++) s ^= i; return s; }
export const systems = [{ name: 's', run(ctx) { const unused = walk(ctx.tick === 3); ctx.hud.score = ctx.tick; } }];
