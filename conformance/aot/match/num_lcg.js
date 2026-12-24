// a linear congruential generator that relies on f64 rounding
let seed = 12345;
function rnd() { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; }
export const systems = [{ name: "s", run(ctx) {
let s = 0; for (let i = 0; i < 20; i++) s += rnd(); ctx.hud.score = s;
} }];
