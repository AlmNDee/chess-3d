// Rule tests for the chess engine: perft counts, castling, en passant,
// promotion, pins, check/checkmate/stalemate and every draw condition.
// Run with: npm test
import {
  WHITE,
  BLACK,
  createInitialState,
  positionKey,
  legalMoves,
  applyMove,
  gameStatus,
  inCheck,
  findKing,
  squareName,
} from '../src/chess.js';

let nextId = 1;
let passed = 0;
const failures = [];

function check(name, condition, detail = '') {
  if (condition) {
    passed++;
  } else {
    failures.push(`${name}${detail ? ` — ${detail}` : ''}`);
  }
}

function equal(name, actual, expected) {
  check(name, actual === expected, `expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
}

/** Build a game state from a FEN string (the tests need arbitrary positions). */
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

function perft(state, depth) {
  if (depth === 0) return 1;
  const moves = legalMoves(state);
  if (depth === 1) return moves.length;
  let nodes = 0;
  for (const move of moves) {
    nodes += perft(applyMove(state, move, { record: false }), depth - 1);
  }
  return nodes;
}

const name = (sq) => (typeof sq === 'string' ? { x: 'abcdefgh'.indexOf(sq[0]), y: 8 - Number(sq[1]) } : sq);

function findMove(state, from, to, promotion = null) {
  return legalMoves(state).find(
    (m) =>
      m.from.x === name(from).x &&
      m.from.y === name(from).y &&
      m.to.x === name(to).x &&
      m.to.y === name(to).y &&
      (promotion === null || m.promotion === promotion),
  );
}

function playFrom(state, from, to, promotion = null) {
  const move = findMove(state, from, to, promotion);
  if (!move) throw new Error(`no legal move ${from}-${to}${promotion ? '=' + promotion : ''}`);
  return applyMove(state, move);
}

/** Play a list like ['f2f3', 'e7e5', ...]. */
function playLine(state, line) {
  return line.reduce((s, uci) => {
    const promo = uci.length > 4 ? uci[4] : null;
    return playFrom(s, uci.slice(0, 2), uci.slice(2, 4), promo);
  }, state);
}

/* ------------------------------------------------------------------ *
 * Perft: node counts are compared with the published values.
 * ------------------------------------------------------------------ */
{
  const start = createInitialState();
  equal('perft(start, 1) = 20', perft(start, 1), 20);
  equal('perft(start, 2) = 400', perft(start, 2), 400);
  equal('perft(start, 3) = 8902', perft(start, 3), 8902);
}

{
  // Kiwipete: castling, en passant and promotion in one busy position.
  const kiwipete = fromFEN('r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1');
  equal('perft(kiwipete, 1) = 48', perft(kiwipete, 1), 48);
  equal('perft(kiwipete, 2) = 2039', perft(kiwipete, 2), 2039);
}

{
  // Position 3: rook endgame with an en passant pin.
  const pos3 = fromFEN('8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1');
  equal('perft(pos3, 1) = 14', perft(pos3, 1), 14);
  equal('perft(pos3, 2) = 191', perft(pos3, 2), 191);
  equal('perft(pos3, 3) = 2812', perft(pos3, 3), 2812);
}

{
  // Position 5: promotion-heavy, checks perft on under-promotions.
  const pos5 = fromFEN('rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8');
  equal('perft(pos5, 1) = 44', perft(pos5, 1), 44);
  equal('perft(pos5, 2) = 1486', perft(pos5, 2), 1486);
}

/* ------------------------------------------------------------------ *
 * Castling
 * ------------------------------------------------------------------ */
{
  const open = fromFEN('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1');
  const castels = legalMoves(open).filter((m) => m.castle);
  equal('castling: both sides available', castels.length, 2);

  const kingSide = castels.find((m) => m.castle === 'K');
  const afterK = applyMove(open, kingSide);
  equal('castling: king lands on g1', squareName(6, 7), squareName(afterK.board[7].findIndex((p) => p && p.type === 'k' && p.color === WHITE), 7));
  check('castling: rook jumps to f1', afterK.board[7][5] && afterK.board[7][5].type === 'r' && afterK.board[7][7] === null);

  const queenSide = castels.find((m) => m.castle === 'Q');
  const afterQ = applyMove(open, queenSide);
  check('castling: rook jumps to d1', afterQ.board[7][3] && afterQ.board[7][3].type === 'r' && afterQ.board[7][0] === null);
  equal('castling: king lands on c1', afterQ.board[7][2] && afterQ.board[7][2].type, 'k');
}

{
  // King that has moved may not castle, even when it walks back home.
  let s = fromFEN('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1');
  s = playLine(s, ['e1e2', 'e8e7', 'e2e1', 'e7e8']);
  equal('castling: blocked after the king moved', legalMoves(s).filter((m) => m.castle).length, 0);
}

{
  // Rook that has moved may not castle on that side.
  let s = fromFEN('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1');
  s = playLine(s, ['h1h3', 'h8h6', 'h3h1', 'h6h8']);
  const castels = legalMoves(s).filter((m) => m.castle);
  equal('castling: queen side still allowed, king side gone', castels.length, 1);
  equal('castling: remaining side is queen side', castels[0] && castels[0].castle, 'Q');
}

{
  // King may not castle across an attacked square (f1), or out of check.
  const f1Attacked = fromFEN('5r2/8/8/8/8/8/8/4K2R w K - 0 1');
  equal('castling: blocked when f1 is attacked', legalMoves(f1Attacked).filter((m) => m.castle).length, 0);

  const g1Attacked = fromFEN('6r1/8/8/8/8/8/8/4K2R w K - 0 1');
  equal('castling: blocked when g1 is attacked', legalMoves(g1Attacked).filter((m) => m.castle).length, 0);

  const inCheckNow = fromFEN('4r3/8/8/8/8/8/8/4K2R w K - 0 1');
  equal('castling: blocked when the king is in check', legalMoves(inCheckNow).filter((m) => m.castle).length, 0);

  const d1Attacked = fromFEN('3r4/8/8/8/8/8/8/R3K3 w Q - 0 1');
  equal('castling: blocked when d1 is attacked', legalMoves(d1Attacked).filter((m) => m.castle).length, 0);

  const b1Attacked = fromFEN('1r6/8/8/8/8/8/8/R3K3 w Q - 0 1');
  equal('castling: b1 under attack does not block', legalMoves(b1Attacked).filter((m) => m.castle).length, 1);
}

/* ------------------------------------------------------------------ *
 * En passant
 * ------------------------------------------------------------------ */
{
  const epState = fromFEN('8/8/8/3pP3/8/8/8/4K2k w - d6 0 1');
  const epMove = findMove(epState, 'e5', 'd6');
  check('en passant: capture is offered', !!epMove && epMove.isEnPassant === true);

  const after = applyMove(epState, epMove);
  check('en passant: captured pawn leaves d5', after.board[3][3] === null);
  equal('en passant: pawn ends on d6', after.board[2][3] && after.board[2][3].type, 'p');
  equal('en passant: capture resets the halfmove clock', after.halfmove, 0);
}

{
  // The capture would expose the king along the fifth rank, so it is illegal.
  const pinned = fromFEN('8/8/8/K2pP2r/8/8/8/7k w - d6 0 1');
  check('en passant: refused when it exposes the king', !findMove(pinned, 'e5', 'd6'));
}

/* ------------------------------------------------------------------ *
 * Promotion
 * ------------------------------------------------------------------ */
{
  const promo = fromFEN('8/4P3/8/8/8/8/8/4K2k w - - 0 1');
  const promos = legalMoves(promo).filter((m) => m.from.x === 4 && m.from.y === 1 && m.to.y === 0);
  equal('promotion: four choices offered', promos.length, 4);
  equal(
    'promotion: queen, rook, bishop, knight',
    promos.map((m) => m.promotion).sort().join(''),
    'bnqr',
  );

  const knightUp = applyMove(promo, promos.find((m) => m.promotion === 'n'));
  equal('promotion: knight appears on e8', knightUp.board[0][4] && knightUp.board[0][4].type, 'n');
  equal('promotion: halfmove clock resets', knightUp.halfmove, 0);
}

/* ------------------------------------------------------------------ *
 * Pins and king safety
 * ------------------------------------------------------------------ */
{
  // A bishop pinned along a file has no legal move at all: it cannot travel on
  // a file, and any diagonal step leaves the king in check.
  const pinnedBishop = fromFEN('4r3/8/8/8/8/8/4B3/4K3 w - - 0 1');
  const bishopMoves = legalMoves(pinnedBishop).filter((m) => m.from.x === 4 && m.from.y === 6);
  equal('pin: bishop pinned along a file cannot move', bishopMoves.length, 0);

  // A rook pinned the same way may still slide along the pin line.
  const pinnedRook = fromFEN('4r3/8/8/8/8/8/4R3/4K3 w - - 0 1');
  const rookMoves = legalMoves(pinnedRook).filter((m) => m.from.x === 4 && m.from.y === 6);
  check('pin: rook may move along the pin line', rookMoves.length > 0);
  check('pin: rook stays on the e-file', rookMoves.every((m) => m.to.x === 4), JSON.stringify(rookMoves.map((m) => m.to)));
}

{
  const rookAttack = fromFEN('5r2/8/8/8/8/8/8/4K3 w - - 0 1');
  const kingMoves = legalMoves(rookAttack).filter((m) => m.piece.type === 'k');
  check('king: cannot step onto an attacked square', !kingMoves.some((m) => m.to.x === 5 && m.to.y === 7));
}

{
  const pinnedKnight = fromFEN('4r3/8/8/8/4N3/8/8/4K3 w - - 0 1');
  const knightMoves = legalMoves(pinnedKnight).filter((m) => m.piece.type === 'n');
  equal('pin: pinned knight cannot move', knightMoves.length, 0);
}

/* ------------------------------------------------------------------ *
 * Checkmate, stalemate and the quick mates
 * ------------------------------------------------------------------ */
{
  const fools = playLine(createInitialState(), ['f2f3', 'e7e5', 'g2g4', 'd8h4']);
  const status = gameStatus(fools);
  equal("Fool's mate: game is over", status.over, true);
  equal("Fool's mate: reason", status.reason, 'checkmate');
  equal("Fool's mate: black wins", status.winner, BLACK);
  equal("Fool's mate: black gives check", inCheck(fools, WHITE), true);
}

{
  const scholars = playLine(createInitialState(), ['e2e4', 'e7e5', 'f1c4', 'b8c6', 'd1h5', 'g8f6', 'h5f7']);
  const status = gameStatus(scholars);
  equal("Scholar's mate: game is over", status.over, true);
  equal("Scholar's mate: reason", status.reason, 'checkmate');
  equal("Scholar's mate: white wins", status.winner, WHITE);
}

{
  const stalemate = fromFEN('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1');
  const status = gameStatus(stalemate);
  equal('stalemate: game is over', status.over, true);
  equal('stalemate: reason', status.reason, 'stalemate');
  equal('stalemate: no winner', status.winner, null);
  equal('stalemate: not in check', status.check, false);
}

{
  const mate = fromFEN('6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1');
  const after = playFrom(mate, 'a1', 'a8');
  const status = gameStatus(after);
  equal('back rank mate: checkmate', status.reason, 'checkmate');
  equal('back rank mate: white wins', status.winner, WHITE);
}

/* ------------------------------------------------------------------ *
 * Draws
 * ------------------------------------------------------------------ */
{
  // Knights shuffle out and back twice: the start position appears a third time.
  let s = playLine(createInitialState(), ['g1f3', 'g8f6', 'f3g1', 'f6g8']);
  equal('threefold: not yet a draw after one repeat', gameStatus(s).reason, null);
  s = playLine(s, ['g1f3', 'g8f6', 'f3g1', 'f6g8']);
  const status = gameStatus(s);
  equal('threefold: draw declared', status.over, true);
  equal('threefold: reason', status.reason, 'threefold repetition');
}

{
  const fifty = fromFEN('8/8/8/8/8/8/8/K6k w - - 100 60');
  equal('fifty-move: reason', gameStatus(fifty).reason, 'fifty-move rule');
}

{
  equal('material: bare kings', gameStatus(fromFEN('8/8/8/8/8/8/8/K6k w - - 0 1')).reason, 'insufficient material');
  equal('material: king and bishop', gameStatus(fromFEN('8/8/8/8/8/8/8/KB5k w - - 0 1')).reason, 'insufficient material');
  equal('material: king and knight', gameStatus(fromFEN('8/8/8/8/8/8/8/KN5k w - - 0 1')).reason, 'insufficient material');
  equal(
    'material: bishops on the same colour',
    gameStatus(fromFEN('5b2/8/8/8/8/8/8/2B1K2k w - - 0 1')).reason,
    'insufficient material',
  );
  check('material: rook can mate, so play goes on', gameStatus(fromFEN('8/8/8/8/8/8/8/KR5k w - - 0 1')).over === false);
  check(
    'material: bishops on opposite colours are not a dead position',
    gameStatus(fromFEN('3b4/8/8/8/8/8/8/1B2K2k w - - 0 1')).over === false,
  );
  check(
    'material: knight each is not a dead position',
    gameStatus(fromFEN('8/8/8/8/8/8/8/KN4nk w - - 0 1')).over === false,
  );
}

/* ------------------------------------------------------------------ *
 * Report
 * ------------------------------------------------------------------ */
if (failures.length) {
  console.log(`FAIL — ${passed} passed, ${failures.length} failed`);
  for (const f of failures) console.log('  ✗ ' + f);
  process.exit(1);
}
console.log(`PASS — ${passed} rule checks passed`);
