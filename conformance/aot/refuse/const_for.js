// const loop variable updated: TypeError in JS
export const systems = [{ name: "x", run(ctx) {
const t = ctx.transforms;
for (const i = 0; i < 3; i++) ctx.hud.score++;
} }];
