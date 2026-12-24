// entities: 1
const v = new Float32Array(100);
export const systems = [
  { name: 'a', run(ctx) { ctx.transforms[500] = 1; } },
  { name: 'b', run(ctx) {
    for (let i = 0; i < 100; i++) {
      v[i] += i * 0.5;
      if (v[i] > 3) ctx.transforms[i * 2 - i] = v[i] * 2;
    }
  } },
];
