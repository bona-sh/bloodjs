// use of an outer name shadowed later in the same block: ReferenceError in JS
export const systems = [{ name: "x", run(ctx) {
const t = ctx.transforms;
let i = 5; { ctx.hud.score = i; let i = 6; }
} }];
