import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import {
  WHITE,
  BLACK,
  createInitialState,
  legalMoves,
  applyMove,
  gameStatus,
  inCheck,
  findKing,
  opposite,
  FILES,
  squareName,
  positionKey,
  reservePieceIds,
} from './chess.js';
import { createPieceMesh, setPieceDetail } from './pieces3d.js';
import { buildBoard, createMarkers, squareToWorld, worldToSquare } from './board3d.js';
import { createWorld } from './scene3d.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { chooseMove as searchBestMove } from './ai.js';
import { sfx } from './sfx.js';
import { drawOctopus } from './octopus.js';
import { moveToSan } from './notation.js';
import { settings, updateSettings } from './settings.js';
import { listSaves, getSave, putSave, deleteSave, newSaveId } from './save.js';
import { drawShareCard, shareCard } from './sharecard.js';
import { FEEDBACK, sendFeedback } from './feedback.js';

// Original work by DaGoatt, 2026. The mark below stays in the built file, so a
// copy of this game can be traced back to its author.
const AUTHOR_MARK = 'DaGoatt\u200B\u00B7\u200Bchess3d\u200B\u00B7\u200B2026';
try {
  document.documentElement.setAttribute('data-author', AUTHOR_MARK);
} catch (error) {
  /* no document to mark */
}
import { music } from './music.js';
import { applyBoardTheme, applyPieceStyle, BOARD_THEMES } from './theme.js';
import { whiteMaterial, blackMaterial } from './pieces3d.js';

/* ------------------------------------------------------------------ *
 * Easing
 * ------------------------------------------------------------------ */
const easeInOutCubic = (k) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
const easeOutCubic = (k) => 1 - Math.pow(1 - k, 3);
const easeOutQuad = (k) => 1 - (1 - k) * (1 - k);
const easeOutBack = (k) => {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(k - 1, 3) + c1 * Math.pow(k - 1, 2);
};

/* ------------------------------------------------------------------ *
 * Renderer / scene
 * ------------------------------------------------------------------ */
// A phone or a small window gets a lighter scene: a smaller drawing buffer,
// no multisampling and a smaller shadow map. A slow frame rate drops the
// buffer once more at run time, so a weak device still stays smooth.
// Shaders always stay at high precision: a low-precision shader made parts of
// the room vanish on real phones (the table top covered the board, or the
// whole board dropped out on a tall screen).
const coarsePointer =
  typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
const smallScreen = Math.min(window.innerWidth, window.innerHeight) < 700;
// A phone is the weak case: touch input and a small screen. It loses shadows,
// multisampling and most of the extra pixels; a tablet keeps its shadows.
const PHONE = coarsePointer && Math.min(window.innerWidth, window.innerHeight) < 900;
const LIMITED_GPU = PHONE || coarsePointer || smallScreen;

// Ask the graphics card who it is. A software renderer (SwiftShader, llvmpipe,
// the Microsoft basic driver) or a very small machine gets the light path at
// once, so a slow laptop or desktop never has to fight a full-quality scene.
function probeGPU() {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2') || probe.getContext('webgl');
    if (!gl) return { name: 'none', software: false };
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    const name = String(info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
    const lose = gl.getExtension('WEBGL_lose_context');
    if (lose) lose.loseContext();
    return { name, software: /swiftshader|llvmpipe|softpipe|software|basic render/i.test(name) };
  } catch (error) {
    return { name: 'unknown', software: false };
  }
}
const GPU = probeGPU();
const weakHint =
  GPU.software ||
  (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4) ||
  (navigator.deviceMemory && navigator.deviceMemory <= 4);

// Graphics quality: 'auto' fits the machine, 'low' turns off the heavy effects
// (shadows, bloom, extra pixels), 'high' keeps all of them. On a slow machine
// the frame rate watcher below can also step down on its own.
let adaptiveLow = false;
function wantsLowPower() {
  if (settings.quality === 'low') return true;
  if (settings.quality === 'high') return false;
  return !PHONE && (weakHint || adaptiveLow);
}
let lowPower = wantsLowPower();
const MAX_PIXEL_RATIO = PHONE ? 1.25 : LIMITED_GPU ? 1.5 : 2;
let pixelCap = lowPower ? Math.min(MAX_PIXEL_RATIO, 1) : MAX_PIXEL_RATIO;
let renderScale = lowPower && GPU.software ? 0.72 : 1;
function computePixelRatio() {
  return Math.max(0.5, Math.min(window.devicePixelRatio || 1, pixelCap) * renderScale);
}
let pixelRatio = computePixelRatio();

const VIEW_HEIGHT = 9.95;
const VIEW_DEPTH = 12.4;

const canvas = document.getElementById('scene');
let renderer;
try {
  renderer = new THREE.WebGLRenderer({
    canvas,
    // Multisampling is fixed for the life of the canvas, so a light machine
    // skips it from the start.
    antialias: !LIMITED_GPU && !lowPower,
    alpha: true,
    powerPreference: 'high-performance',
  });
} catch (error) {
  // No WebGL (old browser, hardware acceleration off): say so on the loader
  // instead of leaving a dead screen.
  const text = document.querySelector('.loader-text');
  if (text) text.textContent = 'This device cannot show the 3D board. Turn on hardware acceleration or try another browser.';
  throw error;
}
renderer.setPixelRatio(pixelRatio);
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = !PHONE && !lowPower;
renderer.shadowMap.type = LIMITED_GPU || lowPower ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;

// Weak devices get simpler piece meshes and the cheaper shader on the pieces.
setPieceDetail(LIMITED_GPU || lowPower);

const scene = new THREE.Scene();

// A near plane of 1 and a far plane of 70 keep the depth buffer precise on
// phones with a 16-bit depth buffer, so the board never z-fights with the
// table top under it. Nothing in the room is closer than the board or farther
// than the walls.
const camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 1, 70);
camera.position.set(0.5, VIEW_HEIGHT + 0.25, VIEW_DEPTH);


const controls = new OrbitControls(camera, canvas);
controls.target.set(0, 0.25, 0);
controls.enableDamping = true;
controls.dampingFactor = 0.075;
controls.enablePan = false;
controls.minDistance = 8;
controls.maxDistance = 24;
controls.minPolarAngle = 0.15;
controls.maxPolarAngle = Math.PI / 2 - 0.13;
controls.rotateSpeed = 0.62;
controls.zoomSpeed = 0.8;

/* ------------------------------------------------------------------ *
 * Board framing
 *
 * The camera angle stays fixed, but the distance is derived from the window
 * shape: a tall window is limited by the horizontal field of view, so the
 * camera moves back until the whole board fits. Corners of the board are
 * projected to check, which copes with the tilt better than a bounding
 * sphere (a sphere fit would leave the board much too small).
 * ------------------------------------------------------------------ */
const FRAME_HALF = 4.6; // half the outer width of the board
const BOARD_TOP = 1.3; // taller than the tallest piece
const FIT_MARGIN = 0.94; // keep 6% of the viewport free around the board
// A phone can use a little more of its narrow screen than a desktop.
let fitMargin = PHONE ? 0.975 : FIT_MARGIN;



const FIT_POINTS = [];
for (const x of [-FRAME_HALF, FRAME_HALF]) {
  for (const z of [-FRAME_HALF, FRAME_HALF]) {
    FIT_POINTS.push(new THREE.Vector3(x, -0.47, z), new THREE.Vector3(x, BOARD_TOP, z));
  }
}

const fitProbe = new THREE.Vector3();
// Built further down; frameBoard() tells it how far the camera is so the fog
// always starts behind the board.
let world = null;

function projectedExtent(dir, distance) {
  camera.position.copy(controls.target).addScaledVector(dir, distance);
  camera.lookAt(controls.target);
  camera.updateMatrixWorld();
  let x = 0;
  let y = 0;
  for (const point of FIT_POINTS) {
    fitProbe.copy(point).project(camera);
    x = Math.max(x, Math.abs(fitProbe.x));
    y = Math.max(y, Math.abs(fitProbe.y));
  }
  return { x, y };
}

// A short screen (a phone held sideways) has the bars stacked over the view.
// A tall screen keeps the old framing: the board sits under the bars anyway.
const isShortScreen = () => window.innerHeight <= 620;

/**
 * The bars at the top of the screen (brand, keys, opponent row, clocks) cover a
 * band of the view. On a short screen the board is fitted into the free space
 * under that band, so a panel never sits on the pieces.
 */
function hudBand() {
  const h = window.innerHeight;
  let top = 0;
  for (const el of [document.querySelector('.topbar'), document.querySelector('.modebar')]) {
    if (!el) continue;
    const box = el.getBoundingClientRect();
    if (box.height > 0) top = Math.max(top, box.bottom);
  }
  const clocksEl = document.getElementById('clocks');
  if (clocksEl && !clocksEl.hidden) {
    const box = clocksEl.getBoundingClientRect();
    if (box.height > 0 && box.top < h * 0.35) top = Math.max(top, box.bottom);
  }
  const bottom = 12;
  top = Math.min(Math.max(top + 8, 0), h * 0.45);
  const height = Math.max(120, h - top - bottom);
  return { top, height, shift: top + height / 2 - h / 2 };
}

/** Move the view down into the free band, on a short screen only. */
function applyHudOffset() {
  if (!isShortScreen()) {
    camera.clearViewOffset();
    return null;
  }
  const band = hudBand();
  const w = window.innerWidth;
  const h = window.innerHeight;
  if (Math.abs(band.shift) < 0.5) camera.clearViewOffset();
  else camera.setViewOffset(w, h, 0, -band.shift, w, h);
  return band;
}

function fitDistance(dir) {
  const band = isShortScreen() ? hudBand() : null;
  const yLimit = band ? Math.max(0.25, fitMargin * (band.height / window.innerHeight) * 0.97) : fitMargin;
  // The projected extent shrinks monotonically with distance, so bisect.
  let near = 4;
  let far = 80;
  for (let i = 0; i < 22; i++) {
    const mid = (near + far) / 2;
    const extent = projectedExtent(dir, mid);
    if (extent.x > fitMargin || extent.y > yLimit) near = mid;
    else far = mid;
  }
  return far;
}

// The framing the game has always used; kept wherever it already fits.
const DEFAULT_DISTANCE = camera.position.distanceTo(controls.target);

function frameBoard({ force = false } = {}) {
  // Fit to the space the bars leave free, and move the view down into it.
  applyHudOffset();
  // Orient the camera at the board first: the probe below only moves it along
  // the view axis, which assumes the current orientation is correct.
  controls.update();

  const offset = camera.position.clone().sub(controls.target);
  if (offset.lengthSq() < 1e-6) offset.set(0.5, 9.95, 12.4);
  const dir = offset.clone().normalize();
  const current = offset.length();

  const needed = fitDistance(dir);
  controls.maxDistance = Math.max(24, needed * 1.15);

  // Never pull in past the familiar framing, and never leave the board
  // cropped: a wide window keeps the original view, a narrow one backs off.
  const distance = Math.max(force ? DEFAULT_DISTANCE : current, needed);
  camera.position.copy(controls.target).addScaledVector(dir, distance);
  controls.update();
  if (world) world.setViewDistance(distance);
}

