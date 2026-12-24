// one run function shared by several systems
function run(ctx) { ctx.hud.score += ctx.tick; }
export const systems = [{ name: "x", run }, { run: run }, { "run": run }, {run}];
