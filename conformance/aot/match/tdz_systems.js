// module lets declared after systems are ready when run is called
export const systems = [{ name: "x", run(ctx) { ctx.hud.score += late + g(); } }];
const late = 4; let l2 = 3;
function g() { return l2++; }
