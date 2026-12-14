// A small picture of the final board and the result. The player can share it
// to another app on a phone, or download it on a desktop.
const GLYPH = { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' };

const WIDTH = 1080;
const HEIGHT = 1350;
const BOARD = 820;
const BOARD_TOP = 210;
const LIGHT = '#e4d6bd';
const DARK = '#6d5747';
const SERIF = '"Iowan Old Style", "Palatino Linotype", Palatino, Georgia, serif';
const SYMBOL = '"Noto Sans Symbols 2", "Segoe UI Symbol", "Apple Symbols", "DejaVu Sans", serif';

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function formatDate(date) {
  try {
    return date.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
  } catch (error) {
    return '';
  }
}

/**
 * Draw the card. The board is drawn from White's side, with the pieces at the
 * final position of the game.
 *
 * @param {{board: Array, title: string, detail: string, moves?: number, date?: Date}} input
 * @returns {HTMLCanvasElement}
 */
export function drawShareCard({ board, title, detail, moves = 0, date = new Date() }) {
  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const ctx = canvas.getContext('2d');

  const bg = ctx.createLinearGradient(0, 0, 0, HEIGHT);
  bg.addColorStop(0, '#1d130c');
  bg.addColorStop(0.55, '#120c08');
  bg.addColorStop(1, '#080604');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  const glow = ctx.createRadialGradient(WIDTH / 2, 560, 80, WIDTH / 2, 560, 680);
  glow.addColorStop(0, 'rgba(226, 189, 126, 0.16)');
  glow.addColorStop(1, 'rgba(226, 189, 126, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  ctx.textAlign = 'center';
  ctx.fillStyle = '#f0d9a8';
  ctx.font = `600 52px ${SERIF}`;
  ctx.fillText('CHESS 3D', WIDTH / 2, 108);
  ctx.fillStyle = 'rgba(226, 189, 126, 0.6)';
  ctx.font = `500 22px ${SERIF}`;
  ctx.fillText('by DaGoatt', WIDTH / 2, 150);

  const x0 = (WIDTH - BOARD) / 2;
  const y0 = BOARD_TOP;
  const sq = BOARD / 8;

  ctx.save();
  roundRect(ctx, x0 - 16, y0 - 16, BOARD + 32, BOARD + 32, 28);
  ctx.fillStyle = 'rgba(226, 189, 126, 0.10)';
  ctx.fill();
  roundRect(ctx, x0, y0, BOARD, BOARD, 12);
  ctx.clip();

  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      ctx.fillStyle = (x + y) % 2 === 0 ? LIGHT : DARK;
      ctx.fillRect(x0 + x * sq, y0 + y * sq, sq, sq);
    }
  }

  ctx.font = `600 ${Math.round(sq * 0.76)}px ${SYMBOL}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      const piece = board[y] && board[y][x];
      if (!piece) continue;
      const glyph = GLYPH[piece.type];
      if (!glyph) continue;
      const cx = x0 + x * sq + sq / 2;
      const cy = y0 + y * sq + sq / 2 + 4;
      const white = piece.color === 'w';
      ctx.lineWidth = sq * 0.055;
      ctx.strokeStyle = white ? 'rgba(28, 18, 10, 0.8)' : 'rgba(255, 247, 232, 0.75)';
      ctx.strokeText(glyph, cx, cy);
      ctx.fillStyle = white ? '#fbf3e2' : '#1a1109';
      ctx.fillText(glyph, cx, cy);
    }
  }
  ctx.restore();

  roundRect(ctx, x0, y0, BOARD, BOARD, 12);
  ctx.strokeStyle = 'rgba(226, 189, 126, 0.5)';
  ctx.lineWidth = 3;
  ctx.stroke();

  const resultY = y0 + BOARD + 122;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#f5ecdb';
  ctx.font = `700 70px ${SERIF}`;
  ctx.fillText(title, WIDTH / 2, resultY);

  ctx.fillStyle = 'rgba(226, 189, 126, 0.9)';
  ctx.font = `500 34px ${SERIF}`;
  ctx.fillText(detail, WIDTH / 2, resultY + 56);

  const parts = [];
  if (moves > 0) parts.push(`${moves} move${moves === 1 ? '' : 's'}`);
  const day = formatDate(date);
  if (day) parts.push(day);
  ctx.fillStyle = 'rgba(226, 189, 126, 0.55)';
  ctx.font = `500 24px ${SERIF}`;
  ctx.fillText(parts.join('  ·  '), WIDTH / 2, resultY + 112);

  return canvas;
}

function download(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

/**
 * Hand the picture to another app, or download it where sharing is not
 * available (most desktops).
 *
 * @returns {Promise<'shared'|'saved'|'cancelled'>}
 */
export async function shareCard(canvas, filename, text = '') {
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('The picture could not be made.');
  const file = new File([blob], filename, { type: 'image/png' });

  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: 'Chess 3D', text });
      return 'shared';
    } catch (error) {
      if (error && error.name === 'AbortError') return 'cancelled';
      // Fall through to a download if the share sheet refuses the file.
    }
  }

  download(blob, filename);
  return 'saved';
}
