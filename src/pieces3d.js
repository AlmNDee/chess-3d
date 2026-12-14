// Original work by DaGoatt (chess3d), 2026. Please do not copy.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Every piece is built from lathes / extrusions so there are no external assets.
// Geometry is cached by key and shared between all instances of a piece type.
//
// Proportions follow a real chess set — base diameter is nearly constant while
// the pieces stand in a strict height order:
//   pawn < rook < knight < bishop < queen < king

const geometryCache = new Map();

// Weak devices get lighter meshes and cheaper shaders. The flag is set once,
// before any piece is built, so every cached geometry below matches it.
let lowDetail = false;
const tag = () => (lowDetail ? '|low' : '');

function cached(key, factory) {
  const k = key + tag();
  if (!geometryCache.has(k)) geometryCache.set(k, factory());
  return geometryCache.get(k);
}

function lathe(key, profile, segments = 48) {
  const segs = lowDetail ? Math.min(segments, 28) : segments;
  return cached(key, () =>
    new THREE.LatheGeometry(
      profile.map(([x, y]) => new THREE.Vector2(x, y)),
      segs,
    ),
  );
}

/** A flat turned ring, used for the stacked mouldings on the base. */
function ring(key, radius, tube) {
  return cached(key, () =>
    lowDetail ? new THREE.TorusGeometry(radius, tube, 6, 36) : new THREE.TorusGeometry(radius, tube, 9, 64),
  );
}

/**
 * A band of small beads around a circle, like the beaded collars of a turned
 * chess set. All the beads of one band are merged into a single geometry, so a
 * band costs one draw call.
 */
function beadBand(key, radius, count, size) {
  return cached(key, () => {
    const beads = [];
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2;
      const bead = lowDetail ? new THREE.SphereGeometry(size, 6, 4) : new THREE.SphereGeometry(size, 10, 8);
      bead.translate(Math.sin(angle) * radius, 0, Math.cos(angle) * radius);
      beads.push(bead);
    }
    return mergeGeometries(beads, false);
  });
}

function addBeads(group, material, key, radius, count, size, y) {
  addMesh(group, beadBand(key, radius, count, size), material, { y });
}

/** Radius of the turned profile at one height, so bands can follow the wood. */
function profileRadius(profile, y) {
  for (let i = 1; i < profile.length; i++) {
    const [r0, y0] = profile[i - 1];
    const [r1, y1] = profile[i];
    if (y >= y0 && y <= y1 && y1 > y0) return r0 + ((r1 - r0) * (y - y0)) / (y1 - y0);
  }
  return null;
}

/**
 * A bead band seated in the surface: the bead centres sit just inside the
 * wood, so every bead overlaps the piece and none hangs in the air.
 */
function addBeadRing(group, material, key, profile, y, size, inset = 0.25) {
  const surface = profileRadius(profile, y);
  if (surface === null) return;
  const radius = Math.max(0.01, surface - size * inset);
  const count = Math.max(10, Math.round((Math.PI * 2 * radius) / (size * 2.2)));
  addBeads(group, material, key, radius, count, size, y);
}

/**
 * The foot every piece stands on: a wide lower ring, a narrow upper ring and a
 * beaded step between them. The beads rest on the crown of the lower ring, so
 * they read as a turned bead moulding with no gap under them.
 */
function addBaseMoulding(group, material, baseRadius) {
  const tube = baseRadius * 0.085;
  const lower = ring(`base.lower.${baseRadius}`, baseRadius * 0.99, tube);
  addMesh(group, lower, material, { y: baseRadius * 0.1, rx: Math.PI / 2 });

  const size = baseRadius * 0.072;
  const radius = baseRadius * 0.99 - size * 0.55;
  const y = baseRadius * 0.1 + tube * 0.7;
  const count = Math.max(12, Math.round((Math.PI * 2 * radius) / (size * 2.3)));
  addBeads(group, material, `beads.base.${baseRadius}`, radius, count, size, y);

  const upper = ring(`base.upper.${baseRadius}`, baseRadius * 0.87, baseRadius * 0.052);
  addMesh(group, upper, material, { y: baseRadius * 0.28, rx: Math.PI / 2 });
}

