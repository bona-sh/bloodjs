// a compiler that ignored the label would leave only the inner loop
export const systems = [{ name: "x", run(ctx) {
  const t = ctx.transforms;
  outer: for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 3; j++) { if (j === 1) break outer; t[0] += 1; }
  }
} }];
