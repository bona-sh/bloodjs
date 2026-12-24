// tic-tac-toe minimax with explicit stack, bitboards
const WIN = [0x7, 0x38, 0x1c0, 0x49, 0x92, 0x124, 0x111, 0x54];
const sMe = new Int32Array(16), sOp = new Int32Array(16), sMove = new Int32Array(16), sBest = new Int32Array(16), sBestMove = new Int32Array(16);
const wins = (b) => { for (const w of WIN) if ((b & w) === w) return true; return false; };
let nodes = 0;
function think(me, op) {
  let sp = 0;
  sMe[0] = me; sOp[0] = op; sMove[0] = 0; sBest[0] = -99; sBestMove[0] = -1;
  let ret = 0, returning = false;
  while (sp >= 0) {
    if (returning) {
      const v = -ret;
      if (v > sBest[sp]) { sBest[sp] = v; sBestMove[sp] = sMove[sp]; }
      sMove[sp]++; returning = false;
    } else if (sMove[sp] === 0) {
      nodes++;
      if (wins(sOp[sp])) { ret = -10 + sp; returning = true; sp--; continue; }
      if ((sMe[sp] | sOp[sp]) === 0x1ff) { ret = 0; returning = true; sp--; continue; }
    }
    while (sMove[sp] < 9 && ((sMe[sp] | sOp[sp]) >> sMove[sp] & 1)) sMove[sp]++;
    if (sMove[sp] >= 9) { ret = sBest[sp]; returning = true; sp--; continue; }
    const nme = sOp[sp], nop = sMe[sp] | 1 << sMove[sp];
    sp++;
    sMe[sp] = nme; sOp[sp] = nop; sMove[sp] = 0; sBest[sp] = -99; sBestMove[sp] = -1;
  }
  return sBestMove[0] * 100 + sBest[0];
}
let X = 1, O = 0, turn = 1;
export const systems = [{ name: "ttt", run(ctx) {
  if (wins(X) || wins(O) || (X | O) === 511) { X = 0; O = 0; turn = 0; X |= 1 << (ctx.tick % 9); turn = 1; }
  const r = turn ? think(O, X) : think(X, O), m = r / 100 | 0;
  if (turn) O |= 1 << m; else X |= 1 << m;
  turn ^= 1;
  for (let i = 0; i < 9; i++) ctx.transforms[i] = X >> i & 1 ? 1 : O >> i & 1 ? -1 : 0;
  ctx.hud.score = nodes * 1000 + r;
} }];
