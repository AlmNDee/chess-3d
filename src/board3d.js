// Original work by DaGoatt (chess3d), 2026. Please do not copy.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const BOARD_SIZE = 8;

const LIGHT_SQUARE = 0xe4d6bd;
const DARK_SQUARE = 0x6d5747;

export function squareToWorld(sq, out = new THREE.Vector3()) {
  return out.set(sq.x - 3.5, 0, sq.y - 3.5);
}

export function worldToSquare(v) {
  const x = Math.floor(v.x + 4);
  const y = Math.floor(v.z + 4);
  if (x < 0 || x > 7 || y < 0 || y > 7) return null;
  return { x, y };
}

function labelSprite(text, color = '#d8bf92') {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = color;
  ctx.font = '600 74px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, size / 2, size / 2 + 4);
  const texture = new THREE.CanvasTexture(canvas);
  texture.anisotropy = 4;
  const material = new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false });
  const sprite = new THREE.Sprite(material);
  sprite.scale.setScalar(0.34);
  return sprite;
}

export function buildBoard(scene) {
  const group = new THREE.Group();
  scene.add(group);

  // Outer wooden frame.
  const frameMat = new THREE.MeshStandardMaterial({ color: 0x2b2019, roughness: 0.52, metalness: 0.32 });
  const frame = new THREE.Mesh(new THREE.BoxGeometry(8.9, 0.36, 8.9), frameMat);
  // Sit the frame's top face just below the tiles: exactly coplanar surfaces
  // z-fight into a speckled band across the board. The bottom rests on the
  // table top at y = -0.46.
  frame.position.y = -0.28;
  frame.receiveShadow = true;
  frame.castShadow = true;
  group.add(frame);

  // Gold inlay line around the play area.
  const goldMat = new THREE.MeshStandardMaterial({ color: 0x9a743c, roughness: 0.3, metalness: 0.9 });
  const trimLen = 8.16;
  const trimParts = [];
  for (let i = 0; i < 4; i++) {
    const vertical = i % 2 === 0;
    const sign = i < 2 ? 1 : -1;
    const geo = vertical
      ? new THREE.BoxGeometry(0.035, 0.02, trimLen)
      : new THREE.BoxGeometry(trimLen, 0.02, 0.035);
    // Tucked inside the frame so the inlay does not rise above the board.
    geo.translate(vertical ? sign * 4.36 : 0, -0.04, vertical ? 0 : sign * 4.36);
    trimParts.push(geo);
  }
  const trim = new THREE.Mesh(mergeGeometries(trimParts, false), goldMat);
  for (const geo of trimParts) geo.dispose();
  trim.receiveShadow = true;
  group.add(trim);

  // Squares. The tiles never move, so the light ones are merged into a single
  // mesh and the dark ones into another: two draws for the whole board instead
  // of sixty-four.
  const tileGeo = new THREE.BoxGeometry(0.985, 0.2, 0.985);
  const lightMat = new THREE.MeshStandardMaterial({ color: LIGHT_SQUARE, roughness: 0.62, metalness: 0.06 });
  const darkMat = new THREE.MeshStandardMaterial({ color: DARK_SQUARE, roughness: 0.55, metalness: 0.1 });

  const lightParts = [];
  const darkParts = [];
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      const geo = tileGeo.clone();
      geo.translate(x - 3.5, -0.1, y - 3.5);
      ((x + y) % 2 === 0 ? lightParts : darkParts).push(geo);
    }
  }
  tileGeo.dispose();
  const lightTiles = new THREE.Mesh(mergeGeometries(lightParts, false), lightMat);
  const darkTiles = new THREE.Mesh(mergeGeometries(darkParts, false), darkMat);
  for (const geo of [...lightParts, ...darkParts]) geo.dispose();
  lightTiles.receiveShadow = true;
  darkTiles.receiveShadow = true;
  group.add(lightTiles, darkTiles);

  // Coordinates on the frame.
  const files = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
  for (let i = 0; i < 8; i++) {
    const file = labelSprite(files[i]);
    file.position.set(i - 3.5, -0.09, 4.22);
    group.add(file);
    const rank = labelSprite(String(8 - i));
    rank.scale.setScalar(0.3);
    file.scale.setScalar(0.3);
    rank.position.set(-4.22, -0.09, i - 3.5);
    group.add(rank);
  }

  // The floor and the table come from scene3d.js; the board rests on the
  // table top with its underside at y = -0.46.
  return {
    group,
    materials: { light: lightMat, dark: darkMat, frame: frameMat, trim: goldMat },
  };
}

