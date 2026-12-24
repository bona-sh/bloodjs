// a let of another case used before its declaration
export const systems = [{ name: "x", run(ctx) {
let r = 0; switch (ctx.tick % 4) { case 0: let q = 1; r = q; case 1: r += 10; break; case 2: q = 5; } ctx.hud.score = r;
} }];
