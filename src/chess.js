// Original work by DaGoatt (chess3d), 2026. Please do not copy.
// A compact, complete chess rules engine.
// Squares are { x, y } with x = 0..7 (file a..h) and y = 0..7 (rank 8..1),
// so y = 0 is black's back rank and y = 7 is white's back rank.

export const WHITE = 'w';
export const BLACK = 'b';
export const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];

const KNIGHT_OFFSETS = [
  [1, 2], [2, 1], [2, -1], [1, -2],
  [-1, -2], [-2, -1], [-2, 1], [-1, 2],
];
const KING_OFFSETS = [
  [1, 0], [1, 1], [0, 1], [-1, 1],
  [-1, 0], [-1, -1], [0, -1], [1, -1],
];
const DIAGONALS = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
const ORTHOGONALS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

let nextPieceId = 1;

function makePiece(type, color) {
  return { id: nextPieceId++, type, color };
}

/**
 * Keep new pieces clear of ids that a restored game already uses. Without this
 * a promotion after loading a save could reuse an id and move the wrong piece.
 */
export function reservePieceIds(highestId) {
  const id = Number(highestId);
  if (Number.isFinite(id) && id >= nextPieceId) nextPieceId = Math.floor(id) + 1;
}

export function inBounds(x, y) {
  return x >= 0 && x < 8 && y >= 0 && y < 8;
}

export function opposite(color) {
  return color === WHITE ? BLACK : WHITE;
}

export function squareName(x, y) {
  return FILES[x] + (8 - y);
}

export function createInitialState() {
  const board = Array.from({ length: 8 }, () => new Array(8).fill(null));
  const back = ['r', 'n', 'b', 'q', 'k', 'b', 'n', 'r'];
  for (let x = 0; x < 8; x++) {
    board[0][x] = makePiece(back[x], BLACK);
    board[1][x] = makePiece('p', BLACK);
    board[6][x] = makePiece('p', WHITE);
    board[7][x] = makePiece(back[x], WHITE);
  }
  const state = {
    board,
    turn: WHITE,
    castling: { wK: true, wQ: true, bK: true, bQ: true },
    ep: null,
    halfmove: 0,
    fullmove: 1,
    history: [],
    lastMove: null,
    keys: [],
  };
  state.keys = [positionKey(state)];
  return state;
}

/**
 * A key that identifies the position for repetition: piece placement, side to
 * move, castling rights and a usable en passant square.
 */
export function positionKey(state) {
  let placement = '';
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      const p = state.board[y][x];
      placement += p ? (p.color === WHITE ? p.type.toUpperCase() : p.type) : '.';
    }
  }

  const c = state.castling;
  const rights = `${c.wK ? 'K' : ''}${c.wQ ? 'Q' : ''}${c.bK ? 'k' : ''}${c.bQ ? 'q' : ''}`;

  // The en passant square only separates positions when a capture is actually
  // available to the side to move, as the FIDE rule describes.
  let ep = '-';
  if (state.ep) {
    const pawnRow = state.ep.y + (state.turn === WHITE ? 1 : -1);
    for (const dx of [-1, 1]) {
      const px = state.ep.x + dx;
      if (!inBounds(px, pawnRow)) continue;
      const p = state.board[pawnRow][px];
      if (p && p.type === 'p' && p.color === state.turn) {
        ep = squareName(state.ep.x, state.ep.y);
        break;
      }
    }
  }

  return `${placement}|${state.turn}|${rights || '-'}|${ep}`;
}

export function cloneState(s) {
  return {
    board: s.board.map((row) => row.slice()),
    turn: s.turn,
    castling: { ...s.castling },
    ep: s.ep ? { ...s.ep } : null,
    halfmove: s.halfmove,
    fullmove: s.fullmove,
    history: s.history.slice(),
    lastMove: s.lastMove,
    keys: (s.keys || []).slice(),
  };
}

export function findKing(board, color) {
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      const p = board[y][x];
      if (p && p.type === 'k' && p.color === color) return { x, y };
    }
  }
  return null;
}

export function isAttacked(board, x, y, byColor) {
  // Pawns: a white pawn on (px, py) attacks (px ± 1, py - 1).
  const pawnRow = y + (byColor === WHITE ? 1 : -1);
  for (const dx of [-1, 1]) {
    const px = x + dx;
    if (inBounds(px, pawnRow)) {
      const p = board[pawnRow][px];
      if (p && p.color === byColor && p.type === 'p') return true;
    }
  }

  for (const [dx, dy] of KNIGHT_OFFSETS) {
    const nx = x + dx;
    const ny = y + dy;
    if (!inBounds(nx, ny)) continue;
    const p = board[ny][nx];
    if (p && p.color === byColor && p.type === 'n') return true;
  }

  for (const [dx, dy] of KING_OFFSETS) {
    const nx = x + dx;
    const ny = y + dy;
    if (!inBounds(nx, ny)) continue;
    const p = board[ny][nx];
    if (p && p.color === byColor && p.type === 'k') return true;
  }

  const slide = (dirs, types) => {
    for (const [dx, dy] of dirs) {
      let nx = x + dx;
      let ny = y + dy;
      while (inBounds(nx, ny)) {
        const p = board[ny][nx];
        if (p) {
          if (p.color === byColor && types.includes(p.type)) return true;
          break;
        }
        nx += dx;
        ny += dy;
      }
    }
    return false;
  };

  if (slide(ORTHOGONALS, ['r', 'q'])) return true;
  if (slide(DIAGONALS, ['b', 'q'])) return true;
  return false;
}

