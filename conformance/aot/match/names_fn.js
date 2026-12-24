// function names that look like runtime helpers
function pow(x){return x+1;}function step(x){return x+2;}function State(x){return x+3;}function new_(x){return x+4;}function round(x){return x+5;}function js_pow(x){return x+6;}function run(x){return x+7;}function i32(x){return x*2;}
export const systems=[{name:"x",run(ctx){const t=ctx.transforms;let k=0;
t[0]=pow(1)+step(2)*2+State(3)*3+new_(4)*4+round(5)*5+js_pow(6)*6+run(7)*7+i32(8)*8;
}}];
