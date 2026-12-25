// entities: 16
// `x + 0` and `0 - x` turn -0 into 0, and Math.min has to see that 0
const N = 32, U = new Uint8Array(N), S = new Int32Array(N), R = new Float64Array(N);
export const systems = [{ name: 'plus', run(ctx) {
  const t = ctx.transforms;
  for (let i = 0; i < N; i++) { U[i] = (i + ctx.tick) % 5; S[i] = (i + ctx.tick) % 5 - 2; }
  for (let i = 0; i < N; i++) R[i] = Math.min(U[i] * -0.5 + 0, 0);
  for (let i = 0; i < N; i++) t[i] = R[i] === 0 ? 1 / R[i] : R[i];
  for (let i = 0; i < N; i++) R[i] = Math.min(0, U[i] * -0.5 + 0);
  for (let i = 0; i < N; i++) t[N + i] = R[i] === 0 ? 1 / R[i] : R[i];
  for (let i = 0; i < N; i++) { const a = 0 - Math.abs(S[i] * 0.5); R[i] = Math.min(a, 0); }
  for (let i = 0; i < N; i++) t[2 * N + i] = R[i] === 0 ? 1 / R[i] : R[i];
  for (let i = 0; i < N; i++) { const a = 0 - U[i] * 0.5; R[i] = a < 0 ? a : 0; }
  for (let i = 0; i < N; i++) t[3 * N + i] = R[i] === 0 ? 1 / R[i] : R[i];
} }];
