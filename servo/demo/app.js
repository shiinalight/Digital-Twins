import {
  WebGLRenderer, Scene, PerspectiveCamera, Group, Mesh, MeshStandardMaterial,
  HemisphereLight, DirectionalLight, CylinderGeometry, PlaneGeometry, ShadowMaterial,
  Color, PCFShadowMap, OrbitControls, GLTFLoader,
} from './lib/three.min.js';
import { Simulation, SAMPLE_S, BLOCK_ANGLE } from './twin.js';

const $ = (id) => document.getElementById(id);
const ui = Object.fromEntries(['view', 'status', 'angle', 'angleText', 'block', 'sweep',
  'apart', 'measured', 'expected', 'gap', 'plot'].map((id) => [id, $(id)]));

const AXIS_Z = 25;       // mm, height of the shared axis
const SLOW = 0.08;       // time factor while the arm hits the obstacle
const PLOT_S = 4;
const rad = (deg) => (deg * Math.PI) / 180;

// ---------- 3D view (millimetres, Z up) ----------

let renderer;
try {
  renderer = new WebGLRenderer({ canvas: ui.view, antialias: true, alpha: true });
} catch {
  ui.status.textContent = 'This browser can’t show 3D. The plot still works.';
}
const scene = new Scene();
const camera = new PerspectiveCamera(32, 1, 1, 2000);
camera.up.set(0, 0, 1);
camera.position.set(91, -136, 97);
let controls;

// The arm, coupler and potentiometer shaft turn together about the X axis.
const parts = {};
const turning = new Group();
const ghost = new Group();
turning.position.z = ghost.position.z = AXIS_Z;
ghost.visible = false;
scene.add(turning, ghost);

const pin = new Mesh(new CylinderGeometry(2, 2, 22, 32),
  new MeshStandardMaterial({ color: '#c62828', roughness: 0.5 }));
pin.rotation.z = Math.PI / 2;
const pinAngle = rad(BLOCK_ANGLE - 90 + 27); // the coupler is 27 degrees wide here
pin.position.set(21, -14.5 * Math.sin(pinAngle), AXIS_Z + 14.5 * Math.cos(pinAngle));
pin.castShadow = true;
pin.visible = false;
scene.add(pin);

// How far each part moves when the mount is taken apart.
const APART = {
  servo: [-24, 0, 0], screws0: [-36, 0, 0], screws1: [-36, 0, 0], arm: [-8, 0, 38],
  coupler: [0, 0, 38], nut: [4, 0, 38], pot: [26, 0, 0], shaft: [26, 0, 0],
};

if (renderer) setUpView();

