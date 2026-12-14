// Dev-only close-up: the six pieces on a wooden plane, for checking base
// rings and bead bands against the wood. Not part of the game build.
import * as THREE from 'three';
import { createPieceMesh, whiteMaterial } from './pieces3d.js';

const params = new URLSearchParams(location.search);
const only = params.get('piece');

const canvas = document.getElementById('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x14100c);

const camera = new THREE.PerspectiveCamera(38, window.innerWidth / window.innerHeight, 0.01, 60);

scene.add(new THREE.HemisphereLight(0xdbe6ff, 0x241c16, 0.7));
const key = new THREE.DirectionalLight(0xfff3e2, 2.4);
key.position.set(3, 6, 4);
scene.add(key);
const rim = new THREE.DirectionalLight(0x92b4ff, 1.1);
rim.position.set(-4, 3, -3);
scene.add(rim);

// A flat walnut board, same colour family as the real one.
const wood = new THREE.Mesh(
  new THREE.PlaneGeometry(24, 24).rotateX(-Math.PI / 2),
  new THREE.MeshStandardMaterial({ color: 0x6b4426, roughness: 0.75, metalness: 0.05 }),
);
scene.add(wood);

const types = ['p', 'r', 'n', 'b', 'q', 'k'];
const shown = only && types.includes(only) ? [only] : types;
const gap = 1.0;
shown.forEach((type, i) => {
  const piece = createPieceMesh(type, 'w');
  piece.position.set((i - (shown.length - 1) / 2) * gap, 0, 0);
  piece.rotation.y = 0.5;
  scene.add(piece);
});

function frame() {
  const width = shown.length * gap;
  const view = params.get('view') || 'low';
  if (view === 'base') {
    camera.position.set(0.15, 0.16, 1.1);
    camera.lookAt(0, 0.12, 0);
  } else if (view === 'top') {
    camera.position.set(0.4, 1.9, 2.0);
    camera.lookAt(0, 0.35, 0);
  } else {
    const dist = Math.max(2.4, width * 0.95);
    camera.position.set(0.3, 0.55, dist);
    camera.lookAt(0, 0.3, 0);
  }
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
}
frame();
window.addEventListener('resize', () => {
  renderer.setSize(window.innerWidth, window.innerHeight);
  frame();
});

renderer.render(scene, camera);
