// refused: null as a value
let target = null; const hp = new Int32Array(4).fill(5);
export const systems = [{ name: "x", run(ctx) { const t = ctx.transforms;
if (target === null) { for (let i = 0; i < 4; i++) if (hp[i] > 0) { target = i; break; } } if (target !== null) { hp[target]--; if (hp[target] <= 0) target = null; } ctx.hud.score = hp[0] + hp[1];
} }];