// The full finish uses the physical shader (clear coat and sheen). Weak
// devices get the plain standard shader instead: the same colours and gloss
// without the extra layers that cost the most pixels on a phone.
const physicalWhite = () =>
  new THREE.MeshPhysicalMaterial({
    color: 0xf4eee2,
    roughness: 0.42,
    metalness: 0.04,
    clearcoat: 0.45,
    clearcoatRoughness: 0.55,
    sheen: 0.35,
    sheenColor: new THREE.Color(0xfff3dd),
  });

const physicalBlack = () =>
  new THREE.MeshPhysicalMaterial({
    color: 0x23242c,
    roughness: 0.34,
    metalness: 0.35,
    clearcoat: 0.6,
    clearcoatRoughness: 0.35,
    sheen: 0.25,
    sheenColor: new THREE.Color(0x8fa6d8),
  });

const standardWhite = () => new THREE.MeshStandardMaterial({ color: 0xf4eee2, roughness: 0.42, metalness: 0.04 });
const standardBlack = () => new THREE.MeshStandardMaterial({ color: 0x23242c, roughness: 0.34, metalness: 0.35 });

export let whiteMaterial = physicalWhite();
export let blackMaterial = physicalBlack();

/** Call once at start-up, before the first piece is built. */
export function setPieceDetail(low) {
  const next = !!low;
  if (next === lowDetail) return;
  lowDetail = next;
  geometryCache.clear();
  const oldWhite = whiteMaterial;
  const oldBlack = blackMaterial;
  whiteMaterial = lowDetail ? standardWhite() : physicalWhite();
  blackMaterial = lowDetail ? standardBlack() : physicalBlack();
  // Keep whatever finish the player picked, minus the heavy layers.
  whiteMaterial.color.copy(oldWhite.color);
  whiteMaterial.metalness = oldWhite.metalness;
  whiteMaterial.roughness = oldWhite.roughness;
  blackMaterial.color.copy(oldBlack.color);
  blackMaterial.metalness = oldBlack.metalness;
  blackMaterial.roughness = oldBlack.roughness;
  oldWhite.dispose();
  oldBlack.dispose();
}

const PROFILES = {
  // height 0.62
  pawn: [
    [0.0, 0.0], [0.235, 0.0], [0.24, 0.03], [0.215, 0.055], [0.17, 0.08],
    [0.132, 0.115], [0.116, 0.16], [0.11, 0.215], [0.12, 0.265], [0.145, 0.3],
    [0.152, 0.33], [0.098, 0.362], [0.076, 0.39], [0.112, 0.425], [0.142, 0.468],
    [0.156, 0.515], [0.146, 0.56], [0.11, 0.592], [0.062, 0.61], [0.0, 0.62],
  ],
  // height 0.76
  rook: [
    [0.0, 0.0], [0.29, 0.0], [0.295, 0.035], [0.27, 0.065], [0.215, 0.093],
    [0.194, 0.132], [0.189, 0.3], [0.189, 0.45], [0.207, 0.49], [0.24, 0.522],
    [0.266, 0.558], [0.268, 0.612], [0.236, 0.632], [0.226, 0.652], [0.0, 0.658],
  ],
  // height 0.95
  bishop: [
    [0.0, 0.0], [0.285, 0.0], [0.29, 0.035], [0.265, 0.065], [0.21, 0.095],
    [0.155, 0.132], [0.132, 0.19], [0.128, 0.29], [0.14, 0.4], [0.175, 0.5],
    [0.19, 0.56], [0.165, 0.61], [0.125, 0.655], [0.11, 0.71], [0.135, 0.78],
    [0.115, 0.825], [0.075, 0.865], [0.038, 0.888], [0.0, 0.9],
  ],
  // height 1.01
  queen: [
    [0.0, 0.0], [0.305, 0.0], [0.31, 0.04], [0.285, 0.075], [0.23, 0.105],
    [0.17, 0.148], [0.145, 0.218], [0.14, 0.32], [0.155, 0.44], [0.19, 0.56],
    [0.225, 0.66], [0.255, 0.74], [0.268, 0.8], [0.243, 0.835], [0.183, 0.855],
    [0.108, 0.863], [0.0, 0.865],
  ],
  // height 1.17
  king: [
    [0.0, 0.0], [0.315, 0.0], [0.32, 0.04], [0.295, 0.075], [0.238, 0.108],
    [0.175, 0.152], [0.15, 0.225], [0.148, 0.33], [0.163, 0.45], [0.198, 0.57],
    [0.232, 0.68], [0.262, 0.78], [0.272, 0.855], [0.245, 0.895], [0.18, 0.925],
    [0.105, 0.94], [0.0, 0.948],
  ],
};

