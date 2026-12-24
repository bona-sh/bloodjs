// an integer hash whose products pass 2^53
function hash(x, y) { let h = x * 374761393 + y * 668265263; h = (h ^ (h >> 13)) * 1274126177; return ((h ^ (h >> 16)) >>> 0) / 4294967295; }
export const systems = [{ name: "s", run(ctx) {
let s = 0; for (let i = -3; i < 6; i++) s = s * 2 + hash(i, ctx.tick); ctx.hud.score = s;
} }];
