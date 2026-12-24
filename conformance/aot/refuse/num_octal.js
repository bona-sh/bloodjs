// a legacy octal literal (SyntaxError)
export const systems = [{ name: "s", run(ctx) {
ctx.hud.score = 010 + ctx.tick;
} }];
