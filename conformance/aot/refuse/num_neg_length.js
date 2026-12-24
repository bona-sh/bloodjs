// a negative array length (RangeError)
export const systems = [{ name: "s", run(ctx) {
const a = new Int32Array(-1);
} }];
