// run as a getter
export const systems = [{ name: "x", get run() { return (ctx) => { ctx.hud.score = 1; } } }];
