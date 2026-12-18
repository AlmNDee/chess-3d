// Original work by DaGoatt (chess3d), 2026. Please do not copy.
// The room around the board: table, floor, walls, lights and props.
//
// One group holds everything that belongs to the current theme. Swapping a
// theme removes that group and builds the next one, so nothing is left behind.
// The board, pieces and game rules are not touched here.

import * as THREE from 'three';

export const TABLE_TOP = -0.46; // the board rests on this height
const FLOOR_Y = -3.3;

/* ------------------------------------------------------------------ *
 * Small canvas textures (no downloads, each one far below 1 MB)
 * ------------------------------------------------------------------ */
function canvasTexture(width, height, draw, repeatX = 1, repeatY = 1) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  draw(canvas.getContext('2d'), width, height);
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(repeatX, repeatY);
  texture.anisotropy = 4;
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function woodTexture(base, grain, repeatX = 1, repeatY = 1) {
  return canvasTexture(
    512,
    512,
    (ctx, w, h) => {
      ctx.fillStyle = base;
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 240; i++) {
        const y = Math.random() * h;
        const alpha = 0.04 + Math.random() * 0.14;
        ctx.strokeStyle = `rgba(${grain}, ${alpha})`;
        ctx.lineWidth = 0.5 + Math.random() * 2.4;
        ctx.beginPath();
        for (let x = 0; x <= w; x += 24) {
          const yy = y + Math.sin(x * 0.018 + i * 1.7) * 3.2 + (Math.random() - 0.5) * 1.6;
          if (x === 0) ctx.moveTo(x, yy);
          else ctx.lineTo(x, yy);
        }
        ctx.stroke();
      }
      // A few knots, so the grain does not look drawn by hand.
      for (let i = 0; i < 6; i++) {
        const cx = Math.random() * w;
        const cy = Math.random() * h;
        for (let r = 3; r < 26; r += 5) {
          ctx.strokeStyle = `rgba(${grain}, ${0.16 - r * 0.004})`;
          ctx.lineWidth = 1.1;
          ctx.beginPath();
          ctx.ellipse(cx, cy, r * 1.7, r, 0, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
    },
    repeatX,
    repeatY,
  );
}

function plankTexture(base, line, repeatX, repeatY) {
  return canvasTexture(
    512,
    512,
    (ctx, w, h) => {
      ctx.fillStyle = base;
      ctx.fillRect(0, 0, w, h);
      const rows = 6;
      for (let i = 0; i < rows; i++) {
        const y = (i / rows) * h;
        ctx.fillStyle = `rgba(255, 255, 255, ${0.012 + Math.random() * 0.02})`;
        ctx.fillRect(0, y, w, h / rows);
        ctx.strokeStyle = line;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
        // board joints
        const joint = Math.random() * w;
        ctx.beginPath();
        ctx.moveTo(joint, y);
        ctx.lineTo(joint, y + h / rows);
        ctx.stroke();
      }
    },
    repeatX,
    repeatY,
  );
}

function marbleTexture(base, vein, repeatX = 1, repeatY = 1) {
  return canvasTexture(
    512,
    512,
    (ctx, w, h) => {
      ctx.fillStyle = base;
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 60; i++) {
        ctx.strokeStyle = `rgba(${vein}, ${0.03 + Math.random() * 0.08})`;
        ctx.lineWidth = 0.6 + Math.random() * 2.6;
        ctx.beginPath();
        let x = Math.random() * w;
        let y = Math.random() * h;
        ctx.moveTo(x, y);
        for (let s = 0; s < 14; s++) {
          x += (Math.random() - 0.5) * 90;
          y += (Math.random() - 0.5) * 90;
          ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
    },
    repeatX,
    repeatY,
  );
}

function gridTexture() {
  return canvasTexture(
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#05030c';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = 'rgba(120, 90, 255, 0.55)';
      ctx.lineWidth = 2;
      ctx.strokeRect(1, 1, w - 2, h - 2);
      ctx.strokeStyle = 'rgba(60, 230, 255, 0.28)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(w / 2, 0);
      ctx.lineTo(w / 2, h);
      ctx.moveTo(0, h / 2);
      ctx.lineTo(w, h / 2);
      ctx.stroke();
    },
    26,
    26,
  );
}

/* ------------------------------------------------------------------ *
 * Shared helpers
 * ------------------------------------------------------------------ */
function standard(params) {
  return new THREE.MeshStandardMaterial(params);
}

function addMesh(group, geometry, material, position = [0, 0, 0], rotation = [0, 0, 0]) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(position[0], position[1], position[2]);
  mesh.rotation.set(rotation[0], rotation[1], rotation[2]);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  group.add(mesh);
  return mesh;
}

function disposeGroup(group) {
  group.traverse((obj) => {
    if (obj.isMesh || obj.isPoints || obj.isLine) {
      obj.geometry.dispose();
      const materials = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const material of materials) {
        if (!material) continue;
        for (const key of ['map', 'emissiveMap', 'alphaMap']) {
          if (material[key]) material[key].dispose();
        }
        material.dispose();
      }
    }
  });
}