fitMargin = PHONE ? 0.975 : FIT_MARGIN;
frameBoard({ force: true });

/* ------------------------------------------------------------------ *
 * Board, markers and the room around them
 * ------------------------------------------------------------------ */
const board = buildBoard(scene);
const markers = createMarkers(scene);
world = createWorld({ scene, renderer, board, phone: PHONE, lowPower });

/* ------------------------------------------------------------------ *
 * Bloom (Neon Arcade only, and never on a phone)
 * ------------------------------------------------------------------ */
let composer = null;
let bloomPass = null;

function ensureComposer() {
  if (composer) return composer;
  composer = new EffectComposer(renderer);
  composer.setPixelRatio(pixelRatio);
  composer.setSize(window.innerWidth, window.innerHeight);
  composer.addPass(new RenderPass(scene, camera));
  bloomPass = new UnrealBloomPass(
    new THREE.Vector2(window.innerWidth, window.innerHeight),
    0.45,
    0.7,
    0.85,
  );
  composer.addPass(bloomPass);
  composer.addPass(new OutputPass());
  return composer;
}

/* ------------------------------------------------------------------ *
 * Animation runner
 * ------------------------------------------------------------------ */
const anim = {
  items: [],
  add(duration, onUpdate, opts = {}) {
    const item = {
      t: 0,
      delay: opts.delay || 0,
      duration,
      onUpdate,
      onComplete: opts.onComplete || null,
      ease: opts.ease || easeInOutCubic,
    };
    this.items.push(item);
    return item;
  },
  update(dt) {
    for (let i = this.items.length - 1; i >= 0; i--) {
      const item = this.items[i];
      if (item.delay > 0) {
        item.delay -= dt;
        if (item.delay > 0) continue;
      }
      item.t += dt;
      const raw = item.duration <= 0 ? 1 : Math.min(1, item.t / item.duration);
      item.onUpdate(item.ease(raw), raw);
      if (raw >= 1) {
        this.items.splice(i, 1);
        if (item.onComplete) item.onComplete();
      }
    }
  },
};

const idleQueue = [];
function whenIdle(cb) {
  if (anim.items.length === 0) cb();
  else idleQueue.push(cb);
}
function drainIdle() {
  if (anim.items.length) return;
  while (idleQueue.length) idleQueue.shift()();
}

/* ------------------------------------------------------------------ *
 * Camera shake
 * ------------------------------------------------------------------ */
let shakeMag = 0;
const lastShake = new THREE.Vector3();
let shakeApplied = false;

function addShake(mag) {
  shakeMag = Math.max(shakeMag, mag);
}

function applyShake(dt) {
  if (shakeApplied) {
    camera.position.sub(lastShake);
    shakeApplied = false;
  }
  if (shakeMag < 0.0006) {
    shakeMag = 0;
    return;
  }
  lastShake.set(
    (Math.random() - 0.5) * shakeMag,
    (Math.random() - 0.5) * shakeMag,
    (Math.random() - 0.5) * shakeMag,
  );
  camera.position.add(lastShake);
  shakeApplied = true;
  shakeMag *= Math.pow(0.0022, Math.min(dt, 0.05));
}

/* ------------------------------------------------------------------ *
 * Impact effects (used by every capture)
 * ------------------------------------------------------------------ */
function impact(pos, color) {
  sfx.capture();

  // Shockwave ring.
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0xffd79a,
    transparent: true,
    opacity: 0.85,
    side: THREE.DoubleSide,
    depthWrite: false,
    toneMapped: false,
  });
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.16, 0.28, 40), ringMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.copy(pos);
  ring.position.y = 0.035;
  scene.add(ring);
  anim.add(
    0.6,
    (e, k) => {
      ring.scale.setScalar(1 + k * 3.4);
      ringMat.opacity = 0.8 * (1 - k) * (1 - k);
    },
    {
      ease: easeOutCubic,
      onComplete: () => {
        scene.remove(ring);
        ring.geometry.dispose();
        ringMat.dispose();
      },
    },
  );

  // Debris shards.
  const count = 22;
  const geo = new THREE.TetrahedronGeometry(0.075, 0);
  const mat = new THREE.MeshStandardMaterial({
    color: color === WHITE ? 0xfff1da : 0x9fb0cc,
    roughness: 0.35,
    metalness: 0.45,
    transparent: true,
    opacity: 1,
    emissive: 0xff9a4d,
    emissiveIntensity: 0.3,
  });
  const inst = new THREE.InstancedMesh(geo, mat, count);
  inst.frustumCulled = false;
  const dummy = new THREE.Object3D();
  const parts = [];
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const speed = 1.3 + Math.random() * 2.8;
    parts.push({
      origin: new THREE.Vector3(pos.x, 0.3 + Math.random() * 0.25, pos.z),
      vel: new THREE.Vector3(Math.cos(a) * speed, 2.4 + Math.random() * 2.8, Math.sin(a) * speed),
      spin: new THREE.Vector3(Math.random() * 9, Math.random() * 9, Math.random() * 9),
      rot: new THREE.Euler(Math.random() * 3, Math.random() * 3, Math.random() * 3),
      scale: 0.45 + Math.random() * 0.95,
    });
  }
  scene.add(inst);
  const life = 1.0;
  anim.add(
    life,
    (e, k) => {
      const t = k * life;
      for (let i = 0; i < count; i++) {
        const p = parts[i];
        dummy.position.set(
          p.origin.x + p.vel.x * t,
          Math.max(0.02, p.origin.y + p.vel.y * t - 5.2 * t * t),
          p.origin.z + p.vel.z * t,
        );
        dummy.rotation.set(
          p.rot.x + p.spin.x * t,
          p.rot.y + p.spin.y * t,
          p.rot.z + p.spin.z * t,
        );
        dummy.scale.setScalar(Math.max(0.001, p.scale * (1 - k * k)));
        dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);
      }
      inst.instanceMatrix.needsUpdate = true;
      mat.opacity = Math.max(0, 1 - k * 1.4);
    },
    {
      ease: (k) => k,
      onComplete: () => {
        scene.remove(inst);
        geo.dispose();
        mat.dispose();
      },
    },
  );

  // Flash light.
  const flash = new THREE.PointLight(0xffb774, 0, 9, 2);
  flash.position.copy(pos);
  flash.position.y = 0.85;
  scene.add(flash);
  anim.add(
    0.34,
    (e, k) => {
      flash.intensity = 55 * (1 - k) * (1 - k);
    },
    {
      ease: (k) => k,
      onComplete: () => scene.remove(flash),
    },
  );

  addShake(0.34);
}

/* ------------------------------------------------------------------ *
 * Piece lifecycle
 * ------------------------------------------------------------------ */
const pieces = new Map();
let state = createInitialState();
let selected = null;
let legalForSelected = [];
// Each entry is the position and the clocks before one move, so Undo can put
// both back.
let undoStack = [];
let busy = false;
let gameOver = false;
let pendingPromotion = null;

// Computer opponent state.
let aiLevel = null; // null = hot-seat, otherwise 'easy' | 'medium' | 'hard'
let aiThinking = false;
let aiTimer = null;
let aiWorker = null;
let aiSeq = 0;
let aiPending = 0;

function disposePiece(mesh) {
  mesh.traverse((o) => {
    if (o.isMesh && o.material && o.material.userData && o.material.userData.__cloned) {
      o.material.dispose();
    }
  });
}

function animatePiece(mesh, from, to, { arc = 0.42, duration = 0.42 } = {}) {
  anim.add(
    duration,
    (e, k) => {
      mesh.position.x = from.x + (to.x - from.x) * e;
      mesh.position.z = from.z + (to.z - from.z) * e;
      mesh.position.y = Math.sin(Math.PI * k) * arc;
    },
    {
      onComplete: () => {
        mesh.position.copy(to);
      },
    },
  );
}

function baseScaleOf(mesh) {
  return mesh.userData.baseScale || new THREE.Vector3(1, 1, 1);
}

function setScaled(mesh, factor) {
  const base = baseScaleOf(mesh);
  mesh.scale.set(base.x * factor, base.y * factor, base.z * factor);
}

function popIn(mesh) {
  mesh.scale.setScalar(0.001);
  anim.add(0.34, (e) => setScaled(mesh, Math.max(0.001, e)), { ease: easeOutBack });
}

function destroyPiece(mesh, { delay = 0, attacker = null } = {}) {
  const start = mesh.position.clone();
  const dir = attacker ? start.clone().sub(attacker).setY(0) : new THREE.Vector3(0, 0, 1);
  if (dir.lengthSq() < 1e-5) dir.set(0, 0, 1);
  dir.normalize();
  const color = mesh.userData.color;

  const materials = [];
  mesh.traverse((o) => {
    if (o.isMesh) {
      o.material = o.material.clone();
      o.material.userData.__cloned = true;
      o.material.transparent = true;
      o.material.depthWrite = false;
      materials.push(o.material);
    }
  });

  // Burst exactly when the attacker arrives.
  anim.add(0.0001, () => {}, { delay, onComplete: () => impact(start, color) });

  anim.add(
    0.66,
    (e, k) => {
      mesh.position.copy(start).addScaledVector(dir, e * 0.42);
      mesh.position.y = start.y + Math.sin(Math.min(1, k * 1.15) * Math.PI * 0.5) * 0.62;
      mesh.rotation.set(e * 5.4, e * 4.1, e * 3.2);
      const s = Math.max(0.001, 1 - k * k * 1.1);
      mesh.scale.setScalar(s);
      const fade = Math.max(0, 1 - k * 1.3);
      for (const m of materials) m.opacity = fade;
    },
    {
      delay,
      ease: easeOutQuad,
      onComplete: () => {
        scene.remove(mesh);
        disposePiece(mesh);
      },
    },
  );
}

