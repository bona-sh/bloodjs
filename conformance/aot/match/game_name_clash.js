// names that could collide after mangling
let v = 1, v_1 = 2, v_2 = 3, v1 = 4, v2 = 5, a$b = 6, a_b = 7, a_24b = 8, a__b = 9; const o = { x: 1, y: { z: 2 } }, o_x = 5, o_y_z = 6; const o_y = { z: 9 };
export const systems = [{ name: "x", run(ctx) { const t = ctx.transforms;
v += ctx.tick; { let v = 2 + ctx.tick, v_2 = 5 + v; { let v = 3 * ctx.tick, v_3 = v + 1; v++; v_1 += v + v_3; } v++; v_2++; v1 += v + v_2; } o.x++; o.y.z += 2; o_y.z += o_x + o_y_z; a$b += 1; a_b += 2; a_24b += 3; a__b += 4; v2++; ctx.hud.score = v + v_1 * 3 + v_2 * 5 + v1 * 7 + v2 * 11 + a$b * 13 + a_b * 17 + a_24b * 19 + a__b * 23 + o.x * 29 + o.y.z * 31 + o_y.z * 37;
} }];
