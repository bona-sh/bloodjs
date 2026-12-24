// systems that are named objects, one of them used twice
const A = { name: "a", run(c) { c.hud.score += 1; } };
export const systems = [A, { name: "b", run: (c) => { c.hud.score *= 2; } }, A, { name: "c", run: A.run }];