function syncPieces(next, { move = null, animate = true } = {}) {
  const alive = new Set();
  const entries = [];
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      const p = next.board[y][x];
      if (!p) continue;
      alive.add(p.id);
      entries.push({ piece: p, sq: { x, y } });
    }
  }

  // Pieces that no longer exist: captures get the full destruction, others vanish.
  for (const [id, mesh] of pieces) {
    if (alive.has(id)) continue;
    pieces.delete(id);
    if (animate && move && move.captured && move.captured.id === id) {
      destroyPiece(mesh, { delay: 0.19, attacker: squareToWorld(move.from) });
    } else {
      scene.remove(mesh);
      disposePiece(mesh);
    }
  }

  for (const { piece, sq } of entries) {
    const target = squareToWorld(sq);
    let mesh = pieces.get(piece.id);

    if (!mesh) {
      mesh = createPieceMesh(piece.type, piece.color);
      scene.add(mesh);
      pieces.set(piece.id, mesh);

      const isPromotion = animate && move && move.promotion && move.to.x === sq.x && move.to.y === sq.y;
      if (isPromotion) {
        mesh.position.copy(squareToWorld(move.from));
        mesh.scale.setScalar(0.001);
        anim.add(0.3, (e) => setScaled(mesh, Math.max(0.001, e)), { ease: easeOutBack });
        animatePiece(mesh, squareToWorld(move.from), target, { arc: 0.5, duration: 0.4 });
      } else {
        mesh.position.copy(target);
        if (animate) popIn(mesh);
      }
      continue;
    }

    if (!animate) {
      mesh.position.copy(target);
      mesh.scale.copy(baseScaleOf(mesh));
      mesh.rotation.set(0, 0, 0);
      mesh.traverse((o) => {
        if (o.isMesh && o.material.transparent) {
          o.material.opacity = 1;
          o.material.depthWrite = true;
        }
      });
      continue;
    }

    if (mesh.position.distanceToSquared(target) > 0.0004) {
      const from = mesh.position.clone();
      animatePiece(mesh, from, target, { arc: piece.type === 'n' ? 0.8 : 0.4 });
    }
  }
}

/* ------------------------------------------------------------------ *
 * HUD
 * ------------------------------------------------------------------ */
const turnEl = document.getElementById('turn');
const turnLabel = document.getElementById('turnLabel');
const capWhite = document.getElementById('capWhite');
const capBlack = document.getElementById('capBlack');
const undoBtn = document.getElementById('undoBtn');
const hintBtn = document.getElementById('hintBtn');
const newBtn = document.getElementById('newBtn');
const endOverlay = document.getElementById('endOverlay');
const promoOverlay = document.getElementById('promoOverlay');
const toastEl = document.getElementById('toast');
const legendEl = document.querySelector('.legend');
const modeGroup = document.getElementById('modeGroup');
const muteBtn = document.getElementById('muteBtn');
const moveListEl = document.getElementById('moveList');
const resignBtn = document.getElementById('resignBtn');
const flipBtn = document.getElementById('flipBtn');
const clocksEl = document.getElementById('clocks');
const clockW = document.getElementById('clockW');
const clockB = document.getElementById('clockB');
const clockWTime = document.getElementById('clockWTime');
const clockBTime = document.getElementById('clockBTime');
const loaderEl = document.getElementById('loader');
const pauseOverlay = document.getElementById('pauseOverlay');
const pauseNote = document.getElementById('pauseNote');
const endStats = document.getElementById('endStats');

const GLYPHS = {
  w: { k: '♔', q: '♕', r: '♖', b: '♗', n: '♘', p: '♙' },
  b: { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' },
};
const START_COUNTS = { p: 8, n: 2, b: 2, r: 2, q: 1, k: 1 };
const LOSS_ORDER = ['q', 'r', 'b', 'n', 'p'];

const gothicCheckEl = document.getElementById('gothicCheck');
const gothicCheckText = document.getElementById('gothicCheckText');
let gothicCheckTimer = null;

function showGothicCheck(text = 'Check') {
  if (!gothicCheckEl) return;
  if (gothicCheckText) gothicCheckText.textContent = text;
  gothicCheckEl.classList.toggle('mate', text !== 'Check');
  gothicCheckEl.classList.remove('show');
  // Force a reflow so the bubble replays its pop-in on every call.
  void gothicCheckEl.offsetWidth;
  gothicCheckEl.classList.add('show');
  clearTimeout(gothicCheckTimer);
  const hold = text === 'Check' ? 2300 : 2700;
  gothicCheckTimer = setTimeout(() => gothicCheckEl.classList.remove('show'), hold);
}

const splashEl = document.getElementById('gothicSplash');
const splashText = document.getElementById('gothicSplashText');
let splashTimer = null;

/** Big gothic word over the board: START when a game begins, GO at a mate. */
function showSplash(text, hold = 1600) {
  if (!splashEl) return;
  if (splashText) splashText.textContent = text;
  splashEl.classList.remove('show');
  void splashEl.offsetWidth;
  splashEl.classList.add('show');
  clearTimeout(splashTimer);
  splashTimer = setTimeout(() => splashEl.classList.remove('show'), hold);
}

function hideGothicCheck() {
  if (!gothicCheckEl) return;
  clearTimeout(gothicCheckTimer);
  gothicCheckEl.classList.remove('show');
}

let toastTimer = null;
function toast(message) {
  toastEl.textContent = message;
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2100);
}

function renderCaptured(color, el) {
  const counts = { ...START_COUNTS };
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      const p = state.board[y][x];
      if (p && p.color === color) counts[p.type] -= 1;
    }
  }
  let html = '';
  for (const type of LOSS_ORDER) {
    for (let i = 0; i < counts[type]; i++) {
      html += `<span class="${color === WHITE ? 'light' : 'dark'}">${GLYPHS[color][type]}</span>`;
    }
  }
  el.innerHTML = html || '<span class="empty">none</span>';
}

const checkNow = () => inCheck(state, state.turn);

function renderMoveList() {
  if (!moveListEl) return;
  const history = state.history || [];
  let html = '';
  for (let i = 0; i < history.length; i += 2) {
    const number = i / 2 + 1;
    const white = history[i];
    const black = history[i + 1];
    html += `<li><span class="num">${number}.</span><span class="w">${white.san || ''}</span><span class="b">${
      black ? black.san || '' : ''
    }</span></li>`;
  }
  moveListEl.innerHTML = html || '<li class="empty-row">No moves yet</li>';
  moveListEl.scrollTop = moveListEl.scrollHeight;
}

function updateHud() {
  const isWhite = state.turn === WHITE;
  const thinking = aiThinking && !gameOver;
  const myTurn = !aiLevel || state.turn === playerColor;
  turnLabel.textContent = thinking
    ? 'Computer is thinking…'
    : aiLevel
      ? myTurn
        ? 'Your move'
        : 'Computer to move'
      : `${isWhite ? 'White' : 'Black'} to move`;
  turnEl.classList.toggle('black', !isWhite);
  turnEl.classList.toggle('thinking', thinking);
  turnEl.classList.toggle('check', checkNow() && !gameOver);
  renderCaptured(WHITE, capWhite);
  renderCaptured(BLACK, capBlack);
  undoBtn.disabled = (busy && !aiThinking) || !canUndo();
  if (hintBtn) {
    hintBtn.disabled = busy || gameOver || !!pendingPromotion || (!!aiLevel && state.turn !== playerColor);
  }
  if (resignBtn) resignBtn.disabled = gameOver;
  renderMoveList();
  renderClocks();
  if (legendEl) {
    const side = playerColor === WHITE ? 'White' : 'Black';
    legendEl.textContent = aiLevel
      ? `You play ${side} · Drag to orbit · Scroll to zoom · Tap a piece, then a highlighted square`
      : 'Drag to orbit · Scroll to zoom · Tap a piece, then a highlighted square · Esc to pause';
  }
}

/* ------------------------------------------------------------------ *
 * King glow on check
 * ------------------------------------------------------------------ */
const CHECK_RED = 0xff3322;
const checkLight = new THREE.PointLight(CHECK_RED, 0, 4.5, 2);
checkLight.visible = false;
scene.add(checkLight);

// The glowing king gets its own copy of the material, so the other pieces keep
// their normal finish. The copy is thrown away when the check ends.
let kingGlow = null; // { mesh, material, base }

function clearKingGlow() {
  checkLight.visible = false;
  checkLight.intensity = 0;
  if (!kingGlow) return;
  const { mesh, material, base } = kingGlow;
  mesh.material = base;
  material.dispose();
  kingGlow = null;
}

/** Red emissive king plus a red spill light while the side to move is in check. */
function updateKingGlow() {
  if (!checkNow() || gameOver) {
    clearKingGlow();
    return;
  }
  const sq = findKing(state.board, state.turn);
  const piece = sq ? state.board[sq.y][sq.x] : null;
  const mesh = piece ? pieces.get(piece.id) : null;
  if (!mesh) {
    clearKingGlow();
    return;
  }
  if (!kingGlow || kingGlow.mesh !== mesh) {
    clearKingGlow();
    const base = mesh.material;
    const material = base.clone();
    material.emissive = new THREE.Color(CHECK_RED);
    material.emissiveIntensity = 1;
    mesh.material = material;
    kingGlow = { mesh, material, base };
  }
  checkLight.visible = true;
  checkLight.position.set(sq.x - 3.5, 1.05, sq.y - 3.5);
}

/** Breathe the red glow so it reads as a warning, not a paint job. */
function pulseKingGlow(time) {
  if (!kingGlow) return;
  const wave = 0.5 + 0.3 * Math.sin(time * 3.6);
  kingGlow.material.emissiveIntensity = wave;
  checkLight.intensity = 5 + 14 * wave;
}

function refreshMarkers() {
  markers.clearAll();
  if (settings.lastMove && state.lastMove) {
    markers.setLastMove(state.lastMove.from, state.lastMove.to);
  }
  if (checkNow()) {
    markers.setCheck(findKing(state.board, state.turn));
  }
  updateKingGlow();
  if (selected) {
    markers.setSelect(selected);
    if (settings.moveHints) markers.showMoves(legalForSelected);
  }
}

/* ------------------------------------------------------------------ *
 * Start menu
 * ------------------------------------------------------------------ */
const menuEl = document.getElementById('menu');
const menuScreens = Array.from(menuEl.querySelectorAll('.menu-screen'));
const savesKey = document.getElementById('savesKey');
const savesNote = document.getElementById('savesNote');
const saveListEl = document.getElementById('saveList');
const soundHint = document.getElementById('soundHint');
const startGameBtn = document.getElementById('startGameBtn');
const soundSwitch = document.getElementById('soundSwitch');
const musicSwitch = document.getElementById('musicSwitch');
const hintsSwitch = document.getElementById('hintsSwitch');
const lastMoveSwitch = document.getElementById('lastMoveSwitch');
const soundRange = document.getElementById('soundRange');
const soundOut = document.getElementById('soundOut');
const musicRange = document.getElementById('musicRange');
const musicOut = document.getElementById('musicOut');
const cameraRange = document.getElementById('cameraRange');
const cameraOut = document.getElementById('cameraOut');
const themeGroup = document.getElementById('themeGroup');
const pieceGroup = document.getElementById('pieceGroup');
const shadowGroup = document.getElementById('shadowGroup');
const qualityGroup = document.getElementById('qualityGroup');
const autoRotateSwitch = document.getElementById('autoRotateSwitch');
const lightColor = document.getElementById('lightColor');
const darkColor = document.getElementById('darkColor');
const resetViewBtn = document.getElementById('resetViewBtn');
const themeFade = document.getElementById('themeFade');
const setupOpponent = document.getElementById('setupOpponent');
const setupSide = document.getElementById('setupSide');
const setupTime = document.getElementById('setupTime');
const modeSummary = document.getElementById('modeSummary');
const menuBtn = document.getElementById('menuBtn');
const hudPanelBtn = document.getElementById('hudPanelBtn');

