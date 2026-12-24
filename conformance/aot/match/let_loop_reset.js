// let without a value is reset each iteration
export const systems = [{ name: "x", run(ctx) {
let s = 0; for (let i = 0; i < 4; i++) { let x; if (i == 1) x = 5; s = s * 10 + (x === undefined ? 1 : x); } ctx.hud.score = s;
} }];
