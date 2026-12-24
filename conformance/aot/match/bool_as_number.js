// a boolean in arithmetic, bitwise and comparison operators
let on = false;
export const systems = [{ name: "x", run(ctx) {
 const T = ctx.transforms;
on = !on; if (on) ctx.hud.score += 1; T[0] = on; T[1] = on + 1; T[2] = on == 1; T[3] = on === 1; T[4] = on == 0; T[5] = on === true; T[6] = +on; T[7] = -on; T[8] = ~on; T[9] = on << 3; T[10] = on < 1; T[11] = on * 0.5;
} }];
