// Original work by DaGoatt (chess3d), 2026. Please do not copy.
// Chess engine opponent: negamax with alpha-beta pruning, piece-square
// evaluation and a capture-only quiescence search. Runs in a Web Worker.
import { WHITE, legalMoves, applyMove, inCheck } from './chess.js';

const MATE = 100000;

const VALUES = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 0 };

// Piece-square tables, written from white's point of view with index 0 = a8.
const PST = {
  p: [
    0, 0, 0, 0, 0, 0, 0, 0,
    50, 50, 50, 50, 50, 50, 50, 50,
    10, 10, 20, 30, 30, 20, 10, 10,
    5, 5, 10, 25, 25, 10, 5, 5,
    0, 0, 0, 20, 20, 0, 0, 0,
    5, -5, -10, 0, 0, -10, -5, 5,
    5, 10, 10, -20, -20, 10, 10, 5,
    0, 0, 0, 0, 0, 0, 0, 0,
  ],
  n: [
    -50, -40, -30, -30, -30, -30, -40, -50,
    -40, -20, 0, 0, 0, 0, -20, -40,
    -30, 0, 10, 15, 15, 10, 0, -30,
    -30, 5, 15, 20, 20, 15, 5, -30,
    -30, 0, 15, 20, 20, 15, 0, -30,
    -30, 5, 10, 15, 15, 10, 5, -30,
    -40, -20, 0, 5, 5, 0, -20, -40,
    -50, -40, -30, -30, -30, -30, -40, -50,
  ],
  b: [
    -20, -10, -10, -10, -10, -10, -10, -20,
    -10, 0, 0, 0, 0, 0, 0, -10,
    -10, 0, 5, 10, 10, 5, 0, -10,
    -10, 5, 5, 10, 10, 5, 5, -10,
    -10, 0, 10, 10, 10, 10, 0, -10,
    -10, 10, 10, 10, 10, 10, 10, -10,
    -10, 5, 0, 0, 0, 0, 5, -10,
    -20, -10, -10, -10, -10, -10, -10, -20,
  ],
  r: [
    0, 0, 0, 0, 0, 0, 0, 0,
    5, 10, 10, 10, 10, 10, 10, 5,
    -5, 0, 0, 0, 0, 0, 0, -5,
    -5, 0, 0, 0, 0, 0, 0, -5,
    -5, 0, 0, 0, 0, 0, 0, -5,
    -5, 0, 0, 0, 0, 0, 0, -5,
    -5, 0, 0, 0, 0, 0, 0, -5,
    0, 0, 0, 5, 5, 0, 0, 0,
  ],
  q: [
    -20, -10, -10, -5, -5, -10, -10, -20,
    -10, 0, 0, 0, 0, 0, 0, -10,
    -10, 0, 5, 5, 5, 5, 0, -10,
    -5, 0, 5, 5, 5, 5, 0, -5,
    0, 0, 5, 5, 5, 5, 0, -5,
    -10, 5, 5, 5, 5, 5, 0, -10,
    -10, 0, 5, 0, 0, 0, 0, -10,
    -20, -10, -10, -5, -5, -10, -10, -20,
  ],
  k: [
    -30, -40, -40, -50, -50, -40, -40, -30,
    -30, -40, -40, -50, -50, -40, -40, -30,
    -30, -40, -40, -50, -50, -40, -40, -30,
    -30, -40, -40, -50, -50, -40, -40, -30,
    -20, -30, -30, -40, -40, -30, -30, -20,
    -10, -20, -20, -20, -20, -20, -20, -10,
    20, 20, 0, 0, 0, 0, 20, 20,
    20, 30, 10, 0, 0, 10, 30, 20,
  ],
};

// Easy plays any legal move. Medium looks 2 plies ahead. Hard searches 4 plies
// with alpha-beta pruning, plus a capture-only quiescence search at the leaves.
export const LEVELS = {
  easy: { random: true, depth: 1, timeMs: 200, quiescence: false, noise: 0 },
  medium: { random: false, depth: 2, timeMs: 900, quiescence: false, noise: 18 },
  hard: { random: false, depth: 4, timeMs: 2200, quiescence: true, noise: 0 },
  // A hint is a quick, honest suggestion: three plies, no random noise.
  hint: { random: false, depth: 3, timeMs: 700, quiescence: true, noise: 0 },
};

