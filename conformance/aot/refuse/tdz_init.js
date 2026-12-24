// refused: a function called at start-up before the constant it reads is initialised
const v = get(); const Q = 3; function get() { return Q; }
export const systems = [{ name: "x", run(ctx) { const t = ctx.transforms;
ctx.hud.score = v;
} }];
