// one function called with every pairing of two arrays
const a = new Float32Array(4), b = new Float32Array(4);
function cp(d, s) { const tmp = new Float32Array(2); tmp[0] = s[0] + 1; d[1] = tmp[0]; if (d[1] < 5) d[0] += d[1]; return tmp[1] + d[0]; }
export const systems = [{ name: "x", run(ctx) {
  const t = ctx.transforms;
  ctx.hud.score = cp(a, b) + cp(b, a) + cp(a, a) + cp(b, b);
} }];
