// % with a divisor that may be zero or negative
export const systems = [{ name: "s", run(ctx) {
let s = 0; for (let d = -3; d <= 3; d++) { const r = 7 % d; s = s * 2 + (r === r ? r : 100); const q = ctx.tick % d; s += q === q ? q : 50; if (d !== 0) s += 9 % d; if (d > 0) s += (ctx.tick * 5) % d; if (d) s += 11 % d; }
ctx.hud.score = s;
} }];