/* On a phone the captures and moves panel starts closed and one small key
   opens it. On a desktop it is always on, so the key stays hidden. */
function setHudPanel(open) {
  document.body.classList.toggle('hud-panel-open', open);
  if (hudPanelBtn) hudPanelBtn.setAttribute('aria-expanded', String(open));
}

if (hudPanelBtn) {
  hudPanelBtn.addEventListener('click', () => {
    setHudPanel(!document.body.classList.contains('hud-panel-open'));
  });
}

const DIFFICULTY_LABEL = { easy: 'Easy', medium: 'Medium', hard: 'Hard' };
const TIME_OPTIONS = {
  none: { label: 'no clock', initialMs: 0, incrementMs: 0 },
  '5': { label: '5 minutes', initialMs: 5 * 60000, incrementMs: 0 },
  '10': { label: '10 minutes', initialMs: 10 * 60000, incrementMs: 0 },
  '3+2': { label: '3 minutes plus 2 seconds a move', initialMs: 3 * 60000, incrementMs: 2000 },
};
let menuOpen = true;
let gameStarted = false;
// The entry in the saved-game list that the game on the board belongs to.
let currentSaveId = null;
let paused = false;
let menuMode = 'pvp';
let menuSide = 'w';
let menuTime = 'none';
let playerColor = WHITE;
let aiColor = null;
let timeControl = null;
let clocks = { w: 0, b: 0 };
const LOW_TIME_MS = 10000;
let lastLowTick = { w: -1, b: -1 };
let settingsReturn = null;
let orbitActive = true;

drawOctopus(document.getElementById('octopus'));

function markActive(group, attr, value) {
  if (!group) return;
  for (const btn of group.querySelectorAll('.seg')) {
    btn.classList.toggle('active', btn.dataset[attr] === value);
  }
}

function refreshSetup() {
  markActive(setupOpponent, 'opponent', menuMode);
  markActive(setupSide, 'side', menuSide);
  markActive(setupTime, 'time', menuTime);
  const opponent =
    menuMode === 'pvp' ? 'two players on one screen' : `the computer on ${DIFFICULTY_LABEL[menuMode]}`;
  const side = menuSide === 'w' ? 'White' : menuSide === 'b' ? 'Black' : 'a random side';
  const time = TIME_OPTIONS[menuTime] ? TIME_OPTIONS[menuTime].label : 'no clock';
  modeSummary.textContent = `Play against ${opponent}, as ${side}, with ${time}.`;
}

function refreshSavesKey() {
  if (!savesKey) return;
  const count = listSaves().length;
  savesKey.hidden = count === 0;
  if (savesNote) {
    savesNote.textContent = count
      ? `${count} game${count === 1 ? '' : 's'} to resume`
      : 'No saved games';
  }
}

