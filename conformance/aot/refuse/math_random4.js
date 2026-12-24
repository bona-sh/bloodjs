// Math.random through destructuring
const {random} = Math;
export const systems = [{ name: "x", run(ctx) {
ctx.hud.score = random();
} }];
