// comparison with undefined of a value that may also be NaN
function early() { return v === undefined ? 1 : v; } const r1 = early(); var v = 5; const r2 = early();
export const systems = [{ name: "s", run(ctx) {
v += 1; ctx.hud.score = r1 + r2 * 10 + v * 100;
} }];