function timeAgo(ms) {
  if (!ms) return 'just now';
  const minutes = Math.floor((Date.now() - ms) / 60000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.floor(hours / 24);
  return days === 1 ? 'yesterday' : `${days} days ago`;
}

function describeSave(entry) {
  const title = entry.aiLevel ? `vs ${DIFFICULTY_LABEL[entry.aiLevel] || 'Computer'}` : 'Two players';
  const moves = entry.state.history ? Math.ceil(entry.state.history.length / 2) : 0;
  const parts = [`${moves} move${moves === 1 ? '' : 's'}`];
  if (entry.aiLevel) parts.push(`you are ${entry.playerColor === BLACK ? 'Black' : 'White'}`);
  parts.push(timeAgo(entry.savedAt));
  return { title, note: parts.join(' · ') };
}

/** Build the resume list on the Saved games screen. */
function refreshSaves() {
  refreshSavesKey();
  if (!saveListEl) return;
  const saves = listSaves();
  if (!saves.length) {
    saveListEl.innerHTML =
      '<p class="save-empty">No saved games yet. Start a game and it will show here.</p>';
    return;
  }
  saveListEl.innerHTML = saves
    .map((entry) => {
      const { title, note } = describeSave(entry);
      return `<div class="save-row">
        <button class="save-open" data-resume="${entry.id}">
          <span class="save-title">${title}</span>
          <span class="save-note">${note}</span>
        </button>
        <button class="save-del" data-delete="${entry.id}" aria-label="Delete saved game" title="Delete saved game">
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round">
            <path d="M5 7h14" />
            <path d="M9 7V5h6v2" />
            <path d="M7 7l1 12h8l1-12" />
          </svg>
        </button>
      </div>`;
    })
    .join('');
}

// 'auto' is a saved default with no key of its own, so show what it resolves
// to: low shadows on a phone, high on a desktop.
function runningShadows() {
  if (lowPower) return 'off'; // the light path draws no shadow map at all
  return settings.shadows === 'auto' ? (PHONE ? 'low' : 'high') : settings.shadows;
}

function refreshSettings() {
  markActive(themeGroup, 'theme', settings.theme);
  markActive(pieceGroup, 'pieces', settings.pieceStyle);
  if (qualityGroup) markActive(qualityGroup, 'quality', settings.quality);
  markActive(shadowGroup, 'shadows', runningShadows());
  if (autoRotateSwitch) autoRotateSwitch.setAttribute('aria-checked', String(settings.autoRotate));
  if (lightColor) lightColor.value = settings.lightSquare;
  if (darkColor) darkColor.value = settings.darkSquare;
  soundSwitch.setAttribute('aria-checked', String(settings.sound));
  musicSwitch.setAttribute('aria-checked', String(settings.music));
  hintsSwitch.setAttribute('aria-checked', String(settings.moveHints));
  lastMoveSwitch.setAttribute('aria-checked', String(settings.lastMove));
  soundRange.value = String(Math.round(settings.soundVolume * 100));
  musicRange.value = String(Math.round(settings.musicVolume * 100));
  cameraRange.value = String(Math.round(settings.cameraSpeed * 100));
  soundOut.textContent = `${Math.round(settings.soundVolume * 100)}%`;
  musicOut.textContent = `${Math.round(settings.musicVolume * 100)}%`;
  cameraOut.textContent = `${settings.cameraSpeed.toFixed(1)}x`;
}

function applySettings() {
  clearKingGlow();
  sfx.setMuted(!settings.sound);
  sfx.setVolume(settings.soundVolume);
  music.setVolume(settings.musicVolume);
  if (settings.music) music.start();
  else music.stop();
  const themeName = BOARD_THEMES[settings.theme] ? settings.theme : 'wood';
  world.applyTheme(themeName);
  applyBoardTheme(board.materials, themeName, settings.lightSquare, settings.darkSquare);
  applyPieceStyle({ white: whiteMaterial, black: blackMaterial }, settings.pieceStyle);
  applyQuality();
  world.setShadowQuality(runningShadows());
  controls.rotateSpeed = 0.62 * settings.cameraSpeed;
  applySoundState();
  refreshMarkers();
  if (world.bloom) ensureComposer();
}

/* ------------------------------------------------------------------ *
 * Graphics quality
 *
 * Two paths share one scene: the full one (soft shadows, bloom, extra
 * pixels) and a light one (no shadows, no bloom, 1x pixels, simple pieces).
 * The light path is chosen for phones, weak machines and by hand; the frame
 * rate watcher in the loop can also switch to it on the fly.
 * ------------------------------------------------------------------ */
let appliedLow = lowPower;
let appliedQuality = settings.quality;

function applyPixelRatio() {
  const next = computePixelRatio();
  if (next === pixelRatio) return;
  pixelRatio = next;
  renderer.setPixelRatio(pixelRatio);
  renderer.setSize(window.innerWidth, window.innerHeight);
  if (composer) {
    composer.setPixelRatio(pixelRatio);
    composer.setSize(window.innerWidth, window.innerHeight);
  }
}

function applyQuality() {
  const nextLow = wantsLowPower();
  if (nextLow !== lowPower) {
    lowPower = nextLow;
    world.setLowPower(lowPower);
  }
  if (settings.quality !== appliedQuality || nextLow !== appliedLow) {
    appliedQuality = settings.quality;
    appliedLow = nextLow;
    pixelCap = MAX_PIXEL_RATIO;
    renderScale = 1;
    if (lowPower) {
      pixelCap = Math.min(pixelCap, 1);
      if (GPU.software) renderScale = 0.72;
    }
  }
  applyPixelRatio();
}

function changeSetting(patch) {
  updateSettings(patch);
  applySettings();
  refreshSettings();
}

/** Swap theme with a 400 ms fade: out, repaint, back in. */
function swapTheme(name) {
  const apply = () => {
    const preset = BOARD_THEMES[name] || BOARD_THEMES.wood;
    updateSettings({ theme: name, lightSquare: preset.light, darkSquare: preset.dark });
    applySettings();
    refreshSettings();
  };
  if (!themeFade) {
    apply();
    return;
  }
  themeFade.classList.add('on');
  setTimeout(() => {
    apply();
    themeFade.classList.remove('on');
  }, 200);
}

function resetView() {
  const base =
    gameStarted && playerColor === BLACK ? WHITE_VIEW.clone().applyAxisAngle(Y_AXIS, Math.PI) : WHITE_VIEW.clone();
  const dir = base.clone().normalize();
  const end = controls.target.clone().addScaledVector(dir, Math.max(DEFAULT_DISTANCE, fitDistance(dir)));
  swoopCamera(end, 0.9);
  sfx.select();
}

function showMenuScreen(name) {
  for (const screen of menuScreens) {
    const active = screen.dataset.screen === name;
    screen.hidden = !active;
    screen.classList.toggle('enter', active);
  }
  if (name === 'setup') refreshSetup();
  if (name === 'settings') refreshSettings();
  if (name === 'feedback') paintFeedback();
  if (name === 'saves') refreshSaves();
  if (name === 'main') refreshSavesKey();
}

function openMenu(screen = 'main') {
  menuOpen = true;
  paused = false;
  pauseOverlay.hidden = true;
  menuEl.hidden = false;
  menuEl.classList.remove('closing');
  document.body.classList.add('menu-open');
  showMenuScreen(screen);
  orbitActive = !gameStarted;
}

function closeMenu() {
  menuOpen = false;
  menuEl.hidden = true;
  menuEl.classList.remove('closing');
  document.body.classList.remove('menu-open');
}

function closeMenuWithFade() {
  menuOpen = false;
  document.body.classList.remove('menu-open');
  menuEl.classList.add('closing');
  setTimeout(() => {
    menuEl.hidden = true;
    menuEl.classList.remove('closing');
  }, 380);
}

function updateModeBar() {
  for (const btn of modeGroup.querySelectorAll('.seg')) {
    const value = btn.dataset.level === 'human' ? null : btn.dataset.level;
    btn.classList.toggle('active', value === aiLevel);
  }
}

function startNewGame() {
  const level = menuMode === 'pvp' ? null : menuMode;
  const chosen = menuSide === 'random' ? (Math.random() < 0.5 ? WHITE : BLACK) : menuSide === 'b' ? BLACK : WHITE;

  aiLevel = level;
  playerColor = level ? chosen : WHITE;
  aiColor = level ? opposite(playerColor) : null;
  timeControl = TIME_OPTIONS[menuTime] ? { ...TIME_OPTIONS[menuTime] } : null;
  gameStarted = true;
  paused = false;
  gameOver = false;
  // A new game gets its own place in the list, so the old game stays resumable.
  currentSaveId = null;
  closeMenuWithFade();
  updateModeBar();
  resetGame();
  orientCamera(playerColor, 1);
  updateHud();
  maybeTriggerAI();
  setTimeout(() => {
    showSplash('START');
    sfx.start();
  }, 220);
}

function continueGame(id) {
  const save = id ? getSave(id) : null;
  if (!save) return;
  currentSaveId = save.id;
  state = save.state;
  state.keys = state.keys || [positionKey(state)];
  let highestId = 0;
  for (const row of state.board) {
    for (const piece of row) {
      if (piece && piece.id > highestId) highestId = piece.id;
    }
  }
  reservePieceIds(highestId);
  undoStack = [];
  aiLevel = save.aiLevel || null;
  playerColor = save.playerColor || WHITE;
  aiColor = aiLevel ? opposite(playerColor) : null;
  timeControl = save.timeControl || null;
  clocks = save.clocks || { w: 0, b: 0 };
  menuMode = save.menuMode || (aiLevel || 'pvp');
  menuSide = save.menuSide || 'w';
  menuTime = save.menuTime || 'none';
  gameStarted = true;
  paused = false;
  gameOver = false;
  clearSelection();
  hideGothicCheck();
  updateModeBar();
  closeMenuWithFade();
  syncPieces(state, { animate: false });
  refreshMarkers();
  orientCamera(playerColor, 0.9);
  renderClocks();
  updateHud();
  maybeTriggerAI();
}

function openPause() {
  if (!gameStarted || gameOver) return;
  paused = true;
  pauseNote.textContent = timeControl && timeControl.initialMs ? 'The clock is stopped.' : 'Take your time.';
  pauseOverlay.hidden = false;
  clearSelection();
}

function closePause() {
  paused = false;
  pauseOverlay.hidden = true;
}

function formatClock(ms) {
  const total = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

function renderClocks() {
  const on = !!(timeControl && timeControl.initialMs);
  clocksEl.hidden = !on;
  if (!on) return;
  clockWTime.textContent = formatClock(clocks.w);
  clockBTime.textContent = formatClock(clocks.b);
  clockW.classList.toggle('active', state.turn === WHITE && !gameOver);
  clockB.classList.toggle('active', state.turn === BLACK && !gameOver);
  clockW.classList.toggle('low', clocks.w > 0 && clocks.w < 20000);
  clockB.classList.toggle('low', clocks.b > 0 && clocks.b < 20000);
}

function resetClocks() {
  const initial = timeControl && timeControl.initialMs ? timeControl.initialMs : 0;
  clocks = { w: initial, b: initial };
  lastLowTick = { w: -1, b: -1 };
  renderClocks();
}

function tickClocks(dt) {
  if (!timeControl || !timeControl.initialMs) return;
  if (!gameStarted || gameOver || paused || menuOpen || pendingPromotion) return;
  const side = state.turn;
  clocks[side] = Math.max(0, clocks[side] - dt * 1000);
  if (clocks[side] === 0) {
    gameOver = true;
    busy = false;
    cancelAI();
    dropCurrentSave();
    renderClocks();
    updateHud();
    sfx.flag();
    showEnd({ over: true, check: false, winner: opposite(side), reason: 'timeout' });
    return;
  }
  // One quiet tick per second in the last ten seconds.
  const secondsLeft = Math.ceil(clocks[side] / 1000);
  if (clocks[side] <= LOW_TIME_MS && secondsLeft !== lastLowTick[side]) {
    lastLowTick[side] = secondsLeft;
    sfx.clockTick();
  }
  renderClocks();
}

function dropCurrentSave() {
  if (!currentSaveId) return;
  deleteSave(currentSaveId);
  currentSaveId = null;
  refreshSavesKey();
}

/** Keep the game on the board in the resume list, one entry per game. */
function persist() {
  if (!gameStarted) return;
  if (gameOver) {
    dropCurrentSave();
    return;
  }
  if (!currentSaveId) currentSaveId = newSaveId();
  putSave(currentSaveId, {
    state,
    clocks,
    timeControl,
    aiLevel,
    playerColor,
    menuMode,
    menuSide,
    menuTime,
  });
  refreshSavesKey();
}

const WHITE_VIEW = new THREE.Vector3(0.5, VIEW_HEIGHT, VIEW_DEPTH);
const Y_AXIS = new THREE.Vector3(0, 1, 0);
let swooping = false;

function swoopCamera(end, duration = 1) {
  orbitActive = false;
  const start = camera.position.clone();
  swooping = true;
  anim.add(
    Math.max(0.001, duration),
    (e) => {
      camera.position.lerpVectors(start, end, e);
      camera.lookAt(controls.target);
    },
    {
      ease: easeInOutCubic,
      onComplete: () => {
        swooping = false;
        controls.update();
      },
    },
  );
}

function orientCamera(color, duration = 1) {
  const base = color === BLACK ? WHITE_VIEW.clone().applyAxisAngle(Y_AXIS, Math.PI) : WHITE_VIEW.clone();
  const dir = base.clone().normalize();
  const needed = fitDistance(dir);
  const end = controls.target.clone().addScaledVector(dir, Math.max(DEFAULT_DISTANCE, needed));
  swoopCamera(end, duration);
}

function updateOrbit(dt) {
  if (!settings.autoRotate || !orbitActive || !menuOpen || swooping) return;
  const offset = camera.position.clone().sub(controls.target);
  const angle = Math.atan2(offset.x, offset.z) + dt * 0.08;
  const radius = Math.hypot(offset.x, offset.z);
  camera.position.set(
    controls.target.x + Math.sin(angle) * radius,
    camera.position.y,
    controls.target.z + Math.cos(angle) * radius,
  );
  camera.lookAt(controls.target);
}

const DEMO_MOVES = [
  'e2e4', 'c7c5', 'g1f3', 'd7d6', 'd2d4', 'c5d4', 'f3d4', 'g8f6',
  'b1c3', 'a7a6', 'f1e2', 'e7e5', 'd4b3', 'f8e7', 'e1g1', 'e8g8',
];

function loadDemoPosition() {
  let demo = createInitialState();
  for (const uci of DEMO_MOVES) {
    const from = { x: FILES.indexOf(uci[0]), y: 8 - Number(uci[1]) };
    const to = { x: FILES.indexOf(uci[2]), y: 8 - Number(uci[3]) };
    const move = legalMoves(demo).find(
      (m) => m.from.x === from.x && m.from.y === from.y && m.to.x === to.x && m.to.y === to.y,
    );
    if (!move) break;
    demo = applyMove(demo, move);
  }
  state = demo;
  undoStack = [];
  selected = null;
  legalForSelected = [];
  syncPieces(state, { animate: false });
  markers.clearAll();
  clearKingGlow();
}

function applySoundState() {
  const on = !sfx.muted;
  if (soundSwitch) soundSwitch.setAttribute('aria-checked', String(on));
  muteBtn.classList.toggle('muted', !on);
  muteBtn.setAttribute('aria-label', on ? 'Mute sound' : 'Unmute sound');
  muteBtn.setAttribute('title', on ? 'Mute sound' : 'Unmute sound');
  refreshSoundHint();
}

// The browser keeps sound asleep until the first click or key press.
// Tell the player why the menu is quiet, and drop the note once sound is live.
function refreshSoundHint() {
  if (!soundHint) return;
  soundHint.hidden = !settings.sound || sfx.live;
  if (coarsePointer) soundHint.textContent = 'Tap or press a key to turn on sound';
}

function setSound(on) {
  updateSettings({ sound: !!on });
  sfx.setMuted(!on);
  if (on) sfx.select();
  applySoundState();
  refreshSettings();
}

/* ------------------------------------------------------------------ *
 * Game flow
 * ------------------------------------------------------------------ */
const raycaster = new THREE.Raycaster();
const pointerNdc = new THREE.Vector2();
const boardPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const hitPoint = new THREE.Vector3();

function pickSquare(event) {
  const rect = canvas.getBoundingClientRect();
  pointerNdc.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
  pointerNdc.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera(pointerNdc, camera);
  if (!raycaster.ray.intersectPlane(boardPlane, hitPoint)) return null;
  return worldToSquare(hitPoint);
}

function selectSquare(sq) {
  selected = sq;
  legalForSelected = legalMoves(state, state.turn, sq);
  markers.setSelect(sq);
  markers.showMoves(legalForSelected);
  sfx.select();
}

function clearSelection() {
  selected = null;
  legalForSelected = [];
  markers.setSelect(null);
  markers.clearMoves();
}

function play(move) {
  undoStack.push({ state, clocks: { ...clocks } });
  const before = state;
  const next = applyMove(before, move);
  const status = gameStatus(next);
  move.san = moveToSan(before, move, status);
  state = next;

  clearSelection();
  clearHint();
  hideGothicCheck();
  busy = true;

  if (move.castle) sfx.castle();
  else sfx.move();
  if (move.promotion) setTimeout(() => sfx.promote(), 240);

  if (timeControl && timeControl.incrementMs) {
    clocks[move.piece.color] += timeControl.incrementMs;
    renderClocks();
  }
  syncPieces(state, { move, animate: true });
  refreshMarkers();
  updateHud();
  persist();

  whenIdle(() => {
    busy = false;
    if (status.over) {
      gameOver = true;
      dropCurrentSave();
    }
    updateHud();
    if (status.over) {
      if (status.reason === 'checkmate') {
        // Hold the bubble on the board for a moment before the end panel
        // covers it, so a mate gets the same flourish as a check.
        showGothicCheck('Checkmate');
        setTimeout(() => {
          if (gameOver && endOverlay.hidden) showEnd(status);
        }, 1100);
      } else {
        showEnd(status);
      }
    } else if (status.check) {
      showGothicCheck();
      sfx.check();
    }
    maybeTriggerAI();
  });
}

function chooseMove(candidates) {
  if (candidates.length > 1) {
    pendingPromotion = candidates;
    promoOverlay.hidden = false;
    return;
  }
  play(candidates[0]);
}

function handleClick(event) {
  if (busy || gameOver || paused || pendingPromotion || endOverlay.hidden === false) return;
  if (aiLevel && state.turn !== playerColor) return;

  const sq = pickSquare(event);
  if (!sq) {
    clearSelection();
    return;
  }

  if (selected) {
    const candidates = legalForSelected.filter((m) => m.to.x === sq.x && m.to.y === sq.y);
    if (candidates.length) {
      chooseMove(candidates);
      return;
    }
  }

  const piece = state.board[sq.y][sq.x];
  if (piece && piece.color === state.turn) {
    selectSquare(sq);
  } else {
    clearSelection();
  }
}

function handleHover(event) {
  if (busy || gameOver) return;
  const sq = pickSquare(event);
  markers.setHover(sq);
  canvas.style.cursor = sq ? 'pointer' : 'grab';
}

function countMoves() {
  return Math.ceil((state.history ? state.history.length : 0) / 2);
}

let lastResult = null;

function showEnd(status) {
  const title = document.getElementById('endTitle');
  const detail = document.getElementById('endDetail');
  const winnerName = status.winner === WHITE ? 'White' : 'Black';

  if (status.reason === 'checkmate') {
    title.textContent = 'Checkmate';
    detail.textContent = `${winnerName} wins`;
  } else if (status.reason === 'stalemate') {
    title.textContent = 'Stalemate';
    detail.textContent = 'No legal moves — it is a draw';
  } else if (status.reason === 'resign') {
    title.textContent = 'Resigned';
    detail.textContent = `${winnerName} wins`;
  } else if (status.reason === 'timeout') {
    title.textContent = 'Time';
    detail.textContent = `${winnerName} wins on time`;
  } else {
    title.textContent = 'Draw';
    detail.textContent = status.reason.charAt(0).toUpperCase() + status.reason.slice(1);
  }

  const moves = countMoves();
  if (endStats) {
    const parts = [`${moves} move${moves === 1 ? '' : 's'}`];
    if (timeControl && timeControl.initialMs) parts.push(`${formatClock(clocks.w)} vs ${formatClock(clocks.b)}`);
    endStats.textContent = parts.join(' · ');
  }

  lastResult = { title: title.textContent, detail: detail.textContent, moves };
  gameOver = true;
  dropCurrentSave();
  if (status.reason === 'checkmate') {
    // The check word steps aside for the splash, then the result panel follows.
    hideGothicCheck();
    showSplash('GAME OVER', 1600);
    setTimeout(() => sfx.go(), 160);
    // Let the word stand alone for a moment before the panel covers it.
    setTimeout(() => {
      endOverlay.hidden = false;
    }, 1750);
  } else {
    endOverlay.hidden = false;
    if (status.reason !== 'timeout') {
      // A flag fall already has its own soft cue, so do not stack the end sting on it.
      setTimeout(() => sfx.end(false), 260);
    }
  }
}

function resetGame() {
  anim.items.length = 0;
  idleQueue.length = 0;
  for (const [, mesh] of pieces) {
    scene.remove(mesh);
    disposePiece(mesh);
  }
  pieces.clear();
  state = createInitialState();
  undoStack = [];
  selected = null;
  legalForSelected = [];
  busy = false;
  gameOver = false;
  pendingPromotion = null;
  aiThinking = false;
  clearTimeout(aiTimer);
  aiTimer = null;
  endOverlay.hidden = true;
  promoOverlay.hidden = true;
  pauseOverlay.hidden = true;
  paused = false;
  shakeMag = 0;
  hideGothicCheck();
  if (shakeApplied) {
    camera.position.sub(lastShake);
    shakeApplied = false;
  }

  syncPieces(state, { animate: false });
  markers.clearAll();
  clearKingGlow();
  resetClocks();
  updateHud();
  const sideName = playerColor === WHITE ? 'White' : 'Black';
  toast(aiLevel ? `New game — you are ${sideName} (${aiLevel})` : 'New game — White to move');
}

/* ------------------------------------------------------------------ *
 * Computer opponent
 * ------------------------------------------------------------------ */
function cancelAI() {
  clearTimeout(aiTimer);
  aiTimer = null;
  aiSeq += 1;
  aiPending = 0;
  aiThinking = false;
  if (aiWorker) {
    aiWorker.terminate();
    aiWorker = null;
  }
}

function handleAIMove(requestId, move) {
  if (requestId !== aiPending) return;
  aiPending = 0;
  aiThinking = false;

  if (!move) {
    busy = false;
    updateHud();
    return;
  }

  // Re-derive the move from this thread's state so piece references are correct.
  const legal = legalMoves(state, state.turn).find(
    (m) =>
      m.from.x === move.from.x &&
      m.from.y === move.from.y &&
      m.to.x === move.to.x &&
      m.to.y === move.to.y &&
      m.promotion === move.promotion,
  );

  if (!legal) {
    busy = false;
    updateHud();
    return;
  }
  play(legal);
}

function getWorker() {
  if (aiWorker) return aiWorker;
  try {
    aiWorker = new Worker(new URL('./ai.worker.js', import.meta.url), { type: 'module' });
    aiWorker.onmessage = (event) => {
      const data = event.data || {};
      if (data.kind === 'hint') handleHintMove(data.requestId, data.move);
      else handleAIMove(data.requestId, data.move);
    };
    aiWorker.onerror = () => {
      aiWorker = null;
    };
  } catch (error) {
    aiWorker = null;
  }
  return aiWorker;
}

function maybeTriggerAI() {
  if (!aiLevel || !aiColor || gameOver || pendingPromotion || aiThinking || paused) return;
  if (state.turn !== aiColor) return;

  aiThinking = true;
  busy = true;
  updateHud();
  clearTimeout(aiTimer);

  aiTimer = setTimeout(() => {
    aiTimer = null;
    if (!aiLevel || gameOver) {
      aiThinking = false;
      busy = false;
      updateHud();
      return;
    }

    const requestId = ++aiSeq;
    aiPending = requestId;
    const worker = getWorker();

    if (worker) {
      worker.postMessage({ requestId, state, level: aiLevel });
    } else {
      // No worker available: search on this thread so the game stays playable.
      const move = searchBestMove(state, aiLevel);
      handleAIMove(requestId, move);
    }
  }, 420);
}

function setLevel(level) {
  aiLevel = level;
  playerColor = WHITE;
  aiColor = level ? opposite(playerColor) : null;
  updateModeBar();
  cancelAI();
  resetGame();
  orientCamera(WHITE, 0.8);
  maybeTriggerAI();
}

function resign() {
  if (gameOver) return;
  cancelAI();
  const loser = aiLevel ? playerColor : state.turn;
  gameOver = true;
  busy = false;
  clearSelection();
  updateHud();
  showEnd({ over: true, check: false, winner: opposite(loser), reason: 'resign' });
}

let flipping = false;
function flipBoard() {
  if (flipping) return;
  const offset = camera.position.clone().sub(controls.target);
  const radius = Math.hypot(offset.x, offset.z);
  const start = Math.atan2(offset.x, offset.z);
  const end = start + Math.PI;
  flipping = true;
  sfx.select();
  anim.add(
    0.75,
    (e) => {
      const angle = start + (end - start) * e;
      camera.position.set(
        controls.target.x + Math.sin(angle) * radius,
        controls.target.y + offset.y,
        controls.target.z + Math.cos(angle) * radius,
      );
      camera.lookAt(controls.target);
    },
    {
      ease: easeInOutCubic,
      onComplete: () => {
        flipping = false;
        controls.update();
      },
    },
  );
}

function canUndo() {
  if (!undoStack.length) return false;
  if (!aiLevel) return true;
  // There must be a player move to take back, not only the computer's reply.
  return undoStack.some((entry) => entry.state.turn === playerColor);
}

function undo() {
  if (!undoStack.length) return;
  // A move in flight cannot be taken back, but the computer's think can be cut short.
  if (busy && !aiThinking) return;
  cancelAI();
  busy = false;
  anim.items.length = 0;
  idleQueue.length = 0;
  clearHint();
  pendingPromotion = null;
  promoOverlay.hidden = true;

  let entry = undoStack.pop();
  // Against the computer, step back past its reply so it is the player's turn again.
  if (aiLevel) {
    while (entry && entry.state.turn !== playerColor && undoStack.length) entry = undoStack.pop();
  }
  if (!entry) return;

  state = entry.state;
  if (timeControl && timeControl.initialMs && entry.clocks) clocks = { ...entry.clocks };
  selected = null;
  legalForSelected = [];
  gameOver = false;
  endOverlay.hidden = true;
  syncPieces(state, { animate: false });
  refreshMarkers();
  updateHud();
  persist();
  // Only when the player is Black and the computer has not opened yet.
  if (aiLevel && state.turn !== playerColor) maybeTriggerAI();
}

/* ------------------------------------------------------------------ *
 * Hint
 * ------------------------------------------------------------------ */
let hintSeq = 0;
let hintPending = 0;
let hintTimer = null;

function clearHint() {
  clearTimeout(hintTimer);
  hintTimer = null;
  hintPending = 0;
  markers.clearHint();
}

function handleHintMove(requestId, move) {
  if (requestId !== hintPending) return;
  hintPending = 0;
  if (!move || gameOver) return;

  // Re-derive the move from this thread's state so piece references are correct.
  const legal = legalMoves(state, state.turn).find(
    (m) =>
      m.from.x === move.from.x &&
      m.from.y === move.from.y &&
      m.to.x === move.to.x &&
      m.to.y === move.to.y &&
      m.promotion === move.promotion,
  );
  if (!legal) return;

  markers.setHint(legal.from, legal.to);
  toast(`Hint: ${moveToSan(state, legal, gameStatus(applyMove(state, legal)))}`);
  sfx.select();
  clearTimeout(hintTimer);
  hintTimer = setTimeout(() => markers.clearHint(), 6000);
}

function showHint() {
  if (busy || gameOver || paused || pendingPromotion || hintPending) return;
  if (aiLevel && state.turn !== playerColor) return;

  const requestId = ++hintSeq;
  hintPending = requestId;
  // Never leave the button stuck if the worker does not answer.
  setTimeout(() => {
    if (hintPending === requestId) hintPending = 0;
  }, 3000);

  const worker = getWorker();
  if (worker) {
    worker.postMessage({ requestId, state, level: 'hint', kind: 'hint' });
  } else {
    handleHintMove(requestId, searchBestMove(state, 'hint'));
  }
}

/* ------------------------------------------------------------------ *
 * Events
 * ------------------------------------------------------------------ */
let downPos = null;
canvas.addEventListener('pointerdown', (e) => {
  downPos = { x: e.clientX, y: e.clientY };
  sfx.unlock();
  if (settings.music) music.start();
});

// Browsers only allow audio after a gesture, so start the pad on the first one.
window.addEventListener('pointerdown', () => {
  if (settings.music) music.start();
});
canvas.addEventListener('pointerup', (e) => {
  if (!downPos) return;
  const dist = Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y);
  downPos = null;
  if (dist > 6) return;
  handleClick(e);
});
canvas.addEventListener('pointermove', handleHover);
canvas.addEventListener('pointerleave', () => markers.setHover(null));
canvas.addEventListener('contextmenu', (e) => e.preventDefault());

newBtn.addEventListener('click', () => openMenu('setup'));
document.getElementById('endNewBtn').addEventListener('click', () => {
  endOverlay.hidden = true;
  openMenu('setup');
});
document.getElementById('endRematchBtn').addEventListener('click', () => {
  endOverlay.hidden = true;
  startNewGame();
});

// A picture of the final board and the result, for a post or a message.
const endShareBtn = document.getElementById('endShareBtn');
if (endShareBtn) {
  endShareBtn.addEventListener('click', async () => {
    if (!lastResult) return;
    endShareBtn.disabled = true;
    try {
      const canvas = drawShareCard({
        board: state.board,
        title: lastResult.title,
        detail: lastResult.detail,
        moves: lastResult.moves,
        date: new Date(),
      });
      const how = await shareCard(
        canvas,
        `chess3d-${new Date().toISOString().slice(0, 10)}.png`,
        `${lastResult.title} — ${lastResult.detail}. Chess 3D by DaGoatt.`,
      );
      if (how === 'saved') toast('Card saved as a picture');
      else if (how === 'shared') toast('Card shared');
    } catch (error) {
      toast('The card could not be made');
    } finally {
      endShareBtn.disabled = false;
    }
  });
}
document.getElementById('endMenuBtn').addEventListener('click', () => {
  endOverlay.hidden = true;
  gameStarted = false;
  aiLevel = null;
  aiColor = null;
  timeControl = null;
  cancelAI();
  dropCurrentSave();
  loadDemoPosition();
  openMenu('main');
});
undoBtn.addEventListener('click', undo);
if (hintBtn) hintBtn.addEventListener('click', showHint);
resignBtn.addEventListener('click', resign);
flipBtn.addEventListener('click', flipBoard);

applySoundState();
muteBtn.addEventListener('click', () => setSound(sfx.muted));

menuBtn.addEventListener('click', () => openMenu('main'));

/* ------------------------------------------------------------------ *
 * Feedback screen
 * ------------------------------------------------------------------ */
const feedbackText = document.getElementById('feedbackText');
const feedbackName = document.getElementById('feedbackName');
const feedbackSend = document.getElementById('feedbackSend');
const feedbackStatus = document.getElementById('feedbackStatus');
const feedbackRate = document.getElementById('feedbackRate');
const feedbackLinks = document.getElementById('feedbackLinks');
let feedbackRating = 0;

function paintFeedback() {
  if (feedbackRate) {
    for (const star of feedbackRate.querySelectorAll('.rate')) {
      const value = Number(star.dataset.rate);
      star.classList.toggle('on', value <= feedbackRating);
      star.setAttribute('aria-pressed', String(value === feedbackRating));
    }
  }
  if (!feedbackLinks) return;
  const links = [];
  if (FEEDBACK.discord) {
    links.push(`<a href="${FEEDBACK.discord}" target="_blank" rel="noopener">Discord</a>`);
  }
  if (FEEDBACK.reddit) {
    links.push(`<a href="${FEEDBACK.reddit}" target="_blank" rel="noopener">Reddit</a>`);
  }
  feedbackLinks.hidden = links.length === 0;
  feedbackLinks.innerHTML = links.length
    ? `<span>Talk to other players:</span> ${links.join('')}`
    : '';
}

if (feedbackRate) {
  feedbackRate.addEventListener('click', (event) => {
    const star = event.target.closest('.rate');
    if (!star) return;
    const value = Number(star.dataset.rate);
    feedbackRating = feedbackRating === value ? 0 : value;
    paintFeedback();
  });
}

if (feedbackSend) {
  feedbackSend.addEventListener('click', async () => {
    const text = (feedbackText.value || '').trim();
    if (text.length < 3) {
      feedbackStatus.textContent = 'Write a few words first.';
      feedbackText.focus();
      return;
    }
    feedbackSend.disabled = true;
    feedbackStatus.textContent = 'Sending...';
    try {
      const result = await sendFeedback({
        text,
        rating: feedbackRating,
        name: (feedbackName.value || '').trim(),
        context: `${settings.theme} theme, ${aiLevel ? `${aiLevel} computer` : 'two players'}, ${window.innerWidth}x${window.innerHeight}`,
      });
      if (result === 'sent') {
        feedbackStatus.textContent = 'Thank you. Your message is with me.';
        feedbackText.value = '';
        feedbackName.value = '';
        feedbackRating = 0;
        paintFeedback();
      } else if (result === 'email') {
        feedbackStatus.textContent = 'Your mail app is open. Send the message there.';
      } else if (result === 'copied') {
        feedbackStatus.textContent = FEEDBACK.discord || FEEDBACK.reddit
          ? 'Copied. Paste it in the chat below.'
          : 'Copied. Send it to DaGoatt.';
      } else {
        feedbackStatus.textContent = 'Could not send. Try again.';
      }
    } catch (error) {
      feedbackStatus.textContent = error.message || 'Could not send. Try again.';
    } finally {
      feedbackSend.disabled = false;
    }
  });
}

paintFeedback();

/* ------------------------------------------------------------------ *
 * Discord server button
 * ------------------------------------------------------------------ */
const discordMenu = document.getElementById('discordMenu');
if (discordMenu) {
  discordMenu.hidden = !FEEDBACK.discord;
  discordMenu.addEventListener('click', () => {
    sfx.select();
    window.open(FEEDBACK.discord, '_blank', 'noopener');
  });
}

menuEl.addEventListener('click', (event) => {
  const nav = event.target.closest('[data-go]');
  if (nav) {
    const target = nav.dataset.go;
    if (target === 'main' && settingsReturn === 'pause') {
      settingsReturn = null;
      closeMenu();
      openPause();
      return;
    }
    showMenuScreen(target);
    return;
  }

  const resume = event.target.closest('#saveList [data-resume]');
  if (resume) {
    continueGame(resume.dataset.resume);
    return;
  }

  const del = event.target.closest('#saveList [data-delete]');
  if (del) {
    const id = del.dataset.delete;
    if (window.confirm('Delete this saved game?')) {
      if (id === currentSaveId) currentSaveId = null;
      deleteSave(id);
      refreshSaves();
      refreshSavesKey();
      toast('Saved game deleted');
    }
    return;
  }

  const opponent = event.target.closest('#setupOpponent .seg');
  if (opponent) {
    menuMode = opponent.dataset.opponent;
    refreshSetup();
    return;
  }
  const side = event.target.closest('#setupSide .seg');
  if (side) {
    menuSide = side.dataset.side;
    refreshSetup();
    return;
  }
  const time = event.target.closest('#setupTime .seg');
  if (time) {
    menuTime = time.dataset.time;
    refreshSetup();
    return;
  }
  const theme = event.target.closest('#themeGroup .seg');
  if (theme) {
    swapTheme(theme.dataset.theme);
    return;
  }
  const pieces = event.target.closest('#pieceGroup .seg');
  if (pieces) {
    changeSetting({ pieceStyle: pieces.dataset.pieces });
    return;
  }
  const shadows = event.target.closest('#shadowGroup .seg');
  if (shadows) {
    changeSetting({ shadows: shadows.dataset.shadows });
    return;
  }
  const quality = event.target.closest('#qualityGroup .seg');
  if (quality) {
    // A manual pick wins over any automatic step-down earlier in this visit.
    adaptiveLow = false;
    perfWarmup = 2;
    slowSpikes = 0;
    changeSetting({ quality: quality.dataset.quality });
  }
});

startGameBtn.addEventListener('click', startNewGame);
soundSwitch.addEventListener('click', () => changeSetting({ sound: !settings.sound }));
musicSwitch.addEventListener('click', () => changeSetting({ music: !settings.music }));
hintsSwitch.addEventListener('click', () => changeSetting({ moveHints: !settings.moveHints }));
lastMoveSwitch.addEventListener('click', () => changeSetting({ lastMove: !settings.lastMove }));
soundRange.addEventListener('input', () => changeSetting({ soundVolume: Number(soundRange.value) / 100 }));
musicRange.addEventListener('input', () => changeSetting({ musicVolume: Number(musicRange.value) / 100 }));
cameraRange.addEventListener('input', () => changeSetting({ cameraSpeed: Number(cameraRange.value) / 100 }));
if (lightColor) lightColor.addEventListener('input', () => changeSetting({ lightSquare: lightColor.value }));
if (darkColor) darkColor.addEventListener('input', () => changeSetting({ darkSquare: darkColor.value }));
if (autoRotateSwitch) {
  autoRotateSwitch.addEventListener('click', () => changeSetting({ autoRotate: !settings.autoRotate }));
}
if (resetViewBtn) resetViewBtn.addEventListener('click', resetView);

document.getElementById('resumeBtn').addEventListener('click', closePause);
document.getElementById('pauseRestartBtn').addEventListener('click', () => {
  closePause();
  resetGame();
  maybeTriggerAI();
  setTimeout(() => {
    showSplash('START');
    sfx.start();
  }, 220);
});
document.getElementById('pauseSettingsBtn').addEventListener('click', () => {
  paused = false;
  pauseOverlay.hidden = true;
  settingsReturn = 'pause';
  openMenu('settings');
});
document.getElementById('pauseQuitBtn').addEventListener('click', () => {
  // The game stays in the list, so the player can pick it up later.
  persist();
  closePause();
  gameStarted = false;
  aiLevel = null;
  aiColor = null;
  timeControl = null;
  cancelAI();
  loadDemoPosition();
  openMenu('main');
});

// A short buzz on each key press, where the device supports it.
menuEl.addEventListener('pointerdown', (event) => {
  if (event.target.closest('button') && navigator.vibrate) navigator.vibrate(10);
});

// Browsers keep audio asleep until the player clicks or types once.
// Wake it on the first gesture anywhere, so the menu starts to tick.
const unlockAudio = () => {
  sfx.unlock();
  // The audio clock can take a moment to wake, so look again a few times.
  let tries = 4;
  const wake = () => {
    refreshSoundHint();
    if (tries-- > 0 && soundHint && !soundHint.hidden) setTimeout(wake, 250);
  };
  wake();
  window.removeEventListener('pointerdown', unlockAudio, true);
  window.removeEventListener('keydown', unlockAudio, true);
};
window.addEventListener('pointerdown', unlockAudio, true);
window.addEventListener('keydown', unlockAudio, true);

// Keycap tick: one soft sound when the pointer lands on any key or control.
const HOVER_TARGETS =
  '.menu button, .menu .switch, .menu input[type="range"], .promo, .panel button, .topbar .btn, .hud-panel-btn';
let hoveredKey = null;

document.addEventListener('pointerover', (event) => {
  if (event.pointerType === 'touch') return; // taps should not tick
  const key = event.target.closest ? event.target.closest(HOVER_TARGETS) : null;
  if (!key || key === hoveredKey) return;
  hoveredKey = key;
  if (key.disabled) return;
  sfx.hover();
});

document.addEventListener('pointerout', (event) => {
  const key = event.target.closest ? event.target.closest(HOVER_TARGETS) : null;
  if (key && key === hoveredKey && !key.contains(event.relatedTarget)) hoveredKey = null;
});

// Key press: the same small sound as a hover, a little lower and shorter.
// A tap plays it softer than a mouse click.
let lastPointerType = 'mouse';
document.addEventListener(
  'pointerdown',
  (event) => {
    lastPointerType = event.pointerType || 'mouse';
  },
  true,
);

document.addEventListener('click', (event) => {
      const key = event.target.closest
      ? event.target.closest('.menu button, .panel button, .promo, .topbar .btn, .hud-panel-btn')
      : null;
  if (!key || key.disabled) return;
  sfx.press(lastPointerType === 'touch');
});

window.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') {
    if (!pauseOverlay.hidden) {
      closePause();
      return;
    }
    if (menuOpen) {
      const current = menuScreens.find((screen) => !screen.hidden);
      if (current && current.dataset.screen === 'settings' && settingsReturn === 'pause') {
        settingsReturn = null;
        closeMenu();
        openPause();
        return;
      }
      if (current && current.dataset.screen !== 'main') {
        showMenuScreen('main');
        return;
      }
      if (gameStarted && !gameOver) closeMenu();
      return;
    }
    if (gameStarted && !gameOver) openPause();
    return;
  }

  // Arrow keys walk the keys of the open screen.
  if (menuOpen && event.key.startsWith('Arrow')) {
    const screen = menuScreens.find((s) => !s.hidden);
    if (!screen) return;
    const keys = Array.from(screen.querySelectorAll('button:not([hidden])')).filter((b) => b.offsetParent !== null);
    if (!keys.length) return;
    event.preventDefault();
    const step = event.key === 'ArrowDown' || event.key === 'ArrowRight' ? 1 : -1;
    const current = keys.indexOf(document.activeElement);
    keys[(current + step + keys.length) % keys.length].focus();
    sfx.hover();
    return;
  }

  if (event.key === 'Enter' && menuOpen) {
    const current = menuScreens.find((screen) => !screen.hidden);
    if (current && current.dataset.screen === 'setup' && document.activeElement === document.body) {
      event.preventDefault();
      startNewGame();
    }
  }
});

