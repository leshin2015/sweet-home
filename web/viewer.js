// Trình xem 3D nhà phố 5x22: xoay, chọn tầng (cắt tường kiểu nhà búp bê), ngày/tối.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';

const box = document.getElementById('v3d');
const msg = document.getElementById('v3d-msg');
const say = t => { msg.textContent = t; msg.hidden = !t; };

let renderer;
try {
  renderer = new THREE.WebGLRenderer({ antialias: true });
} catch (e) {
  say('Trình duyệt này không mở được WebGL nên không xem 3D được. Các ảnh render bên dưới vẫn xem bình thường.');
  throw e;
}
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.AgXToneMapping;
renderer.localClippingEnabled = true;
box.prepend(renderer.domElement);
RectAreaLightUniformsLib.init();

const scene = new THREE.Scene();
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 400);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.maxPolarAngle = Math.PI * 0.49;
controls.minDistance = 3;
controls.maxDistance = 80;

// Blender (x, y, z) → three (x, z, -y)
const B = (x, y, z) => new THREE.Vector3(x, z, -y);

// mặt trời ~8h sáng từ hướng Đông Đông Nam
const sun = new THREE.DirectionalLight(0xfff0dc, 3.2);
sun.position.copy(B(0.42, -0.91, 0).multiplyScalar(Math.cos(0.7)).add(new THREE.Vector3(0, Math.sin(0.7), 0)).multiplyScalar(40)).add(B(2.5, 11, 0));
sun.target.position.copy(B(2.5, 11, 0));
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -18, right: 18, top: 18, bottom: -18, near: 1, far: 90 });
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.02;
scene.add(sun, sun.target);
const hemi = new THREE.HemisphereLight(0xcfe3ff, 0x6b5a45, 0.6);
scene.add(hemi);

// nền đất rộng
const ground = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.MeshStandardMaterial({ color: 0x6f7d58, roughness: 1 }));
ground.rotation.x = -Math.PI / 2;
ground.position.y = -0.27;
ground.receiveShadow = true;
scene.add(ground);

// mặt cắt ngang (kiểu nhà búp bê)
const cut = new THREE.Plane(new THREE.Vector3(0, -1, 0), 1000);

// vân sàn gỗ và gạch vẽ bằng canvas, UV trong GLB tính theo mét
function canvasTex(draw, meters) {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  draw(c.getContext('2d'), 512);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(1 / meters, 1 / meters);
  t.anisotropy = 8;
  return t;
}
const planks = canvasTex((g, s) => {
  const rows = 8, h = s / rows;
  for (let r = 0; r < rows; r++) {
    const off = (r % 2) * s / 2;
    for (let k = -1; k < 2; k++) {
      const l = 0.42 + 0.12 * Math.sin(r * 7.1 + k * 3.3);
      g.fillStyle = `hsl(28 ${44 + 8 * Math.sin(r * 2 + k)}% ${l * 100}%)`;
      g.fillRect(k * s + off, r * h, s, h);
      g.fillStyle = 'rgba(60,30,10,.55)';
      g.fillRect(k * s + off, r * h, 2, h);
    }
    g.fillStyle = 'rgba(50,25,10,.5)';
    g.fillRect(0, r * h, s, 1.5);
    for (let i = 0; i < 6; i++) {
      g.fillStyle = 'rgba(90,50,20,.12)';
      g.fillRect(0, r * h + (i + 0.5) * h / 6, s, 1);
    }
  }
}, 1.2);
const tiles = canvasTex((g, s) => {
  g.fillStyle = '#9c968b';
  g.fillRect(0, 0, s, s);
  for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) {
    g.fillStyle = (i + j) % 2 ? '#ddd3c2' : '#d7ccba';
    g.fillRect(i * s / 2 + 2, j * s / 2 + 2, s / 2 - 4, s / 2 - 4);
  }
}, 1.2);

const groups = {};
const lamps = [];
let model;

function prep(root) {
  root.traverse(o => {
    if (o.name && !o.isMesh) groups[o.name.replace(/\.\d+$/, '')] ??= o;
  });
  root.traverse(o => {
    if (!o.isMesh) return;
    let p = o, grp = '';
    while (p) { if (groups[p.name] === p) { grp = p.name; break; } p = p.parent; }
    const m = o.material;
    const name = (m.name || '').replace(/\.\d+$/, '');
    if (name === 'M_wood_floor') { m.map = planks; m.color.set(0xffffff); }
    if (name === 'M_tile') { m.map = tiles; m.color.set(0xffffff); }
    if (m.transparent) { m.depthWrite = false; o.castShadow = false; } else o.castShadow = true;
    o.receiveShadow = true;
    if (grp === 'Trees') {
      o.material = m.clone();
      o.material.clippingPlanes = null;
    } else {
      m.clippingPlanes = [cut];
      m.clipShadows = true;
    }
    if (name === 'M_shade') lamps.push(m);
    m.side = THREE.DoubleSide;
    m.needsUpdate = true;
  });
}

// đèn nội thất (bật khi xem buổi tối)
const night = new THREE.Group();
night.visible = false;
scene.add(night);
function addLights(list) {
  for (const L of list) {
    const col = new THREE.Color(...L.color);
    const pos = new THREE.Vector3(...L.pos);
    let li;
    if (L.type === 'AREA') {
      const [w, h] = L.size;
      li = new THREE.RectAreaLight(col, L.energy / (w * h) * 0.35, w, h);
      li.position.copy(pos);
      li.lookAt(pos.x, pos.y - 1, pos.z);
      // tấm đèn trần ở 2.38m (giới hạn cắt): kéo xuống cho mọi tầng
    } else if (L.type === 'SPOT') {
      li = new THREE.SpotLight(col, L.energy * 0.25, 18, 0.6, 0.6, 2);
      li.position.copy(pos);
      li.target.position.set(pos.x, pos.y + 10, pos.z);
      night.add(li.target);
    } else {
      li = new THREE.PointLight(col, L.energy * 0.12, 7, 2);
      li.position.copy(pos);
    }
    night.add(li);
  }
}

