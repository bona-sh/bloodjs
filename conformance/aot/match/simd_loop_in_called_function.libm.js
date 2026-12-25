const N = 64, X = new Float64Array(N), Y = new Float64Array(N);
function level(x) {
  for (let k = 0; k < 8; k++) if (k * k >= x) return k;
  return 8;
}
export const systems = [{ run(ctx) {
  for (let i = 0; i < N; i++) {
    X[i] = Math.sin(ctx.time + i) * 3 + Math.cos(i * 0.5);
    Y[i] = level(X[i]);
  }
  let sum = 0;
  for (let i = 0; i < N; i++) sum += Y[i] * (i + 1);
  ctx.hud.score = sum + X[5];
} }];
