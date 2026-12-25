// The called function writes the array whose elements the caller has just loaded or stored as a vector
const N = 64, X = new Float64Array(N), Y = new Float64Array(N), C = new Float64Array(4);
function count(x) {
  let n = 0;
  for (let k = 0; k < 4; k++) { if (C[k] < x) n++; C[k] = C[k] * 0.5 + x; }
  return n;
}
function find(x) {
  for (let k = 0; k < 8; k++) if (k * k >= x) return k;
  return -1;
}
export const systems = [{ run(ctx) {
  const t = ctx.transforms;
  for (let i = 0; i < N; i++) { X[i] = Math.sqrt(i + ctx.tick) * 3 - 9; Y[i] = count(X[i]) + X[i]; }
  for (let i = 0; i < 24; i++) { t[i] = i * 3; t[i] = find(t[i]) + t[i]; }
  let sum = 0;
  for (let i = 0; i < N; i++) sum += Y[i] * (i + 1);
  ctx.hud.score = sum + C[3] + t[5];
} }];
