// Move-list notation and the three AI levels.
// Run with: npm test
import {
  WHITE,
  BLACK,
  createInitialState,
  positionKey,
  legalMoves,
  applyMove,
  gameStatus,
  reservePieceIds,
} from '../src/chess.js';
import { moveToSan } from '../src/notation.js';
import { chooseMove, LEVELS } from '../src/ai.js';

let nextId = 1;
let passed = 0;
const failures = [];

function check(name, condition, detail = '') {
  if (condition) passed++;
  else failures.push(`${name}${detail ? ` — ${detail}` : ''}`);
}

function equal(name, actual, expected) {
  check(name, actual === expected, `expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
}

function fromFEN(fen) {
  const [placement, turn, castling, ep, half = '0', full = '1'] = fen.trim().split(/\s+/);
  const board = Array.from({ length: 8 }, () => new Array(8).fill(null));
  placement.split('/').forEach((row, y) => {
    let x = 0;
    for (const ch of row) {
      if (ch >= '1' && ch <= '9') {
        x += Number(ch);
        continue;
      }
      board[y][x] = { id: nextId++, type: ch.toLowerCase(), color: ch === ch.toUpperCase() ? WHITE : BLACK };
      x++;
    }
  });
  const state = {
    board,
    turn,
    castling: {
      wK: castling.includes('K'),
      wQ: castling.includes('Q'),
      bK: castling.includes('k'),
      bQ: castling.includes('q'),
    },
    ep: ep && ep !== '-' ? { x: 'abcdefgh'.indexOf(ep[0]), y: 8 - Number(ep[1]) } : null,
    halfmove: Number(half),
    fullmove: Number(full),
    history: [],
    lastMove: null,
    keys: [],
  };
  state.keys = [positionKey(state)];
  return state;
}

function playLine(state, line) {
  return line.reduce((s, uci) => {
    const from = { x: 'abcdefgh'.indexOf(uci[0]), y: 8 - Number(uci[1]) };
    const to = { x: 'abcdefgh'.indexOf(uci[2]), y: 8 - Number(uci[3]) };
    const promo = uci.length > 4 ? uci[4] : null;
    const move = legalMoves(s).find(
      (m) =>
        m.from.x === from.x &&
        m.from.y === from.y &&
        m.to.x === to.x &&
        m.to.y === to.y &&
        (promo === null || m.promotion === promo),
    );
    if (!move) throw new Error(`no legal move ${uci}`);
    return applyMove(s, move);
  }, state);
}

/** Play one move and read the notation it produces. */
function san(before, from, to, promo = null) {
  const f = { x: 'abcdefgh'.indexOf(from[0]), y: 8 - Number(from[1]) };
  const t = { x: 'abcdefgh'.indexOf(to[0]), y: 8 - Number(to[1]) };
  const move = legalMoves(before).find(
    (m) =>
      m.from.x === f.x &&
      m.from.y === f.y &&
      m.to.x === t.x &&
      m.to.y === t.y &&
      (promo === null || m.promotion === promo),
  );
  if (!move) throw new Error(`no legal move ${from}-${to}`);
  const after = applyMove(before, move);
  return moveToSan(before, move, gameStatus(after));
}

/* ------------------------------------------------------------------ *
 * Notation
 * ------------------------------------------------------------------ */
{
  equal('notation: pawn push', san(createInitialState(), 'e2', 'e4'), 'e4');

  const afterD5 = playLine(createInitialState(), ['e2e4', 'd7d5']);
  equal('notation: pawn capture', san(afterD5, 'e4', 'd5'), 'exd5');

  const castling = fromFEN('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1');
  equal('notation: king side castling', san(castling, 'e1', 'g1'), 'O-O');
  equal('notation: queen side castling', san(castling, 'e1', 'c1'), 'O-O-O');

  equal('notation: promotion', san(fromFEN('8/4P3/8/8/8/8/8/4K2k w - - 0 1'), 'e7', 'e8', 'q'), 'e8=Q');
  equal('notation: promotion to knight', san(fromFEN('8/4P3/8/8/8/8/8/4K2k w - - 0 1'), 'e7', 'e8', 'n'), 'e8=N');

  equal('notation: check', san(fromFEN('4k3/8/8/8/8/8/4R3/4K3 w - - 0 1'), 'e2', 'e7'), 'Re7+');

  const mateBefore = playLine(createInitialState(), ['f2f3', 'e7e5', 'g2g4']);
  equal("notation: mate suffix on Fool's mate", san(mateBefore, 'd8', 'h4'), 'Qh4#');

  equal(
    'notation: knight disambiguation by file',
    san(fromFEN('4k3/8/8/8/8/2N1N3/8/4K3 w - - 0 1'), 'c3', 'd5'),
    'Ncd5',
  );
  equal(
    'notation: rook disambiguation by rank',
    san(fromFEN('4k3/8/8/8/8/R7/8/R3K3 w - - 0 1'), 'a1', 'a2'),
    'R1a2',
  );
}

/* ------------------------------------------------------------------ *
 * AI levels
 * ------------------------------------------------------------------ */
{
  equal('levels: easy is random legal moves', LEVELS.easy.random, true);
  equal('levels: medium depth 2', LEVELS.medium.depth, 2);
  check('levels: hard depth 3 or 4', LEVELS.hard.depth === 3 || LEVELS.hard.depth === 4);
}

{
  const start = createInitialState();
  const legal = legalMoves(start).map((m) => `${m.from.x},${m.from.y},${m.to.x},${m.to.y},${m.promotion}`);
  const seen = new Set();
  let allLegal = true;
  for (let i = 0; i < 40; i++) {
    const move = chooseMove(start, 'easy');
    const key = `${move.from.x},${move.from.y},${move.to.x},${move.to.y},${move.promotion}`;
    if (!legal.includes(key)) allLegal = false;
    seen.add(key);
  }
  check('easy: only legal moves', allLegal);
  check('easy: does not repeat one move', seen.size > 3, `distinct moves: ${seen.size}`);
}

{
  const hangingQueen = fromFEN('4k3/8/8/8/4q3/8/4R3/4K3 w - - 0 1');
  const start = Date.now();
  const move = chooseMove(hangingQueen, 'medium');
  const elapsed = Date.now() - start;
  check('medium: takes a free queen in two plies', move && move.from.x === 4 && move.from.y === 6 && move.to.x === 4 && move.to.y === 4, JSON.stringify(move && move.to));
  check('medium: answers quickly', elapsed < 3000, `${elapsed} ms`);
}

{
  const opening = playLine(createInitialState(), ['e2e4', 'e7e5', 'g1f3', 'b8c6']);
  const legal = legalMoves(opening);
  const start = Date.now();
  const move = chooseMove(opening, 'hard');
  const elapsed = Date.now() - start;
  const isLegal = move && legal.some((m) => m.from.x === move.from.x && m.from.y === move.from.y && m.to.x === move.to.x && m.to.y === move.to.y && m.promotion === move.promotion);
  check('hard: returns a legal move', !!isLegal);
  check('hard: stays inside the time limit', elapsed < 6000, `${elapsed} ms`);
}

{
  const mate = playLine(createInitialState(), ['f2f3', 'e7e5', 'g2g4', 'd8h4']);
  equal('ai: no move when the game is over', chooseMove(mate, 'hard'), null);
}

{
  // A restored game keeps its piece ids, so new pieces must start above them.
  reservePieceIds(900);
  const fresh = createInitialState();
  const ids = fresh.board.flat().filter(Boolean).map((p) => p.id);
  check('ids: new pieces clear the restored ids', ids.every((id) => id > 900), `lowest ${Math.min(...ids)}`);
}

/* ------------------------------------------------------------------ *
 * Report
 * ------------------------------------------------------------------ */
if (failures.length) {
  console.log(`FAIL — ${passed} passed, ${failures.length} failed`);
  for (const f of failures) console.log('  ✗ ' + f);
  process.exit(1);
}
console.log(`PASS — ${passed} notation and AI checks passed`);