/** Static evaluation, from the side to move's point of view. */
function relEval(state) {
  let score = 0;
  let whiteBishops = 0;
  let blackBishops = 0;

  for (let y = 0; y < 8; y++) {
    const row = state.board[y];
    for (let x = 0; x < 8; x++) {
      const piece = row[x];
      if (!piece) continue;
      const idx = piece.color === WHITE ? y * 8 + x : (7 - y) * 8 + x;
      const value = VALUES[piece.type] + PST[piece.type][idx];
      score += piece.color === WHITE ? value : -value;
      if (piece.type === 'b') {
        if (piece.color === WHITE) whiteBishops++;
        else blackBishops++;
      }
    }
  }

  if (whiteBishops >= 2) score += 30;
  if (blackBishops >= 2) score -= 30;

  return state.turn === WHITE ? score : -score;
}

function orderMoves(moves) {
  for (const move of moves) {
    let score = 0;
    if (move.captured) score += 10 * VALUES[move.captured.type] - VALUES[move.piece.type];
    if (move.promotion) score += VALUES[move.promotion];
    if (move.castle) score += 40;
    move.order = score;
  }
  moves.sort((a, b) => b.order - a.order);
}

function quiesce(state, alpha, beta, ctx, depthLeft) {
  if (ctx.timeout) return 0;
  ctx.nodes++;
  if ((ctx.nodes & 127) === 0 && Date.now() > ctx.deadline) {
    ctx.timeout = true;
    return 0;
  }

  const standPat = relEval(state);
  if (standPat >= beta) return beta;
  if (standPat > alpha) alpha = standPat;
  if (depthLeft <= 0) return alpha;

  const moves = legalMoves(state).filter((move) => move.captured || move.promotion);
  if (!moves.length) return alpha;
  orderMoves(moves);

  for (const move of moves) {
    const child = applyMove(state, move, { record: false });
    const score = -quiesce(child, -beta, -alpha, ctx, depthLeft - 1);
    if (score >= beta) return beta;
    if (score > alpha) alpha = score;
    if (ctx.timeout) break;
  }
  return alpha;
}

function negamax(state, depth, alpha, beta, ply, ctx) {
  if (ctx.timeout) return 0;
  ctx.nodes++;
  if ((ctx.nodes & 127) === 0 && Date.now() > ctx.deadline) {
    ctx.timeout = true;
    return 0;
  }

  if (depth <= 0) {
    return ctx.quiescence ? quiesce(state, alpha, beta, ctx, 3) : relEval(state);
  }

  const moves = legalMoves(state);
  if (!moves.length) {
    return inCheck(state, state.turn) ? -MATE + ply : 0;
  }
  orderMoves(moves);

  let best = -Infinity;
  for (const move of moves) {
    const child = applyMove(state, move, { record: false });
    const score = -negamax(child, depth - 1, -beta, -alpha, ply + 1, ctx);
    if (score > best) best = score;
    if (score > alpha) alpha = score;
    if (alpha >= beta) break;
    if (ctx.timeout) break;
  }
  return best;
}

/**
 * Pick a move for the side to move.
 * @param {object} state chess.js game state
 * @param {'easy'|'medium'|'hard'|'hint'} level
 */
export function chooseMove(state, level = 'medium') {
  const cfg = LEVELS[level] || LEVELS.medium;
  let rootMoves = legalMoves(state);
  if (!rootMoves.length) return null;
  if (rootMoves.length === 1) return rootMoves[0];

  // Easy: no search at all, just a legal move at random.
  if (cfg.random) return rootMoves[Math.floor(Math.random() * rootMoves.length)];

  orderMoves(rootMoves);

  const ctx = {
    nodes: 0,
    deadline: Date.now() + cfg.timeMs,
    timeout: false,
    quiescence: cfg.quiescence,
  };

  let ranked = rootMoves.map((move) => ({ move, score: 0 }));

  for (let depth = 1; depth <= cfg.depth; depth++) {
    const results = [];
    let alpha = -Infinity;

    for (const move of rootMoves) {
      const child = applyMove(state, move, { record: false });
      const score = -negamax(child, depth - 1, -Infinity, -alpha, 1, ctx);
      results.push({ move, score });
      if (score > alpha) alpha = score;
      if (ctx.timeout) break;
    }

    if (results.length === rootMoves.length) {
      results.sort((a, b) => b.score - a.score);
      ranked = results;
      rootMoves = results.map((r) => r.move);
      if (Math.abs(ranked[0].score) >= MATE - 100) break;
    }

    if (ctx.timeout || depth >= cfg.depth) break;
  }

  const best = ranked[0];
  if (cfg.noise > 0) {
    const pool = ranked.filter((entry) => entry.score >= best.score - cfg.noise);
    return pool[Math.floor(Math.random() * pool.length)].move;
  }
  return best.move;
}
