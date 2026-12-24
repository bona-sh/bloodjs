// continue and break through nested switches in a loop

export const systems=[{name:"x",run(ctx){const t=ctx.transforms;let k=0;
for(let i=0;i<6;i++){switch(i){case 1:continue;case 2:{switch(i){case 2:if(ctx.tick&1)continue;break;}t[i]=5;break;}case 3:break;default:t[i]=i+1;}t[i]+=10;}
}}];
