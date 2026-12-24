// the value of a loop counter after the loop
export const systems = [{ name: "s", run(ctx) {
let i; for (i = 0; i < 10; i += 3) { } let j = 10; for (; j > 0; j -= 3) { if (j === 4) continue; } let k = 0; while (k < 9.5) k += 2; let m = 0; for (; m !== 6; m++) { if (m === ctx.tick) break; } let n = 0; for (; n <= 4.9; n++); ctx.hud.score = i + j * 100 + k * 1e4 + m * 1e6 + n * 1e8;
} }];
