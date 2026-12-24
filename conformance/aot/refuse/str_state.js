// refused: string states
let state = "idle"; let n = 0;
export const systems = [{ name: "x", run(ctx) { const t = ctx.transforms;
switch (state) { case "idle": state = "run"; break; case "run": n++; state = "idle"; } ctx.hud.score = n;
} }];
