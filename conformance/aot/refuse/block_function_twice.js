// two functions of one block share a name: SyntaxError
export const systems = [{ name: "x", run(ctx) {
  { function a() { return 1; } function a() { return 2; } ctx.transforms[0] = a(); }
} }];
