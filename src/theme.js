// Board colour presets and piece finishes. The room itself lives in
// scene3d.js; this module only paints the tiles, the frame and the pieces.

import * as THREE from 'three';

export const BOARD_THEMES = {
  wood: {
    label: 'Wood Study',
    light: '#e4d6bd',
    dark: '#6d5747',
    frame: 0x2b2019,
    trim: 0x9a743c,
  },
  marble: {
    label: 'Marble Hall',
    light: '#f4f2ec',
    dark: '#2c3138',
    frame: 0x9aa0a8,
    trim: 0xc9ccd2,
  },
  neon: {
    label: 'Neon Arcade',
    light: '#35e0c4',
    dark: '#141a33',
    frame: 0x0a0d1c,
    trim: 0x8b6bff,
  },
  space: {
    label: 'Space',
    light: '#e4d6bd',
    dark: '#4c4a63',
    frame: 0x23202c,
    trim: 0x9a743c,
  },
};

export const PIECE_STYLES = {
  classic: {
    label: 'Classic',
    white: { color: 0xf4eee2, metalness: 0.04, roughness: 0.42 },
    black: { color: 0x23242c, metalness: 0.35, roughness: 0.34 },
  },
  modern: {
    label: 'Modern',
    white: { color: 0xffffff, metalness: 0.42, roughness: 0.16 },
    black: { color: 0x0e1016, metalness: 0.68, roughness: 0.18 },
  },
};

/**
 * Paint the board. The square colours come from the player's pickers, while the
 * frame and inlay follow the active theme.
 */
export function applyBoardTheme(materials, themeName, lightHex, darkHex) {
  const theme = BOARD_THEMES[themeName] || BOARD_THEMES.wood;
  if (!materials) return theme;
  materials.light.color.set(lightHex || theme.light);
  materials.dark.color.set(darkHex || theme.dark);
  materials.frame.color.setHex(theme.frame);
  materials.trim.color.setHex(theme.trim);
  return theme;
}

export function applyPieceStyle(materials, name) {
  const style = PIECE_STYLES[name] || PIECE_STYLES.classic;
  if (materials && materials.white) {
    materials.white.color.setHex(style.white.color);
    materials.white.metalness = style.white.metalness;
    materials.white.roughness = style.white.roughness;
    materials.black.color.setHex(style.black.color);
    materials.black.metalness = style.black.metalness;
    materials.black.roughness = style.black.roughness;
    materials.white.needsUpdate = true;
    materials.black.needsUpdate = true;
  }
  return style;
}