function addMesh(group, geometry, material, { y = 0, x = 0, z = 0, ry = 0, rx = 0, rz = 0 } = {}) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.rotation.set(rx, ry, rz);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  group.add(mesh);
  return mesh;
}

const pedestalProfile = [
  [0.0, 0.0], [0.29, 0.0], [0.295, 0.035], [0.265, 0.07], [0.22, 0.095], [0.0, 0.1],
];

function buildPawn(material) {
  const g = new THREE.Group();
  addMesh(g, lathe('pawn', PROFILES.pawn), material);
  addBaseMoulding(g, material, 0.235);
  addBeadRing(g, material, 'beads.pawn.neck', PROFILES.pawn, 0.318, 0.013);
  return g;
}

function buildRook(material) {
  const g = new THREE.Group();
  addMesh(g, lathe('rook', PROFILES.rook), material);

  const rim = cached('rook.rim', () => new THREE.CylinderGeometry(0.25, 0.25, 0.032, lowDetail ? 24 : 40));
  addMesh(g, rim, material, { y: 0.665 });

  const crenel = cached('rook.crenel', () => new THREE.BoxGeometry(0.118, 0.115, 0.118));
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    addMesh(g, crenel, material, {
      x: Math.sin(a) * 0.206,
      z: Math.cos(a) * 0.206,
      y: 0.706,
      ry: a,
    });
  }

  addBaseMoulding(g, material, 0.29);
  addBeadRing(g, material, 'beads.rook.rim', PROFILES.rook, 0.6, 0.015);
  return g;
}

function buildKnight(material) {
  const g = new THREE.Group();
  addMesh(g, lathe('knight.base', pedestalProfile), material);

  const body = cached('knight.body', () => {
    const shape = new THREE.Shape();
    const pts = [
      [-0.25, 0.08], [-0.28, 0.24], [-0.255, 0.36], [-0.3, 0.47],
      [-0.25, 0.57], [-0.15, 0.64], [-0.01, 0.66], [0.06, 0.75],
      [0.1, 0.87], [0.17, 0.91], [0.195, 0.785], [0.155, 0.71],
      [0.28, 0.655], [0.34, 0.53], [0.3, 0.455], [0.185, 0.435],
      [0.12, 0.39], [0.145, 0.25], [0.22, 0.15], [0.235, 0.07],
    ];
    shape.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) shape.lineTo(pts[i][0], pts[i][1]);
    shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: 0.3,
      bevelEnabled: true,
      bevelThickness: 0.035,
      bevelSize: 0.032,
      bevelSegments: lowDetail ? 2 : 3,
      curveSegments: lowDetail ? 4 : 6,
    });
    // Kneel the silhouette on the pedestal and keep it inside a square.
    geo.scale(0.9, 0.9, 0.9);
    geo.translate(-0.014, 0.02, -0.135);
    geo.computeVertexNormals();
    return geo;
  });

  addMesh(g, body, material);

  addBaseMoulding(g, material, 0.29);
  return g;
}

function buildBishop(material) {
  const g = new THREE.Group();
  addMesh(g, lathe('bishop', PROFILES.bishop), material);

  const knob = cached('bishop.knob', () => new THREE.SphereGeometry(0.038, lowDetail ? 12 : 20, lowDetail ? 8 : 16));
  addMesh(g, knob, material, { y: 0.912 });

  const slit = cached('bishop.slit', () => new THREE.BoxGeometry(0.042, 0.155, 0.09));
  addMesh(g, slit, material, { y: 0.79, z: 0.108, rx: -0.3 });

  addBaseMoulding(g, material, 0.285);
  addBeadRing(g, material, 'beads.bishop.collar', PROFILES.bishop, 0.555, 0.015);
  return g;
}

