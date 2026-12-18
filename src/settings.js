// Player settings, kept in localStorage so the next visit starts the same way.
const KEY = 'chess3d:settings:v1';

const HEX = /^#[0-9a-f]{6}$/i;

export const DEFAULT_SETTINGS = {
  sound: true,
  soundVolume: 0.7,
  music: false,
  musicVolume: 0.35,
  theme: 'wood',
  lightSquare: '#e4d6bd',
  darkSquare: '#6d5747',
  pieceStyle: 'classic',
  autoRotate: true,
  // 'auto' fits the device: the light path on phones and weak machines.
  quality: 'auto',
  // 'auto' follows the device: low shadows on a phone, high on a desktop.
  shadows: 'auto',
  moveHints: true,
  lastMove: true,
  cameraSpeed: 1,
};

const THEMES = ['wood', 'marble', 'neon', 'space'];
const PIECES = ['classic', 'modern'];
const SHADOWS = ['auto', 'off', 'low', 'high'];
const QUALITY = ['auto', 'low', 'high'];

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function loadSettings() {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw);
    const values = { ...DEFAULT_SETTINGS, ...(parsed && typeof parsed === 'object' ? parsed : {}) };
    if (!THEMES.includes(values.theme)) values.theme = DEFAULT_SETTINGS.theme;
    if (!PIECES.includes(values.pieceStyle)) values.pieceStyle = DEFAULT_SETTINGS.pieceStyle;
    if (!SHADOWS.includes(values.shadows)) values.shadows = DEFAULT_SETTINGS.shadows;
    if (!QUALITY.includes(values.quality)) values.quality = DEFAULT_SETTINGS.quality;
    if (!HEX.test(values.lightSquare)) values.lightSquare = DEFAULT_SETTINGS.lightSquare;
    if (!HEX.test(values.darkSquare)) values.darkSquare = DEFAULT_SETTINGS.darkSquare;
    return values;
  } catch (error) {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(values) {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(values));
  } catch (error) {
    /* storage may be unavailable */
  }
}

export const settings = loadSettings();

export function updateSettings(patch) {
  Object.assign(settings, patch);
  settings.soundVolume = clamp(Number(settings.soundVolume) || 0, 0, 1);
  settings.musicVolume = clamp(Number(settings.musicVolume) || 0, 0, 1);
  settings.cameraSpeed = clamp(Number(settings.cameraSpeed) || 1, 0.3, 2);
  if (!THEMES.includes(settings.theme)) settings.theme = DEFAULT_SETTINGS.theme;
  if (!PIECES.includes(settings.pieceStyle)) settings.pieceStyle = DEFAULT_SETTINGS.pieceStyle;
  if (!SHADOWS.includes(settings.shadows)) settings.shadows = DEFAULT_SETTINGS.shadows;
  if (!QUALITY.includes(settings.quality)) settings.quality = DEFAULT_SETTINGS.quality;
  if (!HEX.test(settings.lightSquare)) settings.lightSquare = DEFAULT_SETTINGS.lightSquare;
  if (!HEX.test(settings.darkSquare)) settings.darkSquare = DEFAULT_SETTINGS.darkSquare;
  saveSettings(settings);
  return settings;
}
