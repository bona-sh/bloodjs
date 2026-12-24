// -0 made by repeated negation
export const systems = [{ name: "s", run(ctx) {
let x = 5; let s = 0; for (let i = 0; i < 6; i++) { x = x * -1; if (i > 2) x = x - x; s += 1 / x > 0 ? 1 : 10; } ctx.hud.score = s;
} }];