/* ------------------------------------------------------------------ *
 * Themes
 * ------------------------------------------------------------------ */
const THEME = {
  wood: {
    label: 'Wood Study',
    background: 0x0d0806,
    fog: [0x2c1c10, 20, 55],
    envIntensity: 0.32,
    toneExposure: 1.0,
    key: 0xffd9a0,
    keyIntensity: 420,
    fill: 0xb2c4ff,
    fillIntensity: 1.05,
    ambient: 0x8a8880,
    ambientIntensity: 0.72,
    hemiSky: 0x59554e,
    hemiGround: 0x23201d,
    hemiIntensity: 0.45,
  },
  marble: {
    label: 'Marble Hall',
    background: 0x101318,
    fog: [0x2a3038, 18, 52],
    envIntensity: 0.45,
    toneExposure: 1.05,
    key: 0xdfeaff,
    keyIntensity: 950,
    fill: 0x93b6ff,
    fillIntensity: 0.4,
    ambient: 0x6c7889,
    ambientIntensity: 0.5,
    hemiSky: 0x74818f,
    hemiGround: 0x2a2f36,
    hemiIntensity: 0.35,
  },
  neon: {
    label: 'Neon Arcade',
    background: 0x05030c,
    fog: [0x0a0418, 16, 44],
    envIntensity: 0.16,
    // Kept dim on purpose: the glow strips and bloom add the neon, the lamps
    // only lift the pieces enough to read them. A brighter rig blew out the
    // white pieces and the light squares on a phone screen.
    toneExposure: 1.0,
    key: 0xe6d2ff,
    keyIntensity: 620,
    fill: 0x5cd6ee,
    fillIntensity: 0.7,
    ambient: 0x4a2f6a,
    ambientIntensity: 0.72,
    hemiSky: 0x4a2a6a,
    hemiGround: 0x0a0614,
    hemiIntensity: 0.5,
  },
  space: {
    label: 'Space',
    background: 0x05070d,
    fog: null,
    envIntensity: 0.22,
    toneExposure: 1.05,
    key: 0xfff3e2,
    keyIntensity: 800,
    fill: 0x92b4ff,
    fillIntensity: 0.9,
    ambient: 0x2e2a3a,
    ambientIntensity: 0.7,
    hemiSky: 0x1a2236,
    hemiGround: 0x080a10,
    hemiIntensity: 0.45,
  },
};

/* ------------------------------------------------------------------ *
 * Props
 * ------------------------------------------------------------------ */
