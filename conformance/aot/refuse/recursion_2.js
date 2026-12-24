// refused: recursion
const g = new Uint8Array(64); let n = 0;
function flood(x, y) { if (x < 0 || y < 0 || x > 7 || y > 7 || g[y * 8 + x]) return; g[y * 8 + x] = 1; n++; flood(x + 1, y); flood(x - 1, y); flood(x, y + 1); flood(x, y - 1); }
export const systems = [{ name: "x", run(ctx) { const t = ctx.transforms;
g.fill(0); flood(3, 3); ctx.hud.score = n;
} }];
