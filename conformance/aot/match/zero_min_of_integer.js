// entities: 16
// The product of an integer is never NaN, so LLVM made a minimum of the choice, which gives -0 for 0
const A = new Int32Array(24), R = new Float64Array(24);
export const systems = [{ name: 'x', run(ctx) { const t = ctx.transforms;
  for (let i = 0; i < 24; i++) A[i] = i % 5 - 2;
  for (let i = 0; i < 24; i++) { const a = -A[i] * 0.5; R[i] = a < 0 ? a : 0; }
  for (let i = 0; i < 24; i++) t[i] = 1 / R[i];
} }];