function buildLamp(group, x, z) {
  const brass = standard({ color: 0xb08a4e, roughness: 0.34, metalness: 0.85 });
  const shadeMat = standard({
    color: 0x7a5731,
    roughness: 0.7,
    metalness: 0.1,
    emissive: 0xffcf9c,
    emissiveIntensity: 0.22,
    side: THREE.DoubleSide,
  });

  addMesh(group, new THREE.CylinderGeometry(0.26, 0.32, 0.1, 24), brass, [x, TABLE_TOP + 0.05, z]);
  addMesh(group, new THREE.CylinderGeometry(0.045, 0.045, 1.05, 14), brass, [x, TABLE_TOP + 0.6, z]);
  addMesh(group, new THREE.CylinderGeometry(0.42, 0.62, 0.55, 28, 1, true), shadeMat, [x, TABLE_TOP + 1.28, z]);
  addMesh(
    group,
    new THREE.SphereGeometry(0.09, 16, 12),
    standard({ color: 0xffd9a0, emissive: 0xffc477, emissiveIntensity: 2.2, roughness: 0.4 }),
    [x, TABLE_TOP + 1.22, z],
  );

  const light = new THREE.PointLight(0xffdcbc, 4, 7, 2);
  light.position.set(x, TABLE_TOP + 1.2, z);
  group.add(light);
}

function buildBookshelf(group, z) {
  const wood = standard({ color: 0x2a1a10, roughness: 0.78, metalness: 0.05 });
  const shelfW = 7.4;
  const shelfH = 5.2;
  addMesh(group, new THREE.BoxGeometry(shelfW, shelfH, 0.35), wood, [-3.4, FLOOR_Y + shelfH / 2 + 0.2, z]);
  // Shelves and a few book blocks, kept dark so they read as a silhouette.
  const bookColors = [0x7a4a2c, 0x5a3f60, 0x6d5530, 0x44506a];
  for (let row = 0; row < 4; row++) {
    const y = FLOOR_Y + 1.1 + row * 1.15;
    addMesh(group, new THREE.BoxGeometry(shelfW - 0.3, 0.12, 0.6), wood, [-3.4, y - 0.5, z + 0.2]);
    let x = -3.4 - shelfW / 2 + 0.6;
    while (x < -3.4 + shelfW / 2 - 0.6) {
      const w = 0.18 + Math.random() * 0.22;
      const h = 0.6 + Math.random() * 0.35;
      const color = bookColors[Math.floor(Math.random() * bookColors.length)];
      addMesh(
        group,
        new THREE.BoxGeometry(w, h, 0.42),
        standard({ color, roughness: 0.85 }),
        [x + w / 2, y - 0.5 + h / 2, z + 0.22],
      );
      x += w + 0.03;
    }
  }
}

function buildWindow(group, x) {
  const frame = standard({ color: 0x1e140d, roughness: 0.8 });
  const glass = new THREE.MeshStandardMaterial({
    color: 0x2a3550,
    emissive: 0x5d7bb8,
    emissiveIntensity: 0.55,
    roughness: 0.35,
    metalness: 0.1,
  });
  addMesh(group, new THREE.PlaneGeometry(3.4, 4.2), glass, [x, 2.2, -8.9], [0, Math.PI / 2, 0]);
  addMesh(group, new THREE.BoxGeometry(0.22, 4.5, 0.22), frame, [x, 2.2, -8.9]);
  addMesh(group, new THREE.BoxGeometry(0.2, 0.2, 3.7), frame, [x, 2.2, -8.9]);
  addMesh(group, new THREE.BoxGeometry(0.3, 0.26, 4.0), frame, [x, 4.35, -8.9]);
  addMesh(group, new THREE.BoxGeometry(0.3, 0.26, 4.0), frame, [x, 0.05, -8.9]);
}

function buildPostLights(group) {
  const posts = [
    [-6.2, 1.7],
    [6.2, 1.7],
    [-6.2, -2.0],
    [6.2, -2.0],
  ];
  const stone = standard({ color: 0x23262e, roughness: 0.6, metalness: 0.3 });
  for (const [x, z] of posts) {
    addMesh(group, new THREE.CylinderGeometry(0.14, 0.2, 2.4, 18), stone, [x, FLOOR_Y + 1.2, z]);
    addMesh(group, new THREE.SphereGeometry(0.24, 18, 12), stone, [x, FLOOR_Y + 2.5, z]);
  }
}

