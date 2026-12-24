// the parser makes up names for patterns; these must not be mistaken for them
const __d0 = 5, __d1 = 7;
function f({ a }, [b, c = __d0]) { return a * 100 + b * 10 + c + __d1; }
export const systems = [{ name: "x", run(ctx) {
  const t = ctx.transforms;
  const { p, q = __d1 } = { p: 3, q: 4 };
  let __d2 = 9;
  t[0] = p + q + __d2; t[1] = __d0; t[2] = __d1;
} }];
