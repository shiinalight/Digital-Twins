import {
  WebGLRenderer, Scene, PerspectiveCamera, Group, Mesh, MeshStandardMaterial,
  ACESFilmicToneMapping, PCFShadowMap, Vector3, OrbitControls, GLTFLoader,
} from './lib/three.min.js';
import { buildDesk, Lens } from './desk.js';
import { Simulation, SAMPLE_S, BLOCK_ANGLE } from './twin.js';

const ui = Object.fromEntries(['view', 'status', 'angle', 'angleText', 'block', 'sweep', 'apart']
  .map((id) => [id, document.getElementById(id)]));

const AXIS_Z = 25;   // mm, height of the shared axis
const SLOW = 0.08;   // time factor while the arm hits the pencil
const PLOT_S = 4;
const rad = (deg) => (deg * Math.PI) / 180;

// The pencil rests on the round wall and touches the arm at BLOCK_ANGLE.
const PENCIL_R = 18.5, PENCIL_ANGLE = rad(BLOCK_ANGLE - 90 + 18);

// How far each part moves when the mount is taken apart.
const APART = {
  servo: [-24, 0, 0], screws0: [-36, 0, 0], screws1: [-36, 0, 0], arm: [-8, 0, 38],
  coupler: [0, 0, 38], nut: [4, 0, 38], pot: [26, 0, 0], shaft: [26, 0, 0],
};

// ---------- View ----------

const scene = new Scene();
const camera = new PerspectiveCamera(30, 1, 20, 2600);
camera.up.set(0, 0, 1);
const parts = {};
const turning = new Group(); // servo arm, coupler and potentiometer shaft
const ghost = new Group();   // where the twin expects them
turning.position.z = ghost.position.z = AXIS_Z;
ghost.visible = false;
scene.add(turning, ghost);

let renderer, controls, lens, desk;
const target = new Vector3(14, 10, 25);
let distance = 0; // of the start view, for the current window shape

async function setUp() {
  try {
    renderer = new WebGLRenderer({ canvas: ui.view, powerPreference: 'high-performance' });
  } catch {
    ui.status.textContent = 'This browser can’t show 3D graphics.';
    return;
  }
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  desk = buildDesk(scene, renderer);
  lens = new Lens(renderer, camera);
  controls = new OrbitControls(camera, ui.view);
  controls.target.copy(target);
  controls.enableDamping = true;
  controls.enablePan = false;
  controls.minPolarAngle = rad(15);
  controls.maxPolarAngle = rad(86);
  controls.minAzimuthAngle = rad(-40);
  controls.maxAzimuthAngle = rad(112);
  resize();
  new ResizeObserver(resize).observe(ui.view);

  try {
    const { scene: model } = await new GLTFLoader().loadAsync('mount.glb');
    const meshes = [];
    model.traverse((o) => o.isMesh && meshes.push(o));
    for (const mesh of meshes) {
      const { name, material } = mesh;
      mesh.castShadow = mesh.receiveShadow = true;
      if (['shaft', 'nut', 'screws0', 'screws1', 'pot'].includes(name)) {
        material.metalness = 0.75;
        material.roughness = 0.35;
      }
      if (name === 'servo') material.roughness = 0.3;
      parts[name] = mesh;
      if (['arm', 'coupler', 'shaft'].includes(name)) {
        mesh.geometry.translate(0, 0, -AXIS_Z);
        turning.add(mesh);
      } else {
        scene.add(mesh);
      }
    }
    ghost.add(new Mesh(parts.coupler.geometry, new MeshStandardMaterial({
      color: '#22c277', emissive: '#0c7a44', transparent: true, opacity: 0.55, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })));
  } catch {
    ui.status.textContent = 'The 3D model didn’t load. Try reloading the page.';
    return;
  }
  requestAnimationFrame((now) => { last = now; frame(now); });
}

function resize() {
  const w = ui.view.clientWidth, h = ui.view.clientHeight;
  if (!w || !h) return;
  renderer.setSize(w, h, false);
  lens.resize();
  camera.aspect = w / h;
  const old = distance;
  distance = 232 * Math.max(1, Math.min(1.75, 1.35 / camera.aspect));
  if (!old) camera.position.copy(target).add(new Vector3(0.592, -0.757, 0.276).multiplyScalar(distance));
  else camera.position.sub(controls.target).multiplyScalar(distance / old).add(controls.target);
  controls.minDistance = distance * 0.5;
  controls.maxDistance = distance * 1.5;
}

// ---------- Behaviour ----------

let sim = new Simulation(90);
let simTime = 0;
let history = [];
let sweeping = false;
let apart = false;
let apartAmount = 0;
let pencilIn = 0;     // 0 away, 1 in place
let blockTest = null; // null, 'approach', 'push', 'caught'
let blockTime = 0;

function setSweep(on) {
  sweeping = on;
  ui.sweep.setAttribute('aria-pressed', on);
}

function startBlockTest() {
  setSweep(false);
  blockTest = 'approach';
  blockTime = simTime;
  sim.command = 60;
  ui.block.textContent = 'Take the pencil away';
  ui.angle.disabled = ui.sweep.disabled = true;
}

function endBlockTest() {
  blockTest = null;
  sim = new Simulation(sim.angle);
  ui.block.textContent = 'Block the arm';
  ui.angle.disabled = ui.sweep.disabled = false;
}