modeGroup.addEventListener('click', (event) => {
  const btn = event.target.closest('.seg');
  if (!btn) return;
  const level = btn.dataset.level === 'human' ? null : btn.dataset.level;
  if (level === aiLevel) return;
  setLevel(level);
});

promoOverlay.addEventListener('click', (e) => {
  const btn = e.target.closest('.promo');
  if (!btn || !pendingPromotion) return;
  const type = btn.dataset.piece;
  const move = pendingPromotion.find((m) => m.promotion === type) || pendingPromotion[0];
  pendingPromotion = null;
  promoOverlay.hidden = true;
  play(move);
});

function handleViewportChange() {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  if (composer) {
    composer.setPixelRatio(pixelRatio);
    composer.setSize(window.innerWidth, window.innerHeight);
  }
  frameBoard();
  inputPulse = 0.5;
}

window.addEventListener('resize', handleViewportChange);
window.addEventListener('orientationchange', handleViewportChange);
// On iOS the page grows and shrinks when the toolbars slide away. Follow it,
// or the board sits off centre after a scroll.
if (window.visualViewport) window.visualViewport.addEventListener('resize', handleViewportChange);

/* ------------------------------------------------------------------ *
 * Loop
 * ------------------------------------------------------------------ */
const clock = new THREE.Clock();