// tầng: [cao độ sàn (m), độ cao cắt, nhóm ẩn]
const LEVELS = {
  all:  { y: 0,    cut: 1000, hide: [] },
  L1:   { y: 0,    cut: 2.4,  hide: ['L2', 'L3', 'Roof'] },
  L2:   { y: 3.6,  cut: 6.0,  hide: ['L3', 'Roof'] },
  L3:   { y: 6.9,  cut: 9.3,  hide: ['Roof'] },
  Roof: { y: 10.2, cut: 1000, hide: [] },
};
let level = 'all', isNight = false, neighbors = false;

function fit(lv, instant) {
  const y = LEVELS[lv].y;
  const tgt = lv === 'all' ? B(2.5, 10.5, 5) : B(2.2, 10.5, y + 0.3);
  const pos = lv === 'all' ? B(21, -13, 17) : B(9.5, 3.0, y + 10.5);
  if (instant) { camera.position.copy(pos); controls.target.copy(tgt); controls.update(); return; }
  const p0 = camera.position.clone(), t0 = controls.target.clone(), t1 = performance.now();
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const step = now => {
    const k = reduce ? 1 : Math.min(1, (now - t1) / 700), e = 1 - (1 - k) ** 3;
    camera.position.lerpVectors(p0, pos, e);
    controls.target.lerpVectors(t0, tgt, e);
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

function apply() {
  const L = LEVELS[level];
  cut.constant = L.cut;
  for (const n of ['L2', 'L3', 'Roof']) if (groups[n]) groups[n].visible = !L.hide.includes(n);
  for (const n of ['NeighborL', 'NeighborR']) if (groups[n]) groups[n].visible = neighbors && level === 'all';
  model?.traverse(o => { if (/^Neighbor_Back/.test(o.name)) o.visible = neighbors; });
  scene.background = new THREE.Color(isNight ? 0x0c1424 : 0xbfd4e6);
  scene.environmentIntensity = isNight ? 0.06 : 0.55;
  sun.intensity = isNight ? 0.25 : 3.2;
  sun.color.set(isNight ? 0x8aa0ff : 0xfff0dc);
  hemi.intensity = isNight ? 0.08 : 0.6;
  ground.material.color.set(isNight ? 0x1d2618 : 0x6f7d58);
  renderer.toneMappingExposure = isNight ? 1.25 : 1.0;
  night.visible = isNight;
  for (const m of lamps) m.emissiveIntensity = isNight ? 4 : 1;
  document.querySelectorAll('[data-lv]').forEach(b => b.setAttribute('aria-pressed', b.dataset.lv === level));
  document.getElementById('v-night').setAttribute('aria-pressed', isNight);
  document.getElementById('v-nb').setAttribute('aria-pressed', neighbors);
}

document.querySelectorAll('[data-lv]').forEach(b => b.addEventListener('click', () => {
  level = b.dataset.lv; apply(); fit(level);
}));
document.getElementById('v-night').addEventListener('click', () => { isNight = !isNight; apply(); });
document.getElementById('v-nb').addEventListener('click', () => { neighbors = !neighbors; apply(); });
document.getElementById('v-reset').addEventListener('click', () => fit(level));

function resize() {
  const w = box.clientWidth, h = box.clientHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
const ro = new ResizeObserver(resize);
ro.observe(box);
resize();
fit('all', true);

say('Đang tải mô hình…');
window.__v3d = true;

// Tải model bằng fetch rồi tự parse (không dùng data: URI, vì trang artifact chặn).
// MODEL_URL: 'house.glb' trên web thật; 'house.glb.b64.json' ({"glb": base64}) trên artifact.
async function loadModel() {
  const url = window.MODEL_URL || 'house.glb';
  const res = await fetch(url);
  if (!res.ok) throw new Error('HTTP ' + res.status + ' khi tải ' + url);
  const total = +res.headers.get('Content-Length') || 0;
  const reader = res.body.getReader();
  const parts = [];
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    got += value.length;
    say(total ? `Đang tải mô hình… ${Math.round(got / total * 100)}%` : `Đang tải mô hình… ${(got / 1048576).toFixed(1)} MB`);
  }
  let bytes = new Uint8Array(got);
  let o = 0;
  for (const p of parts) { bytes.set(p, o); o += p.length; }
  if (url.endsWith('.json')) {
    const b64 = JSON.parse(new TextDecoder().decode(bytes)).glb;
    const bin = atob(b64);
    bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  }
  say('Đang dựng mô hình…');
  return new Promise((ok, err) => new GLTFLoader().parse(bytes.buffer, '', ok, err));
}

loadModel().then(gltf => {
  model = gltf.scene;
  prep(model);
  scene.add(model);
  apply();
  say('');
}).catch(e => say('Không tải được mô hình 3D (' + (e && e.message || e) + '). Thử tải lại trang.'));

fetch('lights.json').then(r => r.json()).then(addLights).catch(() => {});

renderer.setAnimationLoop(() => {
  controls.update();
  renderer.render(scene, camera);
});
