// deck shuffle, poker hand evaluation, blackjack, dice
const deck = new Uint8Array(52), cnt = new Uint8Array(13);
let s0 = 0x9E3779B9, s1 = 0xBF58476D;
const rol = (x, k) => (x << k) | (x >>> (32 - k));
function xoro() { const r = Math.imul(rol(Math.imul(s0, 0x9E3779BB), 5), 5) >>> 0; s1 ^= s0; s0 = rol(s0, 26) ^ s1 ^ (s1 << 9); s1 = rol(s1, 13); return r; }
const below = n => Math.floor(xoro() / 4294967296 * n);
for (let i = 0; i < deck.length; i++) deck[i] = i;
function shuffle() { let m = deck.length, t, i; while (m) { i = below(m--); t = deck[m]; deck[m] = deck[i]; deck[i] = t; } }
function rank(o) { cnt.fill(0); let suit = deck[o] / 13 | 0, flush = true, mask = 0; for (let i = 0; i < 5; i++) { const c = deck[o + i]; cnt[c % 13]++; mask |= 1 << c % 13; if ((c / 13 | 0) !== suit) flush = false; } let pairs = 0, trips = 0, quads = 0; for (let i = 0; i < 13; i++) switch (cnt[i]) { case 2: pairs++; break; case 3: trips++; break; case 4: quads++; } const low = mask & -mask, straight = (mask / low === 31) || mask === 0x100F; if (straight && flush) return 8; if (quads) return 7; if (trips && pairs) return 6; if (flush) return 5; if (straight) return 4; if (trips) return 3; return pairs; }
const tally = new Int32Array(9);
export const systems = [{ name: "cards", run(ctx) { for (let k = 0; k < 300; k++) { shuffle(); for (let h = 0; h < 10; h++) tally[rank(h * 5)]++; } let s = 0; for (const t of tally) s = s * 3 + t; for (let i = 0; i < 9; i++) ctx.transforms[i] = tally[i]; for (let i = 0; i < 52; i++) ctx.transforms[12 + i] = deck[i]; ctx.hud.score = s; } }];
