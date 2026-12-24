// unreachable code after break, continue and return; constant loop conditions

export const systems=[{name:"x",run(ctx){const t=ctx.transforms;let k=0;
for(let i=0;i<3;i++){if(true){break;}t[0]=1;}for(;;){break;}while(true){if(ctx.tick>0)break;else continue;}do{continue;}while(false);do{break;}while(true);t[1]=4;return;t[2]=3;
}}];
