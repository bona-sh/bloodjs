// entities: 16
// LLVM made a maximum of this clamp, which gives 0 for -0
const Q = new Float32Array(20), Y = new Float64Array(20);
let gz = -0;
export const systems = [{ name: 'x', run(ctx) { const t = ctx.transforms;
  for (let i = 0; i < 20; i++) Q[i] = i % 3 === 0 ? -0 : i - 7;
  for (let i = 0; i < 20; i++) Y[i] = (Q[i] < 0 ? 0 : Q[i]);
  for (let i = 0; i < 20; i++) t[i] = 1 / Y[i];
} }];
