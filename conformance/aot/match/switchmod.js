// switch: a body that changes the switched variable does not change where control falls
let x=1;
export const systems=[{name:"x",run(ctx){const t=ctx.transforms;let k=0;
switch(x){case 1:x=5;case 5:x+=1;t[0]=x;case 6:t[1]=x;break;case 7:t[2]=1;}x=(x%3)+1;
}}];
