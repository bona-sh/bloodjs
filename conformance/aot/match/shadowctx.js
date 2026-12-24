// user names equal to ctx and hud
const ctx2 = 3; const hud = 5;
export const systems = [{ name: "x", run(c) { const ctx = 7; const { hud: h } = c; h.score = ctx + hud + ctx2; } }];
