// assignment to Infinity (TypeError)
export const systems = [{ name: "s", run(ctx) {
Infinity = 1;
} }];
