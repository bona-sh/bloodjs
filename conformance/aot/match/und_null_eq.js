// null and undefined literals compared with each other
export const systems = [{ name: "x", run(ctx) {
 const T = ctx.transforms;
ctx.hud.score = (null == undefined) + (null === undefined) * 2 + (null == null) * 4 + (undefined === undefined) * 8 + (undefined === void 0) * 16 + (null != undefined) * 32 + (NaN == undefined) * 64 + (0 == null) * 128;
} }];
