// It steps over the end
function walk(n) { let s = 0; for (let i = 0; i !== n; i = (i + 2) % 100) s += i; return s & 1; }
export const systems = [{ name: 's', run(ctx) { const unused = walk(ctx.tick === 3 ? 3 : 4); ctx.hud.score = ctx.tick; } }];