function outlineGeometry(size = 0.92, thickness = 0.075) {
  const h = size / 2;
  const shape = new THREE.Shape();
  shape.moveTo(-h, -h);
  shape.lineTo(h, -h);
  shape.lineTo(h, h);
  shape.lineTo(-h, h);
  shape.closePath();

  const inner = h - thickness;
  const hole = new THREE.Path();
  hole.moveTo(-inner, -inner);
  hole.lineTo(-inner, inner);
  hole.lineTo(inner, inner);
  hole.lineTo(inner, -inner);
  hole.closePath();
  shape.holes.push(hole);

  const geo = new THREE.ShapeGeometry(shape);
  geo.rotateX(-Math.PI / 2);
  return geo;
}

function flat(geometry, color, opacity, y) {
  const material = new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity,
    depthWrite: false,
    toneMapped: false,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.rotation.x = 0;
  mesh.position.y = y;
  mesh.visible = false;
  mesh.renderOrder = 2;
  return mesh;
}

export function createMarkers(scene) {
  const group = new THREE.Group();
  scene.add(group);

  const lastFrom = flat(new THREE.PlaneGeometry(0.96, 0.96).rotateX(-Math.PI / 2), 0xffc46b, 0.26, 0.006);
  const lastTo = flat(new THREE.PlaneGeometry(0.96, 0.96).rotateX(-Math.PI / 2), 0xffc46b, 0.4, 0.006);
  const check = flat(new THREE.PlaneGeometry(0.96, 0.96).rotateX(-Math.PI / 2), 0xff4235, 0.4, 0.007);
  const select = flat(outlineGeometry(0.9, 0.07), 0xffd79a, 0.95, 0.012);
  const hover = flat(outlineGeometry(0.94, 0.05), 0xffffff, 0.28, 0.011);

  // Rings repeat every highlight as a shape, so the cue still reads without
  // colour: last move is a ring in both squares, check is a thick ring.
  const lastFromRing = flat(new THREE.RingGeometry(0.4, 0.46, 40).rotateX(-Math.PI / 2), 0xffd79a, 0.8, 0.009);
  const lastToRing = flat(new THREE.RingGeometry(0.34, 0.44, 40).rotateX(-Math.PI / 2), 0xfff0cf, 0.9, 0.01);
  const checkRing = flat(new THREE.RingGeometry(0.33, 0.46, 40).rotateX(-Math.PI / 2), 0xff8070, 0.95, 0.015);
  // A bright gold outline sits on the square the piece landed on, so the two
  // ends of the last move read at a glance (the from square is only tinted).
  const lastToOutline = flat(outlineGeometry(0.86, 0.055), 0xffe2ae, 0.7, 0.011);

  // A hint is cool blue, so it never reads as the gold last move.
  const hintFrom = flat(outlineGeometry(0.9, 0.07), 0x8fd8ff, 0.95, 0.012);
  const hintTo = flat(new THREE.RingGeometry(0.3, 0.44, 40).rotateX(-Math.PI / 2), 0x8fd8ff, 0.95, 0.014);

  const dotGeo = new THREE.CircleGeometry(0.14, 28).rotateX(-Math.PI / 2);
  // A thin dark ring around the dot and around the capture ring. The board is
  // warm and bright, so a plain cream dot blended into the light squares.
  const dotEdgeGeo = new THREE.RingGeometry(0.142, 0.2, 36).rotateX(-Math.PI / 2);
  const ringGeo = new THREE.RingGeometry(0.3, 0.44, 36).rotateX(-Math.PI / 2);
  const ringEdgeOuterGeo = new THREE.RingGeometry(0.442, 0.5, 40).rotateX(-Math.PI / 2);
  const ringEdgeInnerGeo = new THREE.RingGeometry(0.245, 0.298, 40).rotateX(-Math.PI / 2);
  const EDGE_COLOR = 0x2a1c12;

  group.add(
    lastFrom,
    lastTo,
    check,
    select,
    hover,
    lastFromRing,
    lastToRing,
    checkRing,
    lastToOutline,
    hintFrom,
    hintTo,
  );

  const moveMarkers = [];

  const clearMoves = () => {
    for (const m of moveMarkers) {
      group.remove(m);
      m.geometry.dispose();
      m.material.dispose();
    }
    moveMarkers.length = 0;
  };

  const api = {
    group,
    clearMoves,
    clearAll() {
      clearMoves();
      lastFrom.visible = false;
      lastTo.visible = false;
      check.visible = false;
      select.visible = false;
      lastFromRing.visible = false;
      lastToRing.visible = false;
      checkRing.visible = false;
      lastToOutline.visible = false;
      hintFrom.visible = false;
      hintTo.visible = false;
    },
    setHint(from, to) {
      hintFrom.position.set(from.x - 3.5, 0.012, from.y - 3.5);
      hintFrom.visible = true;
      hintTo.position.set(to.x - 3.5, 0.014, to.y - 3.5);
      hintTo.visible = true;
    },
    clearHint() {
      hintFrom.visible = false;
      hintTo.visible = false;
    },
    setLastMove(from, to) {
      lastFrom.position.set(from.x - 3.5, 0.006, from.y - 3.5);
      lastFrom.visible = true;
      lastTo.position.set(to.x - 3.5, 0.006, to.y - 3.5);
      lastTo.visible = true;
      lastFromRing.position.set(from.x - 3.5, 0.009, from.y - 3.5);
      lastFromRing.visible = true;
      lastToRing.position.set(to.x - 3.5, 0.01, to.y - 3.5);
      lastToRing.visible = true;
      lastToOutline.position.set(to.x - 3.5, 0.011, to.y - 3.5);
      lastToOutline.visible = true;
    },
    clearLastMove() {
      lastFrom.visible = false;
      lastTo.visible = false;
      lastFromRing.visible = false;
      lastToRing.visible = false;
      lastToOutline.visible = false;
    },
    setCheck(sq) {
      if (!sq) {
        check.visible = false;
        checkRing.visible = false;
        return;
      }
      check.position.set(sq.x - 3.5, 0.007, sq.y - 3.5);
      check.visible = true;
      checkRing.position.set(sq.x - 3.5, 0.015, sq.y - 3.5);
      checkRing.visible = true;
    },
    setSelect(sq) {
      if (!sq) {
        select.visible = false;
        return;
      }
      select.position.set(sq.x - 3.5, 0.012, sq.y - 3.5);
      select.visible = true;
    },
    setHover(sq) {
      if (!sq) {
        hover.visible = false;
        return;
      }
      hover.position.set(sq.x - 3.5, 0.011, sq.y - 3.5);
      hover.visible = true;
    },
    showMoves(moves) {
      clearMoves();
      const addMarker = (geometry, color, opacity, x, z, y, order) => {
        const mesh = new THREE.Mesh(
          geometry.clone(),
          new THREE.MeshBasicMaterial({
            color,
            transparent: true,
            opacity,
            depthWrite: false,
            toneMapped: false,
          }),
        );
        mesh.position.set(x, y, z);
        mesh.renderOrder = order;
        group.add(mesh);
        moveMarkers.push(mesh);
      };
      for (const m of moves) {
        const isCapture = !!m.captured;
        const x = m.to.x - 3.5;
        const z = m.to.y - 3.5;
        if (isCapture) {
          addMarker(ringGeo, 0xff8a63, 0.9, x, z, 0.014, 3);
          addMarker(ringEdgeOuterGeo, EDGE_COLOR, 0.6, x, z, 0.014, 4);
          addMarker(ringEdgeInnerGeo, EDGE_COLOR, 0.6, x, z, 0.014, 4);
        } else {
          addMarker(dotGeo, 0xffe0b0, 0.75, x, z, 0.013, 3);
          addMarker(dotEdgeGeo, EDGE_COLOR, 0.55, x, z, 0.013, 4);
        }
      }
    },
  };

  return api;
}
