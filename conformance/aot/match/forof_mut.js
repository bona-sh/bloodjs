// for-of sees writes to the array made by its body; var loop variable survives the loop
const a=[1,2,3,4];
export const systems=[{name:"x",run(ctx){const t=ctx.transforms;let k=0;
for(const v of a){a[3]+=v;t[k++]=v;}for(let v of a){v+=1;t[k++]=v;}var q;for(q of a){if(q>3)break;}t[k++]=q;for(var z of a)t[k++]=z;t[k++]=z;
}}];
