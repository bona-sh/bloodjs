// the property is assigned elsewhere, so it is not a constant
const CFG = { max: 16 };
CFG.max = 8;
const a = new Float32Array(CFG.max);
export const systems = [{ name: "x", run(ctx) { a[9] = 1; ctx.hud.score = a.length; } }];
