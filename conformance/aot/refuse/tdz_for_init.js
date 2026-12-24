// for (let i = i; ...): ReferenceError in JS
export const systems = [{ name: "x", run(ctx) {
const t = ctx.transforms;
let i = 5; for (let i = i; i < 7; i++) ctx.hud.score++;
} }];
