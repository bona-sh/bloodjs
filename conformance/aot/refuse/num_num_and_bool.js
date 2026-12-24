// a variable that holds a number or a boolean
export const systems = [{ name: "s", run(ctx) {
let x = ctx.tick; if (x > 2) x = x > 3; ctx.hud.score = x + 1;
} }];
