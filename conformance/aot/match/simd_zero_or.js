// entities: 16
// `a || b` where a is -0 and b is 0, which only the C compiler finds out
const N = 64, U = new Uint8Array(N), S = new Int32Array(N), R = new Float64Array(N), G = new Float64Array(N);
const X = new Float64Array(N), Y = new Float64Array(N);
export const systems = [{ name: 'or', run(ctx) {
  const t = ctx.transforms;
  for (let i = 0; i < N; i++) {
    U[i] = (i + ctx.tick) % 5; S[i] = (i * 3 + ctx.tick) % 5 - 2;
    X[i] = ((i * 3 + ctx.tick) % 5 - 2) * 0.5; Y[i] = ((i * 2 + ctx.tick) % 3 - 1) * 0.5;
  }
  for (let i = 0; i < N; i++) { const a = U[i] * -0.5; R[i] = a || Math.hypot(U[i] * 0, 0) * 0.5; }
  for (let i = 0; i < N; i++) t[i] = R[i] === 0 ? 1 / R[i] : R[i];
  for (let i = 0; i < N; i++) {
    const s = Math.abs(S[i] * 0.5);
    if (s > 0) { R[i] = 5; continue; }
    const a = U[i] * -0.5;
    R[i] = a || s;
  }
  for (let i = 0; i < N; i++) t[N + i] = R[i] === 0 ? 1 / R[i] : R[i];
  for (let i = 0; i < N; i++) {
    const x = X[i], y = Y[i], len = Math.sqrt(x * x + y * y), drag = U[i] * -0.5;
    R[i] = drag || 0;
    if (len > 0.6) G[i] = x * len + y * len + Math.sqrt(len + 1);
  }
  for (let i = 0; i < N; i++) t[2 * N + i] = R[i] === 0 ? 1 / R[i] : G[i];
} }];
