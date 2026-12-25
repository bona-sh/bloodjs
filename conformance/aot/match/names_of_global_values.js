// A parameter or variable may be called undefined, NaN or Infinity
function add(a, undefined) { return a + undefined; }
function twice(NaN) { return NaN * 2; }
export const systems = [{
  name: 's',
  run(ctx) {
    const t = ctx.transforms;
    let Infinity = 3;
    Infinity += 1;
    { let undefined = 5; undefined++; t[0] += undefined; }
    let none;
    ctx.hud.score = add(1, 2) + twice(4) + Infinity + (none === undefined ? 10 : 20) + t[0];
  },
}];