export function inCheck(state, color = state.turn) {
  const king = findKing(state.board, color);
  if (!king) return false;
  return isAttacked(state.board, king.x, king.y, opposite(color));
}

export function pseudoMoves(state, color = state.turn) {
  const board = state.board;
  const moves = [];

  const push = (from, to, extra = {}) => {
    const piece = board[from.y][from.x];
    const captured = extra.captured !== undefined ? extra.captured : board[to.y][to.x];
    moves.push({
      from,
      to,
      piece,
      captured: captured || null,
      capturedSquare: extra.capturedSquare || null,
      promotion: extra.promotion || null,
      castle: extra.castle || null,
      isDouble: !!extra.isDouble,
      isEnPassant: !!extra.isEnPassant,
    });
  };

  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      const piece = board[y][x];
      if (!piece || piece.color !== color) continue;
      const from = { x, y };

      if (piece.type === 'p') {
        const dir = color === WHITE ? -1 : 1;
        const startRow = color === WHITE ? 6 : 1;
        const promoRow = color === WHITE ? 0 : 7;
        const addPawn = (to, extra = {}) => {
          if (to.y === promoRow) {
            for (const promotion of ['q', 'r', 'b', 'n']) push(from, to, { ...extra, promotion });
          } else {
            push(from, to, extra);
          }
        };

        const one = { x, y: y + dir };
        if (inBounds(one.x, one.y) && !board[one.y][one.x]) {
          addPawn(one);
          const two = { x, y: y + dir * 2 };
          if (y === startRow && !board[two.y][two.x]) push(from, two, { isDouble: true });
        }

        for (const dx of [-1, 1]) {
          const tx = x + dx;
          const ty = y + dir;
          if (!inBounds(tx, ty)) continue;
          const target = board[ty][tx];
          const to = { x: tx, y: ty };
          if (target && target.color !== color) addPawn(to);
          else if (!target && state.ep && state.ep.x === tx && state.ep.y === ty) {
            push(from, to, {
              captured: board[y][tx],
              capturedSquare: { x: tx, y },
              isEnPassant: true,
            });
          }
        }
        continue;
      }

      if (piece.type === 'n') {
        for (const [dx, dy] of KNIGHT_OFFSETS) {
          const tx = x + dx;
          const ty = y + dy;
          if (!inBounds(tx, ty)) continue;
          const target = board[ty][tx];
          if (target && target.color === color) continue;
          push(from, { x: tx, y: ty });
        }
        continue;
      }

      if (piece.type === 'k') {
        for (const [dx, dy] of KING_OFFSETS) {
          const tx = x + dx;
          const ty = y + dy;
          if (!inBounds(tx, ty)) continue;
          const target = board[ty][tx];
          if (target && target.color === color) continue;
          push(from, { x: tx, y: ty });
        }

        const homeRow = color === WHITE ? 7 : 0;
        if (y === homeRow && x === 4) {
          const opp = opposite(color);
          const rights =
            color === WHITE
              ? { k: state.castling.wK, q: state.castling.wQ }
              : { k: state.castling.bK, q: state.castling.bQ };
          const kingSafe = !isAttacked(board, 4, homeRow, opp);

          if (
            rights.k &&
            kingSafe &&
            !board[homeRow][5] &&
            !board[homeRow][6] &&
            !isAttacked(board, 5, homeRow, opp) &&
            !isAttacked(board, 6, homeRow, opp)
          ) {
            const rook = board[homeRow][7];
            if (rook && rook.type === 'r' && rook.color === color) {
              push({ x: 4, y: homeRow }, { x: 6, y: homeRow }, { castle: 'K' });
            }
          }

          if (
            rights.q &&
            kingSafe &&
            !board[homeRow][3] &&
            !board[homeRow][2] &&
            !board[homeRow][1] &&
            !isAttacked(board, 3, homeRow, opp) &&
            !isAttacked(board, 2, homeRow, opp)
          ) {
            const rook = board[homeRow][0];
            if (rook && rook.type === 'r' && rook.color === color) {
              push({ x: 4, y: homeRow }, { x: 2, y: homeRow }, { castle: 'Q' });
            }
          }
        }
        continue;
      }

      const dirs =
        piece.type === 'b' ? DIAGONALS : piece.type === 'r' ? ORTHOGONALS : [...DIAGONALS, ...ORTHOGONALS];

      for (const [dx, dy] of dirs) {
        let tx = x + dx;
        let ty = y + dy;
        while (inBounds(tx, ty)) {
          const target = board[ty][tx];
          if (target) {
            if (target.color !== color) push(from, { x: tx, y: ty });
            break;
          }
          push(from, { x: tx, y: ty });
          tx += dx;
          ty += dy;
        }
      }
    }
  }

  return moves;
}

