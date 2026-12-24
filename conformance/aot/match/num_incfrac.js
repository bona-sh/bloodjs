// ++ and -- on a value that is not an integer
export const systems = [{ name: "s", run(ctx) {
let x = -2.5 + ctx.tick * 0.5; let s = 0;
s += x++; s += ++x; s += x--; s += --x; x += 1; x -= 0.5; x *= 2; x /= 4; x %= 0.3;
ctx.transforms[0] = x; ctx.hud.score = s;
} }];
