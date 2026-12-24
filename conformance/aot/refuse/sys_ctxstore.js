// ctx kept in a module variable
let saved = null;
export const systems = [{ name: "x", run(ctx) { if (saved === null) saved = ctx; saved.hud.score = 4; } }];
