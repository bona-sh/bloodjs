// nested object literal with every kind of value
let st = { hp: 3, pos: { x: 1, y: 2 }, alive: true, tags: [1, 2, 3], name: "bob", on: null };
export const systems = [{ name: "x", run(ctx) {
st.hp -= 1; st.pos.x += st.pos.y; if (st.hp < 0) st.alive = false; if (!st.alive) st.tags[0] = 9; const { pos } = st; pos.y = 3; ctx.hud.score = st.hp + st.pos.x * 10 + st.tags[0] * 100 + st.pos.y * 1000;
} }];
