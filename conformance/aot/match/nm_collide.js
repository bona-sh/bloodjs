// names that map to the same generated name
let a$b = 1, a_b = 2, a$b_2 = 3; const o_x = 4, o = { x: 5 }, o$x = 6; let p_x = 1; const p = { x: 2 };
export const systems = [{ name: "x", run(ctx) {
a$b++; a_b++; a$b_2++; p_x += 10; p.x += 20; ctx.hud.score = a$b + a_b * 10 + a$b_2 * 100 + o_x * 1e3 + o.x * 1e4 + o$x * 1e5 + p_x * 1e6 + p.x * 1e7;
} }];