/* ------------------------------------------------------------------ *
 * Board glow strips (Neon Arcade)
 * ------------------------------------------------------------------ */
function buildGlowEdges(group) {
  const glow = new THREE.MeshBasicMaterial({ color: 0x7b55e0, toneMapped: false });
  const glow2 = new THREE.MeshBasicMaterial({ color: 0x2bb7a4, toneMapped: false });
  const len = 9.4;
  const parts = [
    [0, 0.02, 4.72, 0],
    [0, 0.02, -4.72, 0],
    [-4.72, 0.02, 0, Math.PI / 2],
    [4.72, 0.02, 0, Math.PI / 2],
  ];
  parts.forEach(([x, y, z, ry], i) => {
    addMesh(group, new THREE.BoxGeometry(len, 0.06, 0.09), i % 2 ? glow2 : glow, [x, y, z], [0, ry, 0]);
  });
  // A faint pool under the board.
  const pool = new THREE.Mesh(
    new THREE.RingGeometry(5.2, 7.4, 64),
    new THREE.MeshBasicMaterial({ color: 0x7a4dff, transparent: true, opacity: 0.09, toneMapped: false }),
  );
  pool.rotation.x = -Math.PI / 2;
  pool.position.y = TABLE_TOP + 0.02;
  group.add(pool);
}

/* ------------------------------------------------------------------ *
 * Theme builders
 * ------------------------------------------------------------------ */
