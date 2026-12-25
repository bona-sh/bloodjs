// dt: 0
// In a paused game dt and time are 0, and the smaller of -0 and 0 depends on which one the comparison picks
const N = 32, U = new Uint8Array(N), R = new Float64Array(N);
export const systems = [{ name: 'paused', run(ctx) {
  const t = ctx.transforms;
  for (let i = 0; i < N; i++) U[i] = (i + ctx.tick) % 5;
  for (let i = 0; i < N; i++) { const a = U[i] * -0.5, b = ctx.dt * 60; R[i] = a < b ? a : b; }
  for (let i = 0; i < N; i++) t[i] = R[i] === 0 ? 1 / R[i] : R[i];
  for (let i = 0; i < N; i++) { const a = U[i] * -0.5, b = ctx.time; R[i] = a < b ? a : b; }
  for (let i = 0; i < N; i++) t[N + i] = R[i] === 0 ? 1 / R[i] : R[i];
} }];
