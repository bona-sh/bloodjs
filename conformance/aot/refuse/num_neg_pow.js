// -x ** 2 is a SyntaxError
export const systems = [{ name: "s", run(ctx) {
let x = ctx.tick; ctx.hud.score = -x ** 2;
} }];
