// A search that runs the wrong way: k-- instead of k++
const threat = new Int32Array(10);
function pick(u) { let best = u; for (let k = 0; k < 10; k--) if (threat[k] > 3) best = k; return best; }
export const systems = [{ name: 's', run(ctx) { ctx.hud.score = ctx.tick === 3 ? pick(ctx.tick) : ctx.tick; } }];
