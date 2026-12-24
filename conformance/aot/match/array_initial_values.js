// array initialisers: conversion to every element type, -0, NaN
let g=3;const a=[g,g*2,-g,0.5,-0];const b=new Float32Array([g/7,1e40,NaN]);const c=new Uint8Array([256,-1,3.9,true]);const d=new Int32Array(2+3);const e=new Float64Array(d.length*2);
export const systems=[{name:"x",run(ctx){const t=ctx.transforms;let k=0;
for(const v of a)t[k++]=v;for(const v of b)t[k++]=v;for(const v of c)t[k++]=v;t[k++]=d.length+e.length;t[k++]=1/a[4]<0?1:2;
}}];
