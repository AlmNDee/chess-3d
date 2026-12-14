// Short algebraic notation for the move list. Kept apart from the 3D code so
// the rules test suite can check it without a browser.
import { FILES, legalMoves, squareName } from './chess.js';

export function moveToSan(before, move, status) {
  const suffix = status.over && status.reason === 'checkmate' ? '#' : status.check ? '+' : '';
  if (move.castle === 'K') return 'O-O' + suffix;
  if (move.castle === 'Q') return 'O-O-O' + suffix;

  const type = move.piece.type;
  const target = squareName(move.to.x, move.to.y);

  if (type === 'p') {
    const take = move.captured ? FILES[move.from.x] + 'x' : '';
    const promotion = move.promotion ? '=' + move.promotion.toUpperCase() : '';
    return `${take}${target}${promotion}${suffix}`;
  }

  // Another piece of the same kind may reach the same square: name the file,
  // or the rank when the file alone does not tell them apart.
  const rivals = legalMoves(before).filter(
    (m) =>
      m.piece.type === type &&
      m.piece.color === move.piece.color &&
      m.to.x === move.to.x &&
      m.to.y === move.to.y &&
      !(m.from.x === move.from.x && m.from.y === move.from.y),
  );
  const disambiguate = rivals.length
    ? rivals.some((m) => m.from.x === move.from.x)
      ? String(8 - move.from.y)
      : FILES[move.from.x]
    : '';

  return `${type.toUpperCase()}${disambiguate}${move.captured ? 'x' : ''}${target}${suffix}`;
}
