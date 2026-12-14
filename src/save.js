// Several saved games in localStorage, so the menu can offer a resume list.
// Each game gets its own entry, and the newest eight are kept.
const KEY = 'chess3d:saves:v2';
const LEGACY = 'chess3d:save:v1'; // one-game store from before the list
const MAX_SAVES = 8;

function isGame(entry) {
  return !!(entry && entry.state && Array.isArray(entry.state.board));
}

export function newSaveId() {
  return `g${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}

function readRaw() {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return [];
    const list = JSON.parse(raw);
    return Array.isArray(list) ? list.filter(isGame) : [];
  } catch (error) {
    return [];
  }
}

function writeRaw(list) {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(list.slice(0, MAX_SAVES)));
  } catch (error) {
    /* storage may be unavailable or full */
  }
}

/** Move the old single save into the list the first time it is needed. */
function withLegacy(list) {
  if (list.length) return list;
  try {
    const raw = window.localStorage.getItem(LEGACY);
    if (!raw) return list;
    const old = JSON.parse(raw);
    if (!isGame(old)) return list;
    const entry = {
      id: newSaveId(),
      savedAt: old.savedAt || Date.now(),
      state: old.state,
      clocks: old.clocks || null,
      timeControl: old.timeControl || null,
      aiLevel: old.aiLevel || null,
      playerColor: old.playerColor || 'w',
      menuMode: old.menuMode || 'pvp',
      menuSide: old.menuSide || 'w',
      menuTime: old.menuTime || 'none',
    };
    window.localStorage.removeItem(LEGACY);
    writeRaw([entry]);
    return [entry];
  } catch (error) {
    return list;
  }
}

/** Every saved game, newest first. */
export function listSaves() {
  return withLegacy(readRaw()).sort((a, b) => (b.savedAt || 0) - (a.savedAt || 0));
}

export function getSave(id) {
  return listSaves().find((entry) => entry.id === id) || null;
}

/** Save one game under its id. A new id starts a new entry in the list. */
export function putSave(id, data) {
  const entry = { id, savedAt: Date.now(), ...data };
  const rest = listSaves().filter((item) => item.id !== id);
  writeRaw([entry, ...rest]);
  return entry;
}

export function deleteSave(id) {
  writeRaw(listSaves().filter((entry) => entry.id !== id));
}

export function clearSaves() {
  writeRaw([]);
}