let firstFrame = true;
let perfTime = 0;
let perfAvg = 0;
let perfWarmup = 1.2; // ignore the first moments: shaders are still compiling
let slowSpikes = 0;

/** One step down the quality ladder when the frame rate cannot hold up. */
function slowDown() {
  if (pixelCap > 1 && Math.min(window.devicePixelRatio || 1, pixelCap) > 1) {
    pixelCap = 1;
    return true;
  }
  if (!lowPower) {
    adaptiveLow = true;
    lowPower = true;
    appliedLow = true;
    world.setLowPower(true);
    world.setShadowQuality('off');
    return true;
  }
  if (renderScale > 0.6) {
    renderScale = Math.max(0.6, renderScale * 0.82);
    return true;
  }
  return false;
}

/**
 * Watch the time between drawn frames. A slow desktop or laptop (the full
 * quality path redraws every frame with soft shadows) steps down by itself:
 * first fewer pixels, then the light path, then an even smaller buffer.
 */
function watchSpeed(rawDt, active) {
  if (!active || document.hidden) return; // idle frames and hidden tabs say nothing
  if (rawDt > 0.25) {
    // One long gap is a tab wake-up; two in a row mean a very slow machine.
    slowSpikes++;
    if (slowSpikes < 2) return;
  } else {
    slowSpikes = 0;
  }
  rawDt = Math.min(rawDt, 0.5); // a huge frame must not vanish from the average
  if (perfWarmup > 0) {
    perfWarmup -= rawDt;
    return;
  }
  perfTime += rawDt;
  perfAvg = perfAvg ? perfAvg * 0.9 + rawDt * 0.1 : rawDt;
  if (perfTime < 1.4) return; // a full window of frames, not one slow frame
  perfTime = 0;
  if (perfAvg < 0.034) return; // about 30 frames a second or better: fine
  if (slowDown()) {
    perfAvg = 0;
    perfWarmup = 0.7;
    applyPixelRatio();
    refreshSettings();
  } else {
    perfWarmup = 6; // nothing left to give: stop measuring for a while
  }
}