async function setUpView() {
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;

  controls = new OrbitControls(camera, ui.view);
  controls.target.set(14, 4, 20);
  controls.enableDamping = true;
  controls.enablePan = false;
  controls.minDistance = 90;
  controls.maxDistance = 420;
  controls.maxPolarAngle = rad(88);

  scene.add(new HemisphereLight('#ffffff', '#9fb0ba', 2.2));
  const sun = new DirectionalLight('#ffffff', 2.4);
  sun.position.set(50, -90, 140);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -110, right: 110, top: 110, bottom: -110, near: 10, far: 400 });
  sun.shadow.normalBias = 0.3;
  scene.add(sun);

  const floor = new Mesh(new PlaneGeometry(1200, 1200), new ShadowMaterial({ opacity: 0.2 }));
  floor.receiveShadow = true;
  floor.position.z = -0.1;
  scene.add(floor);

  try {
    const { scene: model } = await new GLTFLoader().loadAsync('mount.glb');
    const meshes = [];
    model.traverse((o) => o.isMesh && meshes.push(o));
    for (const mesh of meshes) {
      const name = mesh.name;
      mesh.castShadow = mesh.receiveShadow = true;
      if (['pot', 'shaft', 'nut', 'screws0', 'screws1'].includes(name)) {
        mesh.material.metalness = 0.35;
        mesh.material.roughness = 0.4;
      }
      parts[name] = mesh;
      if (['arm', 'coupler', 'shaft'].includes(name)) {
        mesh.geometry.translate(0, 0, -AXIS_Z);
        turning.add(mesh);
      } else {
        scene.add(mesh);
      }
    }
    const shape = new Mesh(parts.coupler.geometry, new MeshStandardMaterial({
      color: new Color('#1fae66'), transparent: true, opacity: 0.5, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    ghost.add(shape);
    setStatus('Healthy');
  } catch {
    setStatus('The 3D model didn’t load. Try reloading the page.');
  }
}

function resize() {
  const { clientWidth: w, clientHeight: h } = ui.view.parentElement;
  if (!renderer || !w || !h) return;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.fov = w / h < 1 ? 44 : 32;
  camera.updateProjectionMatrix();
}
new ResizeObserver(resize).observe(ui.view.parentElement);

// ---------- Behaviour ----------

let sim = new Simulation(90);
let simTime = 0;
let history = [];
let sweeping = false;
let apart = false;
let apartAmount = 0;
let blockTest = null; // null, 'approach', 'push', 'caught'
let blockTime = 0;

function setStatus(text, alarm = false) {
  if (ui.status.textContent !== text) ui.status.textContent = text;
  ui.status.classList.toggle('alarm', alarm);
}

function command(angle) {
  sim.command = angle;
}

function setSweep(on) {
  sweeping = on;
  ui.sweep.setAttribute('aria-pressed', on);
}

function setApart(on) {
  apart = on;
  ui.apart.setAttribute('aria-pressed', on);
  ui.apart.textContent = on ? 'Put together' : 'Take apart';
  if (on) {
    setSweep(false);
    if (blockTest) endBlockTest();
  }
  ui.block.disabled = ui.sweep.disabled = ui.angle.disabled = on;
}

function startBlockTest() {
  setSweep(false);
  blockTest = 'approach';
  blockTime = simTime;
  command(60);
  ui.block.textContent = 'Remove the obstacle';
  ui.angle.disabled = ui.sweep.disabled = true;
}

function endBlockTest() {
  blockTest = null;
  pin.visible = false;
  sim = new Simulation(sim.angle);
  ui.block.textContent = 'Block the arm';
  ui.angle.disabled = ui.sweep.disabled = false;
}

ui.angle.addEventListener('input', () => { setSweep(false); command(Number(ui.angle.value)); });
ui.sweep.addEventListener('click', () => setSweep(!sweeping));
ui.apart.addEventListener('click', () => setApart(!apart));
ui.block.addEventListener('click', () => (blockTest ? endBlockTest() : startBlockTest()));

function runScript() {
  if (blockTest === 'approach' && simTime - blockTime > 0.8) {
    sim.blocked = pin.visible = true;
    if (simTime - blockTime > 1.3) {
      blockTest = 'push';
      command(150);
    }
  }
  if (blockTest === 'push' && sim.fault) {
    blockTest = 'caught';
    blockTime = simTime;
  }
  if (sweeping) command(Math.floor(simTime / 1.1) % 2 ? 150 : 40);
}

// ---------- Drawing ----------

function drawPlot() {
  const scale = Math.min(devicePixelRatio, 2);
  const w = ui.plot.clientWidth, h = ui.plot.clientHeight;
  if (ui.plot.width !== Math.round(w * scale)) ui.plot.width = Math.round(w * scale);
  if (ui.plot.height !== Math.round(h * scale)) ui.plot.height = Math.round(h * scale);
  const c = ui.plot.getContext('2d');
  c.setTransform(scale, 0, 0, scale, 0, 0);
  c.clearRect(0, 0, w, h);
  const left = 34;
  const y = (deg) => h - 8 - (deg / 180) * (h - 16);
  const x = (t) => w - ((simTime - t) / PLOT_S) * (w - left);
  c.font = '12px system-ui, sans-serif';
  c.textBaseline = 'middle';
  for (const deg of [0, 90, 180]) {
    c.fillStyle = '#53646e';
    c.fillText(`${deg}°`, 0, y(deg));
    c.strokeStyle = '#d6dee3';
    c.lineWidth = 1;
    c.beginPath(); c.moveTo(left, y(deg)); c.lineTo(w, y(deg)); c.stroke();
  }
  for (const [key, color, width] of [[2, '#14804a', 4], [1, '#2457c5', 2]]) {
    c.strokeStyle = color;
    c.lineWidth = width;
    c.beginPath();
    history.forEach((p, i) => (i ? c.lineTo(x(p[0]), y(p[key])) : c.moveTo(x(p[0]), y(p[key]))));
    c.stroke();
  }
}

function draw() {
  turning.rotation.x = rad(sim.angle - 90);
  ghost.rotation.x = rad(sim.expected - 90);
  ghost.visible = apartAmount === 0 && Math.abs(sim.expected - sim.angle) > 3;
  for (const [name, d] of Object.entries(APART)) {
    parts[name]?.position.set(...d.map((v) => v * apartAmount));
  }

  if (!sweeping && !blockTest && document.activeElement !== ui.angle) ui.angle.value = sim.command;
  if (sweeping || blockTest) ui.angle.value = sim.command;
  ui.angleText.textContent = `${Math.round(sim.command)}°`;
  ui.measured.textContent = `${sim.measured.toFixed(0)}°`;
  ui.expected.textContent = `${sim.expected.toFixed(0)}°`;
  ui.gap.textContent = `${Math.abs(sim.gap).toFixed(0)}°`;

  if (parts.mount) {
    if (apart) setStatus('Two printed parts: the light mount and the orange coupler');
    else if (blockTest === 'caught') setStatus(`Blocked at ${BLOCK_ANGLE}°. The twin stopped the servo.`, true);
    else if (blockTest === 'push' && sim.touching) setStatus('Slow motion: green is where the arm should be');
    else if (blockTest === 'approach' && pin.visible) setStatus('A red pin is in the way');
    else setStatus('Healthy');
  }
  drawPlot();
  if (renderer) {
    // Make room for the separated parts.
    controls.target.z = 20 + 12 * apartAmount;
    camera.zoom = 1 - 0.36 * apartAmount;
    camera.updateProjectionMatrix();
    controls.update();
    renderer.render(scene, camera);
  }
}

let last = performance.now();
let owed = 0;
function frame(now) {
  const real = Math.min((now - last) / 1000, 0.05);
  last = now;

  // Joining and separating eases. Turning first returns to the middle.
  if (apart) command(90);
  const ready = !apart || Math.abs(sim.angle - 90) < 0.5;
  if (ready) {
    const goal = apart ? 1 : 0;
    apartAmount += (goal - apartAmount) * (1 - Math.exp(-real * 7));
    if (Math.abs(goal - apartAmount) < 0.002) apartAmount = goal;
  }

  const slow = blockTest === 'push' && sim.touching
    || blockTest === 'caught' && simTime - blockTime < 0.2;
  owed += real * (slow ? SLOW : 1);
  while (owed >= SAMPLE_S) {
    owed -= SAMPLE_S;
    runScript();
    sim.update();
    simTime += SAMPLE_S;
    history.push([simTime, sim.measured, sim.expected]);
  }
  history = history.filter((p) => p[0] > simTime - PLOT_S);
  draw();
  requestAnimationFrame(frame);
}
resize();
requestAnimationFrame(frame);
