// three systems share state, one function used twice
let m = 0; const a = new Float32Array(2);
function s1(ctx) { m += 1; a[0] += m; } function s2(ctx) { a[1] = a[0] * 2; ctx.hud.score = a[1] + m; m = -m; }
export const systems = [{ name: "a", run: s1 }, { name: "b", run: s2 }, { name: "c", run: s1 }];