export function applyMove(state, move, opts = {}) {
  const record = opts.record !== false;
  const next = cloneState(state);
  const board = next.board;
  const piece = board[move.from.y][move.from.x];

  if (move.isEnPassant && move.capturedSquare) {
    board[move.capturedSquare.y][move.capturedSquare.x] = null;
  } else if (move.captured) {
    board[move.to.y][move.to.x] = null;
  }

  board[move.from.y][move.from.x] = null;
  board[move.to.y][move.to.x] = move.promotion ? makePiece(move.promotion, piece.color) : piece;

  if (move.castle === 'K') {
    const rook = board[move.to.y][7];
    board[move.to.y][7] = null;
    board[move.to.y][5] = rook;
  } else if (move.castle === 'Q') {
    const rook = board[move.to.y][0];
    board[move.to.y][0] = null;
    board[move.to.y][3] = rook;
  }

  if (piece.type === 'k') {
    if (piece.color === WHITE) {
      next.castling.wK = false;
      next.castling.wQ = false;
    } else {
      next.castling.bK = false;
      next.castling.bQ = false;
    }
  }

  if (piece.type === 'r') {
    if (move.from.x === 0 && move.from.y === 7) next.castling.wQ = false;
    if (move.from.x === 7 && move.from.y === 7) next.castling.wK = false;
    if (move.from.x === 0 && move.from.y === 0) next.castling.bQ = false;
    if (move.from.x === 7 && move.from.y === 0) next.castling.bK = false;
  }

  if (move.captured && move.captured.type === 'r') {
    const capSq = move.capturedSquare || move.to;
    if (capSq.x === 0 && capSq.y === 7) next.castling.wQ = false;
    if (capSq.x === 7 && capSq.y === 7) next.castling.wK = false;
    if (capSq.x === 0 && capSq.y === 0) next.castling.bQ = false;
    if (capSq.x === 7 && capSq.y === 0) next.castling.bK = false;
  }

  next.ep = move.isDouble
    ? { x: (move.from.x + move.to.x) / 2, y: (move.from.y + move.to.y) / 2 }
    : null;
  next.halfmove = move.captured || piece.type === 'p' ? 0 : next.halfmove + 1;
  if (state.turn === BLACK) next.fullmove += 1;
  next.turn = opposite(state.turn);
  next.lastMove = move;
  if (record) next.history = [...state.history, move];

  // Remember the position so repeat counts need no replay of the game.
  next.keys = [...(state.keys || []), positionKey(next)];

  return next;
}

export function legalMoves(state, color = state.turn, from = null) {
  const opp = opposite(color);
  const out = [];
  for (const move of pseudoMoves(state, color)) {
    if (from && (move.from.x !== from.x || move.from.y !== from.y)) continue;
    const next = applyMove(state, move, { record: false });
    const king = findKing(next.board, color);
    if (king && isAttacked(next.board, king.x, king.y, opp)) continue;
    out.push(move);
  }
  return out;
}

function hasInsufficientMaterial(board) {
  const others = [];
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      const p = board[y][x];
      if (!p || p.type === 'k') continue;
      others.push({ type: p.type, color: p.color, squareColor: (x + y) % 2 });
    }
  }

  if (others.length === 0) return true; // bare kings
  if (others.length === 1) return others[0].type === 'b' || others[0].type === 'n'; // K+minor vs K
  if (
    others.length === 2 &&
    others[0].type === 'b' &&
    others[1].type === 'b' &&
    others[0].color !== others[1].color &&
    others[0].squareColor === others[1].squareColor
  ) {
    return true; // bishops on the same colour square can never mate
  }
  return false;
}

export function gameStatus(state) {
  const check = inCheck(state, state.turn);
  const moves = legalMoves(state);
  if (moves.length === 0) {
    return {
      over: true,
      check,
      winner: check ? opposite(state.turn) : null,
      reason: check ? 'checkmate' : 'stalemate',
    };
  }
  if (state.halfmove >= 100) {
    return { over: true, check, winner: null, reason: 'fifty-move rule' };
  }

  const key = positionKey(state);
  const repeats = (state.keys || []).filter((k) => k === key).length;
  if (repeats >= 3) {
    return { over: true, check, winner: null, reason: 'threefold repetition' };
  }
  if (hasInsufficientMaterial(state.board)) {
    return { over: true, check, winner: null, reason: 'insufficient material' };
  }
  return { over: false, check, winner: null, reason: null };
}