function buildWood(ctx) {
  const g = ctx.group;

  const planks = plankTexture('#392d22', 'rgba(9, 6, 3, 0.8)', 7, 7);
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(60, 60),
    standard({ map: planks, roughness: 0.88, metalness: 0 }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = FLOOR_Y;
  floor.receiveShadow = true;
  g.add(floor);

  // Back and side walls, warm and dim.
  const wallMat = standard({ color: 0x4c3a2b, roughness: 0.95 });
  const wallGeo = new THREE.PlaneGeometry(34, 14);
  const backWall = addMesh(g, wallGeo, wallMat, [0, FLOOR_Y + 7, -11.5]);
  backWall.castShadow = false;
  const sideWall = addMesh(g, wallGeo, wallMat, [-13, FLOOR_Y + 7, 0], [0, Math.PI / 2, 0]);
  sideWall.castShadow = false;
  const sideWall2 = addMesh(g, wallGeo, wallMat, [13, FLOOR_Y + 7, 0], [0, -Math.PI / 2, 0]);
  sideWall2.castShadow = false;

  buildBookshelf(g, -11.1);
  buildWindow(g, 9.6);

  // A soft warm wash on the back wall, so the shelves read above the board.
  const wash = new THREE.PointLight(0xc8a57c, 70, 34, 2);
  wash.position.set(-2, 3.4, -8.6);
  g.add(wash);

  // A rug under the table, so the floor does not read as one flat sheet.
  const rug = new THREE.Mesh(
    new THREE.PlaneGeometry(10, 13),
    standard({ color: 0x4a1f22, roughness: 0.98 }),
  );
  rug.rotation.x = -Math.PI / 2;
  rug.position.set(0, FLOOR_Y + 0.01, 0);
  rug.receiveShadow = true;
  g.add(rug);

  // The table: top, apron and four legs.
  const topTex = woodTexture('#584a3d', '28, 22, 16', 2, 2);
  const topMat = standard({ map: topTex, roughness: 0.42, metalness: 0.06 });
  addMesh(g, new THREE.BoxGeometry(12.6, 0.16, 12.6), topMat, [0, TABLE_TOP - 0.08, 0]);

  const frameMat = standard({ color: 0x43332a, roughness: 0.5, metalness: 0.05 });
  addMesh(g, new THREE.BoxGeometry(11.6, 0.55, 11.6), frameMat, [0, TABLE_TOP - 0.42, 0]);
  for (const x of [-5.3, 5.3]) {
    for (const z of [-5.3, 5.3]) {
      addMesh(g, new THREE.BoxGeometry(0.46, 2.7, 0.46), frameMat, [x, TABLE_TOP - 1.95, z]);
    }
  }
  // Stretchers between the legs.
  for (const z of [-5.3, 5.3]) {
    addMesh(g, new THREE.BoxGeometry(10.6, 0.2, 0.2), frameMat, [0, FLOOR_Y + 0.5, z]);
  }

  buildLamp(g, -5.35, -4.35);
  ctx.lamp = { x: -5.35, z: -4.35 };
}

function buildMarble(ctx) {
  const g = ctx.group;

  const floorTex = marbleTexture('#d8d8d4', '64, 68, 76', 6, 6);
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(70, 70),
    standard({ map: floorTex, roughness: 0.3, metalness: 0.08 }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = FLOOR_Y;
  floor.receiveShadow = true;
  g.add(floor);

  const wallMat = standard({ color: 0x2f3944, roughness: 0.9 });
  const wallGeo = new THREE.PlaneGeometry(40, 16);
  addMesh(g, wallGeo, wallMat, [0, FLOOR_Y + 8, -13.5]).castShadow = false;
  addMesh(g, wallGeo, wallMat, [-14.5, FLOOR_Y + 8, 0], [0, Math.PI / 2, 0]).castShadow = false;

  // Tall columns along the back, well behind the table.
  const columnMat = standard({ color: 0xdfe3e8, roughness: 0.42, metalness: 0.05 });
  for (const x of [-10.5, -5.4, 5.4, 10.5]) {
    addMesh(g, new THREE.CylinderGeometry(0.6, 0.7, 11, 28), columnMat, [x, FLOOR_Y + 5.5, -11.8]);
    addMesh(g, new THREE.BoxGeometry(1.8, 0.4, 1.8), columnMat, [x, FLOOR_Y + 11.2, -11.8]);
    addMesh(g, new THREE.BoxGeometry(1.6, 0.35, 1.6), columnMat, [x, FLOOR_Y + 0.2, -11.8]);
  }

  // Marble slab table on a stone pedestal.
  const topTex = marbleTexture('#f2f1ed', '120, 126, 138', 2, 2);
  addMesh(
    g,
    new THREE.BoxGeometry(12.6, 0.22, 12.6),
    standard({ map: topTex, roughness: 0.22, metalness: 0.12 }),
    [0, TABLE_TOP - 0.11, 0],
  );
  const pedestalMat = standard({ color: 0xd6d8dc, roughness: 0.5, metalness: 0.06 });
  addMesh(g, new THREE.CylinderGeometry(1.5, 1.9, 2.5, 32), pedestalMat, [0, TABLE_TOP - 1.45, 0]);
  addMesh(g, new THREE.BoxGeometry(4.2, 0.3, 4.2), pedestalMat, [0, FLOOR_Y + 0.15, 0]);

  buildLamp(g, 5.35, -4.35);
  ctx.lamp = { x: 5.35, z: -4.35 };
}

function buildNeon(ctx) {
  const g = ctx.group;

  const grid = gridTexture();
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(70, 70), standard({ map: grid, roughness: 0.35, metalness: 0.4 }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = FLOOR_Y;
  floor.receiveShadow = true;
  g.add(floor);

  const wall = standard({ color: 0x0a0714, roughness: 0.85 });
  addMesh(g, new THREE.PlaneGeometry(46, 18), wall, [0, FLOOR_Y + 9, -14]).castShadow = false;
  addMesh(g, new THREE.PlaneGeometry(46, 18), wall, [-15, FLOOR_Y + 9, 0], [0, Math.PI / 2, 0]).castShadow = false;

  // Black glass table on a slim pedestal.
  const glassTop = standard({ color: 0x0b0716, roughness: 0.12, metalness: 0.85 });
  addMesh(g, new THREE.BoxGeometry(11.6, 0.18, 11.6), glassTop, [0, TABLE_TOP - 0.09, 0]);
  const rim = new THREE.Mesh(
    new THREE.BoxGeometry(11.7, 0.04, 11.7),
    new THREE.MeshBasicMaterial({ color: 0x6d52d6, toneMapped: false }),
  );
  rim.position.y = TABLE_TOP - 0.18;
  g.add(rim);
  const pedestal = standard({ color: 0x120c22, roughness: 0.3, metalness: 0.7 });
  addMesh(g, new THREE.BoxGeometry(2.6, 2.6, 2.6), pedestal, [0, TABLE_TOP - 1.45, 0]);
  addMesh(g, new THREE.BoxGeometry(4.4, 0.2, 4.4), pedestal, [0, FLOOR_Y + 0.1, 0]);

  buildGlowEdges(g);

  const magenta = new THREE.PointLight(0xff2bd6, 60, 26, 2);
  magenta.position.set(-7.4, 4.2, 5.2);
  g.add(magenta);

  const cyan = new THREE.PointLight(0x2bf0ff, 60, 26, 2);
  cyan.position.set(7.4, 3.4, -5.2);
  g.add(cyan);

  const up = new THREE.PointLight(0x9a6bff, 12, 14, 2);
  up.position.set(0, -1.6, 0);
  g.add(up);
}

function buildSpace(ctx) {
  const g = ctx.group;

  // Starfield around the board.
  const count = 1500;
  const positions = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const r = 34 + Math.random() * 26;
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(2 * Math.random() - 1);
    positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    positions[i * 3 + 1] = r * Math.cos(phi) * 0.7 + 6;
    positions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const stars = new THREE.Points(
    starGeo,
    new THREE.PointsMaterial({ color: 0xdce6ff, size: 0.42, sizeAttenuation: true, transparent: true, opacity: 0.85 }),
  );
  g.add(stars);

  // A dark disc under the board with a soft shadow.
  const disc = new THREE.Mesh(new THREE.CircleGeometry(8.5, 64), new THREE.ShadowMaterial({ opacity: 0.42 }));
  disc.rotation.x = -Math.PI / 2;
  disc.position.y = TABLE_TOP - 0.06;
  disc.receiveShadow = true;
  g.add(disc);

  const halo = new THREE.Mesh(
    new THREE.RingGeometry(5.6, 8.6, 64),
    new THREE.MeshBasicMaterial({ color: 0x1d2a4a, transparent: true, opacity: 0.55, toneMapped: false }),
  );
  halo.rotation.x = -Math.PI / 2;
  halo.position.y = TABLE_TOP - 0.07;
  g.add(halo);
}

const BUILDERS = { wood: buildWood, marble: buildMarble, neon: buildNeon, space: buildSpace };

/* ------------------------------------------------------------------ *
 * World
 * ------------------------------------------------------------------ */
export function createWorld({ scene, renderer, board, phone = false, lowPower = false }) {
  let lightPath = !!lowPower;
  const root = new THREE.Group();
  root.name = 'room';
  scene.add(root);

  const ctx = { group: null, spot: null, lamp: null, theme: null };
  let themeGroup = null;
  let shadowQuality = phone ? 'low' : 'high';
  // Fog is measured from the camera, not from the board. A tall phone screen
  // backs the camera far away to fit the whole board, so fixed fog distances
  // washed the board out with the fog colour (brown on Wood, near black on
  // Neon). The fog now starts just behind the board and ends past the walls.
  let viewDistance = 20;

  function applyFog() {
    if (!scene.fog) return;
    scene.fog.near = viewDistance + 8;
    scene.fog.far = viewDistance + 38;
  }

  function setViewDistance(distance) {
    if (!Number.isFinite(distance) || distance <= 0) return;
    if (Math.abs(distance - viewDistance) < 0.01) return;
    viewDistance = distance;
    applyFog();
  }

  // Soft reflections once, from a free Poly Haven studio HDRI (a small JPG).
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environmentIntensity = 0.3;
  new THREE.TextureLoader().load(`${import.meta.env.BASE_URL}env/studio.jpg`, (texture) => {
    texture.mapping = THREE.EquirectangularReflectionMapping;
    texture.colorSpace = THREE.SRGBColorSpace;
    const env = pmrem.fromEquirectangular(texture);
    scene.environment = env.texture;
    texture.dispose();
    pmrem.dispose();
  });

  function setShadowQuality(quality) {
    shadowQuality = quality;
    const on = quality !== 'off';
    renderer.shadowMap.enabled = on;
    renderer.shadowMap.type = quality === 'high' ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
    renderer.shadowMap.needsUpdate = true;
    if (ctx.spot) {
      ctx.spot.castShadow = on;
      const size = quality === 'high' ? 2048 : 1024;
      ctx.spot.shadow.mapSize.set(size, size);
      if (ctx.spot.shadow.map) {
        ctx.spot.shadow.map.dispose();
        ctx.spot.shadow.map = null;
      }
    }
  }

  function applyTheme(name) {
    // A repeated call (volume, colours, pieces) keeps the room it already has.
    if (ctx.theme === name && themeGroup) {
      setShadowQuality(shadowQuality);
      return name;
    }
    if (themeGroup) {
      root.remove(themeGroup);
      disposeGroup(themeGroup);
    }
    const preset = THEME[name] || THEME.wood;
    themeGroup = new THREE.Group();
    themeGroup.name = `room-${name}`;
    root.add(themeGroup);
    ctx.group = themeGroup;
    ctx.spot = null;
    ctx.lamp = null;

    (BUILDERS[name] || buildWood)(ctx);

    // One warm spot from above at 45 degrees, one cool fill from the far side,
    // and just enough ambient light for the room to stay dim.
    const spot = new THREE.SpotLight(preset.key, preset.keyIntensity, 0, 0.62, 0.9, 1.6);
    spot.position.set(-6.2, 9.6, 6.6);
    spot.target.position.set(0, -0.1, 0);
    spot.castShadow = true;
    spot.shadow.bias = -0.0004;
    spot.shadow.normalBias = 0.024;
    spot.shadow.camera.near = 2;
    spot.shadow.camera.far = 34;
    spot.shadow.focus = 0.7;
    themeGroup.add(spot, spot.target);
    ctx.spot = spot;

    const fill = new THREE.DirectionalLight(preset.fill, preset.fillIntensity);
    fill.position.set(7.5, 5.5, -6.5);
    themeGroup.add(fill);

    const ambient = new THREE.AmbientLight(preset.ambient, preset.ambientIntensity);
    themeGroup.add(ambient);

    const hemi = new THREE.HemisphereLight(preset.hemiSky, preset.hemiGround, preset.hemiIntensity);
    themeGroup.add(hemi);

    scene.background = new THREE.Color(preset.background);
    scene.fog = preset.fog ? new THREE.Fog(preset.fog[0], preset.fog[1], preset.fog[2]) : null;
    applyFog();
    scene.environmentIntensity = preset.envIntensity;
    renderer.toneMappingExposure = preset.toneExposure;

    // Neon gets glowing board trim; other themes keep it plain.
    if (board && board.materials && board.materials.trim) {
      const trim = board.materials.trim;
      if (name === 'neon') {
        trim.emissive.setHex(0x7b55e0);
        trim.emissiveIntensity = 0.85;
      } else {
        trim.emissive.setHex(0x000000);
        trim.emissiveIntensity = 1;
      }
      trim.needsUpdate = true;
    }

    ctx.theme = name;
    setShadowQuality(shadowQuality);
    return name;
  }

  /** Switch the heavy extras (bloom on Neon) off for the light path. */
  function setLowPower(value) {
    lightPath = !!value;
  }

  return {
    root,
    applyTheme,
    setShadowQuality,
    setLowPower,
    setViewDistance,
    get theme() {
      return ctx.theme;
    },
    get bloom() {
      return ctx.theme === 'neon' && !phone && !lightPath;
    },
    get lamp() {
      return ctx.lamp;
    },
  };
}
