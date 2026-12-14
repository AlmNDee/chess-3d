// The first thing the page runs. It is small on purpose: the start menu is
// already in the HTML, so this file only makes it usable while the 3D game
// (three.js) is still downloading. The game itself loads in the background.
import { listSaves } from './save.js';

document.body.classList.add('menu-open');

// Show the Saved games key at once for a returning player, so the menu does not
// change a moment later when the game code arrives.
const savesKey = document.getElementById('savesKey');
const savesNote = document.getElementById('savesNote');
const saved = listSaves();
if (savesKey) {
  savesKey.hidden = saved.length === 0;
  if (saved.length > 0 && savesNote) {
    savesNote.textContent = `${saved.length} game${saved.length === 1 ? '' : 's'} to resume`;
  }
}

// A tap that lands before the game is ready is replayed on the same spot once
// it is, so the menu never feels dead.
let ready = false;
let pendingTap = null;

document.addEventListener(
  'click',
  (event) => {
    if (ready || !event.isTrusted) return;
    pendingTap = { x: event.clientX, y: event.clientY };
  },
  true,
);

function afterPaint(cb) {
  requestAnimationFrame(() => requestAnimationFrame(cb));
}

afterPaint(() => {
  import('./main.js')
    .then(() => {
      ready = true;
      const tap = pendingTap;
      pendingTap = null;
      if (!tap) return;
      const target = document.elementFromPoint(tap.x, tap.y);
      if (target) target.click();
    })
    .catch((error) => {
      console.error('The game did not load.', error);
    });
});
