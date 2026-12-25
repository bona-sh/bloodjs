// Modules that hold the vector forms of Math functions against the scalar ones, to the last bit, on
// ordinary, huge, tiny and special arguments. Each frame has 1003 new ones: 250 chunks of four and a rest.
const N = 1003;
const FUNCTIONS = {
  sin: 'Math.sin(x)',
  cos: 'Math.cos(x)',
  exp: 'Math.exp(x)',
  log: 'Math.log(x)',
  atan2: 'Math.atan2(x, y)',
  hypot: 'Math.hypot(x, y)',
  round: 'Math.round(x) + Math.sign(y) + Math.fround(x)',
  minmax: 'Math.min(x, y) * 3 + Math.max(x, y) + Math.trunc(x) - Math.ceil(y) + Math.floor(y) + Math.sqrt(x)',
};
const ARGUMENTS = {
  small: '(R() - 0.5) * 8',
  mid: '(R() - 0.5) * 1500',
  wide: '(R() - 0.5) * Math.pow(2, Math.floor(R() * 2100 - 1060)) * (1 + (R() < 0.5 ? 0 : R()))',
  edge: 'E[(R() * E.length) | 0] * (R() < 0.5 ? 1 : 1 + (R() - 0.5) * 4e-16) * (R() < 0.5 ? 1 : -1)',
};
// Where the functions change their method, and the extremes
const EDGES = '[0, 1, 0.5, 0.4375, 0.6875, 1.1875, 2.4375, 1.5, 2, Infinity, NaN, 1e-290, 1e-145, 1e150, 1e300, 67108864, 67108863.9, 708, 709, 709.78, 745.13, 744.4, 2.2250738585072014e-308, 5e-324, 1.7976931348623157e308, 1.4142135623730951, 0.7071067811865476, 1.5707963267948966, 3.141592653589793, 0.7853981633974483, 2.356194490192345, 4503599627370496, 4503599627370495.5, 9007199254740992, 0.49999999999999994, 2.5, 3.725290298461914e-9, 73786976294838206464]';

export const MATH_ENTITIES = Math.ceil((N * 3) / 12);

/** [name, source] of every module. */
export function mathModules() {
  const out = [];
  for (const [f, expr] of Object.entries(FUNCTIONS)) {
    for (const [a, x] of Object.entries(ARGUMENTS)) {
      for (const [b, y] of Object.entries(ARGUMENTS)) {
        if (b === 'mid' || (b !== 'small' && !expr.includes('y'))) continue;
        const seed = [...f + a + b].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
        out.push([`math_${f}_${a}_${b}`, `// entities: ${MATH_ENTITIES}
const N = ${N}, X = new Float64Array(N), Y = new Float64Array(N), Z = new Float64Array(N), E = ${EDGES};
let s = ${seed};
function R() {
  s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
  const a = s;
  s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
  return (a * 4194304 + (s >>> 10)) / 18014398509481984;
}
export const systems = [{ run(ctx) {
  const t = ctx.transforms;
  for (let i = 0; i < N; i++) { X[i] = ${x}; Y[i] = ${y}; }
  for (let i = 0; i < N; i++) { const x = X[i], y = Y[i]; Z[i] = ${expr}; }
  // All the bits of a result as numbers that a Float32Array holds
  for (let i = 0; i < N; i++) { const z = Z[i], a = Math.fround(z); t[i * 3] = a; t[i * 3 + 1] = Math.fround((z - a) * 16777216); t[i * 3 + 2] = 1 / z; }
  ctx.hud.score = Z[5] + Z[N - 1];
} }];
`]);
      }
    }
  }
  return out;
}