function buildQueen(material) {
  const g = new THREE.Group();
  addMesh(g, lathe('queen', PROFILES.queen), material);

  const collar = cached('queen.collar', () =>
    lowDetail ? new THREE.TorusGeometry(0.19, 0.026, 8, 28) : new THREE.TorusGeometry(0.19, 0.026, 12, 40),
  );
  addMesh(g, collar, material, { y: 0.872, rx: Math.PI / 2 });

  const spike = cached('queen.spike', () => new THREE.ConeGeometry(0.042, 0.095, lowDetail ? 10 : 16));
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    addMesh(g, spike, material, {
      x: Math.sin(a) * 0.188,
      z: Math.cos(a) * 0.188,
      y: 0.9,
    });
  }

  const orb = cached('queen.orb', () => new THREE.SphereGeometry(0.072, lowDetail ? 14 : 24, lowDetail ? 10 : 18));
  addMesh(g, orb, material, { y: 0.905 });

  addBaseMoulding(g, material, 0.305);
  addBeads(g, material, 'beads.queen.crown', 0.196, 18, 0.016, 0.872);

  // Sit the queen clearly above the bishop without widening her base much.
  g.scale.set(1.02, 1.08, 1.02);
  return g;
}

function buildKing(material) {
  const g = new THREE.Group();
  addMesh(g, lathe('king', PROFILES.king), material);

  const band = cached('king.band', () =>
    lowDetail ? new THREE.TorusGeometry(0.205, 0.028, 8, 28) : new THREE.TorusGeometry(0.205, 0.028, 12, 40),
  );
  addMesh(g, band, material, { y: 0.9, rx: Math.PI / 2 });

  const stem = cached('king.stem', () => new THREE.BoxGeometry(0.075, 0.235, 0.075));
  addMesh(g, stem, material, { y: 1.055 });

  const arm = cached('king.arm', () => new THREE.BoxGeometry(0.24, 0.068, 0.068));
  addMesh(g, arm, material, { y: 1.105 });

  addBaseMoulding(g, material, 0.315);
  addBeads(g, material, 'beads.king.crown', 0.214, 18, 0.017, 0.9);
  return g;
}

const BUILDERS = {
  p: buildPawn,
  r: buildRook,
  n: buildKnight,
  b: buildBishop,
  q: buildQueen,
  k: buildKing,
};

// Every part of a piece shares one material, so the parts of each piece type
// are welded into a single geometry. One draw call per piece instead of a dozen
// keeps the frame rate up on weak hardware.
const mergedCache = new Map();

function mergedGeometry(type, material) {
  const key = type + tag();
  const hit = mergedCache.get(key);
  if (hit) return hit;

  const group = BUILDERS[type](material);
  group.updateMatrixWorld(true);
  const parts = [];
  group.traverse((o) => {
    if (!o.isMesh) return;
    let geo = o.geometry.clone();
    geo.applyMatrix4(o.matrixWorld); // the group sits at the origin, so this is the local pose
    // Some parts (the knight) come without an index buffer; merge only likes
    // geometries of one kind, so flatten them all.
    if (geo.index) {
      const flat = geo.toNonIndexed();
      geo.dispose();
      geo = flat;
    }
    parts.push(geo);
  });
  const merged = parts.length === 1 ? parts[0] : mergeGeometries(parts, false);
  if (parts.length > 1) for (const p of parts) p.dispose();
  mergedCache.set(key, merged);
  return merged;
}

export function createPieceMesh(type, color) {
  const material = color === 'w' ? whiteMaterial : blackMaterial;
  const mesh = new THREE.Mesh(mergedGeometry(type, material), material);
  mesh.userData.pieceType = type;
  mesh.userData.color = color;
  // The merged geometry already holds any base scale (the queen has one).
  mesh.userData.baseScale = new THREE.Vector3(1, 1, 1);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}
