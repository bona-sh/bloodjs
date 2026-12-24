// functions passed as arguments, specialised per call
const add = (a, b) => a + b, mul = (a, b) => a * b; function fold(arr, fn, z) { let s = z; for (let i = 0; i < arr.length; i++) s = fn(s, arr[i]); return s; } const A = [1, 2, 3.5], B = new Uint8Array([4, 5, 6]); function twice(fn, a, b) { return fn(fn(a, b), b); }
export const systems = [{ name: "x", run(ctx) { const t = ctx.transforms;
ctx.hud.score = fold(A, add, 0) + fold(A, mul, 1) * 10 + fold(B, add, ctx.tick) * 1e3 + fold(B, mul, 1) * 1e5 + twice(add, 1, 2) + twice(mul, 3, 4);
} }];
