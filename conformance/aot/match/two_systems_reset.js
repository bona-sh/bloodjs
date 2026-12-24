// a system resets a shared variable to undefined
let last, streak = 0;
function reset() { last = undefined; }
export const systems = [{ name: "a", run(ctx) { if (last === undefined) streak = 0; last = ctx.tick; } }, { name: "b", run: (ctx) => { if (last === 3) reset(); ctx.hud.score = streak++ * 10 + (last ?? 7); } }];
