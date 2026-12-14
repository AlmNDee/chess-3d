// A 16x16 pixel-art octopus, drawn once and animated in CSS (slide + float).
// Kept as a sprite grid so it stays crisp at any size with image-rendering.

const PALETTE = {
  '#': '#2a0000', // outline
  1: '#800000', // body (maroon)
  2: '#a63a3a', // highlight
  3: '#fdf6e3', // eye white
  4: '#1a0000', // pupil
};

const SPRITE = [
  '................',
  '.....######.....',
  '...##222222##...',
  '..#2211111122#..',
  '.#221111111122#.',
  '.#211111111112#.',
  '.#1133113311112#',
  '.#1134114311112#',
  '.#1111111111112#',
  '.#1111111111111#',
  '.#1111111111111#',
  '..#11111111111#.',
  '..#1#1#1#1#11#..',
  '..#1#1#1#1#11#..',
  '...#.#.#.#.#....',
  '................',
];

export function drawOctopus(canvas) {
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  canvas.width = SPRITE[0].length;
  canvas.height = SPRITE.length;
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  SPRITE.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const color = PALETTE[row[x]];
      if (!color) continue;
      ctx.fillStyle = color;
      ctx.fillRect(x, y, 1, 1);
    }
  });
}
