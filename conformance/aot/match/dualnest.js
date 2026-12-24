// nested functions that need a checked and an unchecked version
function a(t,i){t[i]=i;return i;}function b(t){return a(t,3)+a(t,40);}function c(t,n){for(let i=0;i<n;i++)t[i]+=b(t);}
export const systems=[{name:"x",run(ctx){const t=ctx.transforms;let k=0;
c(t,ctx.tick);t[ctx.tick*12]=1;
}}];
