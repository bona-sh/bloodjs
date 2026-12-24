// Math functions on booleans and undefined
let b=false;const a=new Int32Array(3);
export const systems = [{ name: "x", run(ctx) {
const t = ctx.transforms;
b=!b;t[0]=Math.min(b);t[1]=Math.max(b,0.5);t[2]=Math.min(a[ctx.tick]);t[3]=Math.max(a[ctx.tick],3);t[4]=Math.imul(b,7);t[5]=Math.clz32(b);t[6]=Math.clz32(a[ctx.tick]);t[7]=Math.round(b);t[8]=Math.sign(b);t[9]=Math.fround(a[ctx.tick]);t[10]=Math.abs(a[ctx.tick]);t[11]=Math.abs(b);t[12]=Number(b);t[13]=Number(a[ctx.tick]);t[14]=+b;t[15]=-b;t[16]=~b;t[17]=b+b;t[18]=b*3;t[19]=b<<2;t[20]=b%2;t[21]=1/(-b);t[22]=isNaN(b)?1:2;t[23]=isFinite(b)?1:2
} }];