ui.angle.addEventListener('input', () => { setSweep(false); sim.command = Number(ui.angle.value); });
ui.sweep.addEventListener('click', () => setSweep(!sweeping));
ui.block.addEventListener('click', () => (blockTest ? endBlockTest() : startBlockTest()));
ui.apart.addEventListener('click', () => {
  apart = !apart;
  ui.apart.setAttribute('aria-pressed', apart);
  ui.apart.textContent = apart ? 'Put together' : 'Take apart';
  if (apart) {
    setSweep(false);
    if (blockTest) endBlockTest();
  }
  ui.block.disabled = ui.sweep.disabled = ui.angle.disabled = apart;
});

function runScript() {
  const since = simTime - blockTime;
  if (blockTest === 'approach' && since > 1.5) {
    blockTest = 'push';
    sim.blocked = true;
    sim.command = 150;
  }
  if (blockTest === 'push' && sim.fault) {
    blockTest = 'caught';
    blockTime = simTime;
  }
  if (sweeping) sim.command = Math.floor(simTime / 1.1) % 2 ? 150 : 40;
}

// ---------- Drawing ----------

function statusText() {
  if (apart) return 'Two printed parts: the light mount and the orange coupler';
  if (blockTest === 'caught') return 'The twin noticed and stopped the servo';
  if (blockTest === 'push' && sim.touching) return 'Slow motion: green is where the arm should be';
  if (blockTest) return 'A pencil gets in the way…';
  return 'All good: the servo moves as the twin expects';
}

function drawScreen() {
  const { canvas, refresh } = desk.display;
  const c = canvas.getContext('2d');
  const alarm = blockTest === 'caught';
  c.fillStyle = '#122033';
  c.fillRect(0, 0, 960, 540);
  c.fillStyle = alarm ? '#ff5347' : '#3ddc84';
  c.beginPath(); c.arc(64, 82, 24, 0, 7); c.fill();
  c.font = '700 84px ui-rounded, "Nunito", system-ui, sans-serif';
  c.textBaseline = 'middle';
  c.textAlign = 'left';
  c.fillStyle = alarm ? '#ffb4ac' : '#8fe6ff';
  c.fillText(`${alarm ? 'Blocked at' : 'Servo'} ${Math.round(sim.measured)}°`, 112, 86);

  const x = (t) => 920 - ((simTime - t) / PLOT_S) * 880;
  const y = (deg) => 440 - (deg / 180) * 270;
  c.strokeStyle = '#2b3e57';
  c.lineWidth = 3;
  for (const deg of [0, 90, 180]) { c.beginPath(); c.moveTo(40, y(deg)); c.lineTo(920, y(deg)); c.stroke(); }
  c.lineJoin = 'round';
  for (const [key, color, width] of [[2, '#3ddc84', 12], [1, '#ff8a4f', 6]]) {
    c.strokeStyle = color;
    c.lineWidth = width;
    c.beginPath();
    history.forEach((p, i) => (i ? c.lineTo(x(p[0]), y(p[key])) : c.moveTo(x(p[0]), y(p[key]))));
    c.stroke();
  }
  c.font = '600 42px ui-rounded, "Nunito", system-ui, sans-serif';
  c.textAlign = 'right';
  c.fillStyle = '#ff8a4f'; c.fillText('measured', 690, 498);
  c.fillStyle = '#3ddc84'; c.fillText('expected', 920, 498);
  refresh();
}

function draw() {
  turning.rotation.x = rad(sim.angle - 90);
  ghost.rotation.x = rad(sim.expected - 90);
  ghost.visible = apartAmount === 0 && Math.abs(sim.expected - sim.angle) > 3 && Boolean(blockTest);
  for (const [name, d] of Object.entries(APART)) parts[name]?.position.set(...d.map((v) => v * apartAmount));
  desk.label.position.x = -6.5 + APART.servo[0] * apartAmount;
  desk.wires.visible = apartAmount < 0.02;

  const away = 1 - pencilIn;
  desk.blocker.visible = pencilIn > 0.01;
  desk.blocker.position.set(3 + 90 * away, -PENCIL_R * Math.sin(PENCIL_ANGLE),
    AXIS_Z + PENCIL_R * Math.cos(PENCIL_ANGLE) + 45 * away);

  if (document.activeElement !== ui.angle || sweeping || blockTest) ui.angle.value = sim.command;
  ui.angleText.textContent = `${Math.round(sim.command)}°`;
  const text = statusText();
  if (ui.status.textContent !== text) ui.status.textContent = text;
  ui.status.classList.toggle('alarm', blockTest === 'caught');
  drawScreen();

  controls.target.z = target.z + 14 * apartAmount;
  camera.zoom = 1 - 0.26 * apartAmount;
  camera.updateProjectionMatrix();
  controls.update();
  lens.render(scene, camera.position.distanceTo(controls.target) + 95);
}

let last = 0;
let owed = 0;
const ease = (value, goal, amount) => {
  const next = value + (goal - value) * amount;
  return Math.abs(goal - next) < 0.002 ? goal : next;
};

function frame(now) {
  const real = Math.min((now - last) / 1000, 0.05);
  last = now;

  if (apart) sim.command = 90; // turn back to the middle before separating
  if (!apart || Math.abs(sim.angle - 90) < 0.5) {
    apartAmount = ease(apartAmount, apart ? 1 : 0, 1 - Math.exp(-real * 7));
  }
  const wantPencil = blockTest && !(blockTest === 'approach' && simTime - blockTime < 0.5);
  pencilIn = ease(pencilIn, wantPencil ? 1 : 0, 1 - Math.exp(-real * 9));

  const slow = (blockTest === 'push' && sim.touching)
    || (blockTest === 'caught' && simTime - blockTime < 0.2);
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

setUp();
