// match-3 board: scan, drop, cascades
const W = 8, H = 8, g = new Uint8Array(W * H), mark = new Uint8Array(W * H); let sd = 4242, moves = 0, total = 0; const rnd = () => (sd = (sd ^ sd << 7) & 0xffff, sd ^= sd >> 9, sd = (sd ^ sd << 8) & 0xffff); for (let i = 0; i < 64; i++) g[i] = 1 + rnd() % 5;
function scan() { mark.fill(0); let n = 0; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const c = g[y * W + x]; if (!c) continue; if (x < W - 2 && c === g[y * W + x + 1] && c === g[y * W + x + 2]) mark[y * W + x] = mark[y * W + x + 1] = mark[y * W + x + 2] = 1; if (y < H - 2 && c === g[(y + 1) * W + x] && c === g[(y + 2) * W + x]) { mark[y * W + x] = 1; mark[(y + 1) * W + x] = 1; mark[(y + 2) * W + x] = 1; } } for (const m of mark) n += m; return n; }
function drop() { for (let x = 0; x < W; x++) { let w = H - 1; for (let y = H - 1; y >= 0; y--) if (!mark[y * W + x]) { g[w * W + x] = g[y * W + x]; w--; } while (w >= 0) g[w-- * W + x] = 1 + rnd() % 5; } }
export const systems = [{ name: "x", run(ctx) { const t = ctx.transforms;
let chain = 0, n; while ((n = scan()) > 0 && chain < 50) { chain++; total += n * chain * 10; drop(); } const a = rnd() % 56, tmp = g[a]; g[a] = g[a + 8]; g[a + 8] = tmp; if (scan() === 0) { g[a + 8] = g[a]; g[a] = tmp; } else moves++; ctx.hud.score = total + moves * 1e6; for (let i = 0; i < 64; i++) t[i] = g[i];
} }];
