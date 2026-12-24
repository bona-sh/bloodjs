// a callback changes an object in the middle of an expression
const st = { hp: 10, n: 0 }; function hit(d, cb) { const before = st.hp; st.hp -= d; const r = before - st.hp + cb(before) + st.hp; return r; } function heal(b) { st.hp = b + 1; st.n++; return st.n; }
export const systems = [{ name: "x", run(ctx) {
  const t = ctx.transforms;
  ctx.hud.score = st.hp + hit(3, heal) * st.hp + (st.hp += hit(1, heal)); st.hp %= 100;
} }];
