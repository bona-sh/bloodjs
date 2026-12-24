// array indices at 2^32, 2^53, -1 and 1e300
const a=new Uint8Array(1000);
export const systems=[{name:"x",run(ctx){const t=ctx.transforms;let k=0;
a[999]=1;a[1000]=2;a[4294967295]=3;a[4294967296]=4;a[9007199254740991]=5;a[-1]=6;a[1e300]=7;t[0]=a[999];t[1]=a[1000]===undefined?1:0;a[ctx.tick*4294967296]=9;t[2]=a[0];a[ctx.tick*1e15*9007]=9;t[3]=a[0];
}}];
