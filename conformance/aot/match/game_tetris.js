// tetris: bit rows, packed shapes, line clears, combo scoring, LFSR bag
const SHAPES = new Uint16Array([0x0F00, 0x2222, 0x00F0, 0x4444, 0x8E00, 0x6440, 0x0E20, 0x44C0, 0x6600, 0x6600, 0x6600, 0x6600, 0x4E00, 0x4640, 0x0E40, 0x4C40]);
const ROWS = 20, COLS = 10, FULL = (1 << COLS) - 1;
const board = new Uint16Array(ROWS);
const cur = { kind: 0, rot: 0, x: 3, y: 0 };
let lfsr = 0xACE1, lines = 0, combo = -1, score = 0, tops = 0;
const POINTS = [0, 40, 100, 300, 1200];
function rand() { const bit = (lfsr ^ lfsr >> 2 ^ lfsr >> 3 ^ lfsr >> 5) & 1; return lfsr = lfsr >> 1 | bit << 15; }
const cell = (k, r, cx, cy) => SHAPES[k * 4 + r] >> (15 - (cy * 4 + cx)) & 1;
function hits(k, r, x, y) { for (let cy = 0; cy < 4; cy++) for (let cx = 0; cx < 4; cx++) { if (!cell(k, r, cx, cy)) continue; const bx = x + cx, by = y + cy; if (bx < 0 || bx >= COLS || by >= ROWS) return true; if (by >= 0 && board[by] >> bx & 1) return true; } return false; }
function lock() { for (let cy = 0; cy < 4; cy++) for (let cx = 0; cx < 4; cx++) if (cell(cur.kind, cur.rot, cx, cy)) { const by = cur.y + cy; if (by >= 0) board[by] |= 1 << cur.x + cx; }
  let cleared = 0; for (let y = ROWS - 1; y >= 0;) { if (board[y] === FULL) { cleared++; for (let k = y; k > 0; k--) board[k] = board[k - 1]; board[0] = 0; } else y--; }
  if (cleared) { combo++; lines += cleared; score += POINTS[cleared] * (1 + (lines / 10 | 0)) + 50 * combo; } else combo = -1; }
function spawn() { cur.kind = rand() & 3; cur.rot = rand() & 3; cur.x = 3; cur.y = 0; if (hits(cur.kind, cur.rot, cur.x, cur.y)) { board.fill(0); tops++; } }
spawn();
export const systems = [{ name: "tetris", run(ctx) {
  for (let step = 0; step < 300; step++) {
    const a = rand() % 5;
    if (a === 0 && !hits(cur.kind, cur.rot, cur.x - 1, cur.y)) cur.x--;
    else if (a === 1 && !hits(cur.kind, cur.rot, cur.x + 1, cur.y)) cur.x += 1;
    else if (a === 2) { const nr = (cur.rot + 1) % 4; if (!hits(cur.kind, nr, cur.x, cur.y)) cur.rot = nr; }
    if (hits(cur.kind, cur.rot, cur.x, cur.y + 1)) { lock(); spawn(); } else ++cur.y;
  }
  for (let i = 0; i < ROWS; i++) ctx.transforms[i] = board[i];
  ctx.hud.score = score * 1000 + tops * 10 + lines + (lfsr / 65536);
} }];
