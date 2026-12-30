// Whole operands and divisors that nothing bounds: loops without a known end, a divisor that may be zero, fractions
let big = 9007199254740000, x = 0.1;
function prime(c) { for (let d = 2; d * d <= c; d += 1) if (c % d === 0) return 0; return 1; }
function gcd(a, b) { while (b !== 0) { const t = a % b; a = b; b = t; } return a; }
export const systems = [{ name: "s", run(ctx) {
  const t = ctx.transforms;
  let n = 0;
  for (let c = 2; c < 500; c++) n += prime(c);
  for (let i = -3; i <= 3; i++) {
    t[i + 3] = 1 / (-6 % i);
    t[i + 10] = 1 / ((i * ctx.time * 60) % 1);
    t[i + 17] = (ctx.tick - 3) % i;
    t[i + 24] = big % (i * 1e15);
    t[i + 31] = (big * 4097) % (i * 1e5 + ctx.tick);
    t[i + 38] = (i + 7) % 0.1;
  }
  big += 333;
  x = (x + 1.37) % (ctx.time * 9);
  ctx.hud.score = n + gcd(big, ctx.tick * 360) + x;
} }];