// A still board does not need sixty draws a second. On a weak device the idle
// scene is redrawn a few times a second instead, which leaves the chip cool and
// keeps the frame rate steady while pieces move.
const IDLE_STEP = 0.14; // ~7 redraws a second when nothing happens
let idleWait = 0;
let inputPulse = 0; // brief window after a finger or key so a tap shows at once
for (const type of ['pointerdown', 'pointermove', 'pointerup', 'keydown', 'wheel']) {
  window.addEventListener(type, () => { inputPulse = 0.5; }, { passive: true });
}

function tick() {
  requestAnimationFrame(tick);
  const rawDt = clock.getDelta();
  const dt = Math.min(rawDt, 0.05);

  if (shakeApplied) {
    camera.position.sub(lastShake);
    shakeApplied = false;
  }

  anim.update(dt);
  updateOrbit(dt);
  const cameraMoved = controls.update();
  if (world) world.setViewDistance(camera.position.distanceTo(controls.target));
  applyShake(dt);
  tickClocks(dt);
  pulseKingGlow(performance.now() / 1000);
  if (inputPulse > 0) inputPulse = Math.max(0, inputPulse - rawDt);

  const active =
    firstFrame ||
    (!LIMITED_GPU && !lowPower) ||
    !!kingGlow ||
    anim.items.length > 0 ||
    idleQueue.length > 0 ||
    shakeMag > 0 ||
    cameraMoved ||
    flipping ||
    (orbitActive && menuOpen && !lowPower) || // the slow tour behind the menu
    inputPulse > 0;

  watchSpeed(rawDt, active);

  if (!active) {
    idleWait += rawDt;
    if (idleWait < (lowPower ? IDLE_STEP * 2 : IDLE_STEP)) return;
  }
  idleWait = 0;

  if (world.bloom) ensureComposer().render();
  else renderer.render(scene, camera);
  drainIdle();

  if (firstFrame) {
    firstFrame = false;
    loaderEl.classList.add('done');
    setTimeout(() => {
      loaderEl.hidden = true;
    }, 600);
  }
}

/* ------------------------------------------------------------------ *
 * Dev-only test bridge
 *
 * Lets the checks drive the real game code (move, promote, resign, flip) and
 * ask where a square sits on screen. Stripped from production builds.
 * ------------------------------------------------------------------ */
if (import.meta.env.DEV) {
  const parseSquare = (name) => ({ x: FILES.indexOf(name[0]), y: 8 - Number(name[1]) });
  window.__game = {
    async play(from, to, promotion = 'q') {
      const f = parseSquare(from);
      const t = parseSquare(to);
      const moves = legalMoves(state, state.turn).filter(
        (m) => m.from.x === f.x && m.from.y === f.y && m.to.x === t.x && m.to.y === t.y,
      );
      if (!moves.length) return 'illegal';
      if (moves.length > 1) {
        pendingPromotion = moves;
        promoOverlay.hidden = false;
        return 'promotion';
      }
      play(moves[0]);
      await new Promise((resolve) => whenIdle(resolve));
      return 'ok';
    },
    pick(piece) {
      if (!pendingPromotion) return 'none';
      const move = pendingPromotion.find((m) => m.promotion === piece) || pendingPromotion[0];
      pendingPromotion = null;
      promoOverlay.hidden = true;
      play(move);
      return move.promotion;
    },
    resign,
    flip: flipBoard,
    screenOf(name) {
      const v = squareToWorld(parseSquare(name)).clone().project(camera);
      const rect = canvas.getBoundingClientRect();
      return {
        x: rect.left + ((v.x + 1) / 2) * rect.width,
        y: rect.top + ((1 - v.y) / 2) * rect.height,
      };
    },
    // Dev-only: park the camera close to one square, to look at a piece.
    closeUp(square = 'e2', distance = 1.4, height = 1.5) {
      const sq = squareToWorld(parseSquare(square));
      controls.minDistance = 0.3;
      controls.maxDistance = 40;
      controls.target.set(sq.x, 0.28, sq.y);
      camera.position.set(sq.x + distance, height, sq.y + distance * 1.3);
      controls.update();
      return { square, cam: camera.position.toArray(), target: controls.target.toArray() };
    },
    cam: () => ({ pos: camera.position.toArray(), target: controls.target.toArray() }),
    quality: () => ({
      pixelRatio: renderer.getPixelRatio(),
      shadows: renderer.shadowMap.enabled,
      phone: PHONE,
      canvas: [canvas.width, canvas.height],
      low: lowPower,
      quality: settings.quality,
      software: GPU.software,
      gpu: GPU.name,
      renderScale,
    }),
    selected: () => (selected ? squareName(selected.x, selected.y) : null),
    snapshot: () => ({
      turn: state.turn,
      moves: state.history.map((m) => m.san),
      over: gameOver,
      check: checkNow(),
      heading: turnLabel.textContent,
    }),
  };
}

/* ------------------------------------------------------------------ *
 * Boot
 * ------------------------------------------------------------------ */
// Offline play on the website: the service worker keeps the built files on the
// device, so the game opens from the home screen with no network. The phone app
// (mode "app") already has the files on the device, so it skips this. A build
// made for a host inside a sub-folder (itch.io) also skips it: its file list
// uses root paths, and its cache would hide a game update.
if (
  import.meta.env.PROD &&
  import.meta.env.MODE !== 'app' &&
  import.meta.env.BASE_URL === '/' &&
  'serviceWorker' in navigator
) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  });
}

applySettings();
updateModeBar();
loadDemoPosition();
orientCamera(WHITE, 0);
updateHud();
resetClocks();
refreshSavesKey();
openMenu('main');
tick();
