// arithmetic on booleans
export const systems = [{ name: "s", run(ctx) {
let a = ctx.tick > 2, b = ctx.tick & 1; ctx.hud.score = a + b + (a << 2) + (a & b) + (a | 0) - -a + (~a) + (a * 3) + (a / 2) + (a % 2) + Math.max(a, 0.5) + Math.abs(a) + (a > 0 ? 7 : 8) + (a == 1 ? 10 : 0) + (a === true ? 20 : 0) + Number(!a) + Math.imul(a, 9) + Math.clz32(a);
} }];
