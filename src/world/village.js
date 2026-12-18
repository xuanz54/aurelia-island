import * as THREE from 'three';
import { SITES, terrainHeightAt } from './terrain.js';
import { makeGlowSprite, mulberry32, shadowify, rngRange } from './utils.js';

/* ------------------------------------------------------------------ *
 *  Beach village, fire circle, sandy trail and festoon lights.
 * ------------------------------------------------------------------ */

const flameVertex = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const flameFragment = /* glsl */ `
  precision highp float;
  varying vec2 vUv;
  uniform float uTime;
  uniform float uStrength;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash21(i), hash21(i + vec2(1, 0)), f.x),
               mix(hash21(i + vec2(0, 1)), hash21(i + vec2(1, 1)), f.x), f.y);
  }

  void main() {
    vec2 p = vUv;
    float y = p.y;
    float x = (p.x - 0.5) * 2.0;
    x += sin(uTime * 3.4 + y * 5.0) * 0.08 * y;
    float width = mix(0.86, 0.04, pow(y, 0.72));
    float body = smoothstep(width, width * 0.18, abs(x));
    float n = noise(vec2(p.x * 5.0, y * 4.2 - uTime * 3.2));
    float n2 = noise(vec2(p.x * 11.0 + 4.0, y * 8.0 - uTime * 5.3));
    float lick = smoothstep(0.15, 0.7, body * (1.05 - y * 0.8) + n * 0.32 + n2 * 0.12 - 0.12);
    float tip = smoothstep(1.0, 0.42, y + n * 0.22 + n2 * 0.1);
    float flame = lick * tip;
    vec3 hot = vec3(1.0, 0.8, 0.4);
    vec3 mid = vec3(1.0, 0.44, 0.06);
    vec3 low = vec3(0.86, 0.12, 0.012);
    vec3 col = mix(low, mid, smoothstep(0.1, 0.75, body * (1.0 - y * 0.6) + n * 0.2));
    col = mix(col, hot, smoothstep(0.6, 1.0, body * (1.0 - y * 0.85)) * smoothstep(0.6, 0.08, y));
    // soft round falloff so the quads never read as flat cut-out cards
    float alpha = smoothstep(0.06, 0.5, flame);
    gl_FragColor = vec4(col * flame * 2.15 * uStrength * alpha, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

function makeWindowPanel(width, height) {
  const g = new THREE.Group();
  const frameMat = new THREE.MeshStandardMaterial({ color: '#4a3322', roughness: 0.82 });
  const frame = new THREE.Mesh(new THREE.BoxGeometry(width + 0.16, height + 0.16, 0.1), frameMat);
  const paneMat = new THREE.MeshStandardMaterial({
    color: '#3c3020',
    emissive: new THREE.Color('#ffb45c'),
    emissiveIntensity: 0.12,
    roughness: 0.3,
    metalness: 0.1,
  });
  const pane = new THREE.Mesh(new THREE.BoxGeometry(width, height, 0.06), paneMat);
  pane.position.z = 0.08;
  const mullion = new THREE.Mesh(new THREE.BoxGeometry(0.035, height, 0.08), frameMat);
  mullion.position.z = 0.13;
  const sill = new THREE.Mesh(new THREE.BoxGeometry(width + 0.28, 0.08, 0.18), frameMat);
  sill.position.set(0, -height / 2 - 0.08, 0.04);
  g.add(frame, pane, mullion, sill);
  return { group: g, paneMat };
}

function createRectHut(site, rotation, palette, windowMats) {
  const group = new THREE.Group();
  group.position.set(site.x, site.y, site.z);
  group.rotation.y = rotation;

  const wood = new THREE.MeshStandardMaterial({ color: palette.wood, roughness: 0.9 });
  const darkWood = new THREE.MeshStandardMaterial({ color: '#4c3020', roughness: 0.92 });
  const wall = new THREE.MeshStandardMaterial({ color: palette.wall, roughness: 0.97 });
  const thatch = new THREE.MeshStandardMaterial({ color: palette.thatch, roughness: 1, flatShading: true });
  const thatchDark = new THREE.MeshStandardMaterial({ color: palette.thatchDark, roughness: 1, flatShading: true });
  const fabric = new THREE.MeshStandardMaterial({ color: '#cf6d54', roughness: 0.95 });

  // stilted deck
  const platform = new THREE.Mesh(new THREE.BoxGeometry(5.8, 0.28, 5.2), wood);
  platform.position.y = 0.82;
  group.add(platform);
  const stiltGeo = new THREE.CylinderGeometry(0.14, 0.17, 1.6, 7);
  for (const [x, z] of [
    [-2.55, -2.3],
    [2.55, -2.3],
    [-2.55, 2.3],
    [2.55, 2.3],
    [-2.55, 0],
    [2.55, 0],
  ]) {
    const stilt = new THREE.Mesh(stiltGeo, darkWood);
    stilt.position.set(x, 0.12, z);
    group.add(stilt);
  }

  // cabin walls
  const body = new THREE.Mesh(new THREE.BoxGeometry(4.15, 2.55, 2.85), wall);
  body.position.set(0, 2.2, -0.65);
  group.add(body);

  // timber frame
  const postGeo = new THREE.BoxGeometry(0.16, 2.65, 0.16);
  for (const [x, z] of [
    [-2.04, -2.02],
    [2.04, -2.02],
    [-2.04, 0.72],
    [2.04, 0.72],
  ]) {
    const p = new THREE.Mesh(postGeo, darkWood);
    p.position.set(x, 2.22, z);
    group.add(p);
  }
  const topBeam = new THREE.Mesh(new THREE.BoxGeometry(4.35, 0.15, 0.15), darkWood);
  topBeam.position.set(0, 3.42, 0.78);
  const baseBeam = new THREE.Mesh(new THREE.BoxGeometry(4.35, 0.12, 0.12), darkWood);
  baseBeam.position.set(0, 0.98, 0.78);
  group.add(topBeam, baseBeam);

  // front door + window
  const door = new THREE.Mesh(new THREE.BoxGeometry(1.04, 2.05, 0.12), darkWood);
  door.position.set(-1.05, 2.02, 0.81);
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 8), new THREE.MeshStandardMaterial({ color: '#c8a35a', metalness: 0.8, roughness: 0.3 }));
  knob.position.set(-0.68, 2.0, 0.9);
  group.add(door, knob);

  const win = makeWindowPanel(1.25, 0.9);
  win.group.position.set(0.9, 2.35, 0.81);
  windowMats.push(win.paneMat);
  group.add(win.group);

  // porch posts and roof
  const porchPostGeo = new THREE.CylinderGeometry(0.08, 0.1, 2.55, 8);
  for (const x of [-2.25, 2.25]) {
    const p = new THREE.Mesh(porchPostGeo, darkWood);
    p.position.set(x, 2.2, 2.3);
    group.add(p);
  }
  const porchBeam = new THREE.Mesh(new THREE.BoxGeometry(4.75, 0.14, 0.14), darkWood);
  porchBeam.position.set(0, 3.4, 2.3);
  group.add(porchBeam);

  const roof = new THREE.Mesh(new THREE.ConeGeometry(4.2, 2.25, 4, 1), thatch);
  roof.rotation.y = Math.PI / 4;
  roof.position.set(0, 4.52, -0.18);
  roof.scale.z = 1.02;
  const roofTrim = new THREE.Mesh(new THREE.ConeGeometry(4.36, 0.55, 4, 1), thatchDark);
  roofTrim.rotation.y = Math.PI / 4;
  roofTrim.position.set(0, 3.56, -0.18);
  roofTrim.scale.z = 1.02;
  group.add(roof, roofTrim);

  // porch side rails
  for (const side of [-1, 1]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.09, 1.55), darkWood);
    rail.position.set(side * 2.7, 1.65, 1.55);
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 0.85, 6), darkWood);
    post.position.set(side * 2.7, 1.28, 2.3);
    group.add(rail, post);
  }

  // steps
  for (let i = 0; i < 2; i++) {
    const step = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.18, 0.6), wood);
    step.position.set(-0.4, 0.55 - i * 0.27, 2.8 + i * 0.5);
    group.add(step);
  }

  // low table, cushions & a rug on the porch
  const table = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.42, 0.12, 12), wood);
  table.position.set(0.65, 1.24, 1.6);
  const tableLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.2, 0.32, 8), darkWood);
  tableLeg.position.set(0.65, 1.04, 1.6);
  const rug = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.025, 1.2), fabric);
  rug.position.set(0.2, 0.98, 1.5);
  const cushion = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.18, 0.55), fabric);
  cushion.position.set(1.65, 1.1, 1.55);
  group.add(table, tableLeg, rug, cushion);

  // hanging lantern
  const lantern = makeHangingLantern();
  lantern.group.position.set(0.3, 2.85, 2.05);
  group.add(lantern.group);

  const light = new THREE.PointLight('#ffb763', 0, 16, 1.7);
  light.position.set(0.3, 2.55, 2.1);
  group.add(light);

  return { group, light, lanternMats: [lantern.mat] };
}

function createRoundHut(site, rotation, palette, windowMats) {
  const group = new THREE.Group();
  group.position.set(site.x, site.y, site.z);
  group.rotation.y = rotation;

  const wood = new THREE.MeshStandardMaterial({ color: palette.wood, roughness: 0.9 });
  const darkWood = new THREE.MeshStandardMaterial({ color: '#4a2f1f', roughness: 0.92 });
  const wall = new THREE.MeshStandardMaterial({ color: palette.wall, roughness: 0.96 });
  const thatch = new THREE.MeshStandardMaterial({ color: palette.thatch, roughness: 1, flatShading: true });
  const thatchDark = new THREE.MeshStandardMaterial({ color: palette.thatchDark, roughness: 1, flatShading: true });

  const deck = new THREE.Mesh(new THREE.CylinderGeometry(2.95, 2.95, 0.28, 24), wood);
  deck.position.y = 0.82;
  group.add(deck);

  const stiltGeo = new THREE.CylinderGeometry(0.13, 0.16, 1.55, 7);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const stilt = new THREE.Mesh(stiltGeo, darkWood);
    stilt.position.set(Math.cos(a) * 2.35, 0.12, Math.sin(a) * 2.35);
    group.add(stilt);
  }

  const body = new THREE.Mesh(new THREE.CylinderGeometry(1.92, 1.98, 2.45, 18), wall);
  body.position.y = 2.18;
  group.add(body);

  // horizontal teak bands
  for (let i = 0; i < 3; i++) {
    const band = new THREE.Mesh(new THREE.TorusGeometry(1.94, 0.045, 5, 32), darkWood);
    band.rotation.x = Math.PI / 2;
    band.position.y = 1.2 + i * 0.78;
    group.add(band);
  }

  // conical thatched roof with a thick fringe
  const roof = new THREE.Mesh(new THREE.ConeGeometry(3.55, 2.5, 18, 1), thatch);
  roof.position.y = 4.62;
  group.add(roof);
  const fringe = new THREE.Mesh(new THREE.ConeGeometry(3.78, 0.72, 18, 1, true), thatchDark);
  fringe.position.y = 3.55;
  group.add(fringe);

  const doorAngle = -0.08;
  const door = new THREE.Group();
  const panel = new THREE.Mesh(new THREE.BoxGeometry(0.92, 1.95, 0.1), darkWood);
  const frame = new THREE.Mesh(new THREE.BoxGeometry(1.12, 2.12, 0.07), wood);
  frame.position.z = -0.06;
  door.add(frame, panel);
  door.position.set(Math.sin(doorAngle) * 1.97, 1.98, Math.cos(doorAngle) * 1.97);
  door.rotation.y = doorAngle;
  group.add(door);
  const canopy = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.1, 0.85), thatchDark);
  canopy.position.set(Math.sin(doorAngle) * 2.15, 3.04, Math.cos(doorAngle) * 2.15);
  canopy.rotation.y = doorAngle;
  group.add(canopy);

  for (const a of [doorAngle - 1.35, doorAngle + 1.25]) {
    const win = makeWindowPanel(0.62, 0.72);
    win.group.position.set(Math.sin(a) * 1.94, 2.22, Math.cos(a) * 1.94);
    win.group.rotation.y = a;
    windowMats.push(win.paneMat);
    group.add(win.group);
  }

  // little porch posts
  for (const a of [-0.62, 0.48]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 2.35, 7), darkWood);
    post.position.set(Math.sin(a) * 2.55, 2.13, Math.cos(a) * 2.55);
    group.add(post);
  }

  const steps = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.18, 0.65), wood);
  steps.position.set(0, 0.5, 2.9);
  group.add(steps);

  const lantern = makeHangingLantern();
  lantern.group.position.set(-0.9, 2.75, 2.0);
  group.add(lantern.group);
  const light = new THREE.PointLight('#ffb763', 0, 15, 1.7);
  light.position.set(-0.9, 2.45, 2.05);
  group.add(light);

  return { group, light, lanternMats: [lantern.mat] };
}

function makeHangingLantern() {
  const group = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({
    color: '#3a2b18',
    emissive: new THREE.Color('#ffc06c'),
    emissiveIntensity: 0.2,
    roughness: 0.35,
  });
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 0.1, 8), new THREE.MeshStandardMaterial({ color: '#3b2b1b', roughness: 0.8 }));
  cap.position.y = 0.25;
  const cage = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.18, 0.36, 6, 1, true), mat);
  const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.65, 4), new THREE.MeshStandardMaterial({ color: '#2d2116', roughness: 1 }));
  cord.position.y = 0.6;
  group.add(cap, cage, cord);
  return { group, mat };
}

/* ---------------- campfire ---------------- */
function createCampfire() {
  const site = SITES.camp;
  const group = new THREE.Group();
  group.name = 'Campfire';
  group.position.set(site.x, site.y, site.z);

  const stoneMat = new THREE.MeshStandardMaterial({ color: '#6f685d', roughness: 1, flatShading: true });
  const stoneGeo = new THREE.DodecahedronGeometry(0.3, 0);
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + 0.2;
    const s = new THREE.Mesh(stoneGeo, stoneMat);
    s.position.set(Math.cos(a) * 0.9, 0.08, Math.sin(a) * 0.9);
    s.scale.set(0.8 + Math.random() * 0.4, 0.55 + Math.random() * 0.3, 0.8 + Math.random() * 0.4);
    s.rotation.set(Math.random(), Math.random() * 6, Math.random());
    group.add(s);
  }

  const logMat = new THREE.MeshStandardMaterial({ color: '#4b3220', roughness: 1 });
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI + 0.3;
    const log = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.16, 1.4, 7), logMat);
    log.position.set(Math.cos(a) * 0.22, 0.3, Math.sin(a) * 0.22);
    log.rotation.z = Math.PI / 2 - 0.25;
    log.rotation.y = a;
    group.add(log);
  }

  const emberMat = new THREE.MeshStandardMaterial({
    color: '#2a1308',
    emissive: new THREE.Color('#ff5c1e'),
    emissiveIntensity: 1.2,
    roughness: 0.8,
  });
  const emberBed = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.72, 0.12, 12), emberMat);
  emberBed.position.y = 0.16;
  group.add(emberBed);

  const flameMat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uStrength: { value: 0.4 } },
    vertexShader: flameVertex,
    fragmentShader: flameFragment,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    fog: false,
  });
  const flameGeo = new THREE.PlaneGeometry(1.35, 2.1, 1, 1);
  flameGeo.translate(0, 1.05, 0);
  const flames = [];
  for (let i = 0; i < 3; i++) {
    const f = new THREE.Mesh(flameGeo, flameMat);
    f.position.y = 0.18;
    f.rotation.y = (i / 3) * Math.PI;
    f.renderOrder = 22;
    group.add(f);
    flames.push(f);
  }

  const glow = makeGlowSprite('#ff9b52', 7.5, 0);
  glow.position.y = 1.2;
  group.add(glow);

  const fireLight = new THREE.PointLight('#ff9a4a', 0, 28, 1.7);
  fireLight.position.y = 1.35;
  group.add(fireLight);

  // driftwood benches
  for (const a of [0.6, 2.7, 4.7]) {
    const bench = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.31, 2.2, 8), logMat);
    bench.position.set(Math.cos(a) * 2.3, 0.35, Math.sin(a) * 2.3);
    bench.rotation.z = Math.PI / 2;
    bench.rotation.y = -a + Math.PI / 2;
    group.add(bench);
  }

  // tiki torches flanking the fire
  const torchMats = [];
  for (const a of [1.55, 4.45]) {
    const torch = new THREE.Group();
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.08, 2.0, 6), logMat);
    pole.position.y = 1.0;
    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.11, 0.26, 8), new THREE.MeshStandardMaterial({ color: '#3a2817', roughness: 0.9 }));
    bowl.position.y = 2.02;
    const fireMat = new THREE.MeshStandardMaterial({
      color: '#3b1607',
      emissive: new THREE.Color('#ff7b2d'),
      emissiveIntensity: 1.0,
      roughness: 0.6,
    });
    torchMats.push(fireMat);
    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.58, 7), fireMat);
    flame.position.y = 2.35;
    const torchGlow = makeGlowSprite('#ff9d55', 1.8, 0);
    torchGlow.position.y = 2.35;
    torch.add(pole, bowl, flame, torchGlow);
    torch.position.set(Math.cos(a) * 3.0, 0, Math.sin(a) * 3.0);
    group.add(torch);
  }

  // rising embers
  const emberCount = 55;
  const emberPositions = new Float32Array(emberCount * 3);
  const emberColors = new Float32Array(emberCount * 3);
  const emberSeeds = [];
  const emberRand = mulberry32(611);
  for (let i = 0; i < emberCount; i++) {
    emberSeeds.push({
      x: (emberRand() - 0.5) * 0.7,
      z: (emberRand() - 0.5) * 0.7,
      y: emberRand() * 3.2,
      speed: 0.25 + emberRand() * 0.55,
      drift: emberRand() * 6,
      phase: emberRand() * Math.PI * 2,
    });
    const c = new THREE.Color().setHSL(0.055 + emberRand() * 0.035, 0.95, 0.55 + emberRand() * 0.25);
    emberColors[i * 3] = c.r;
    emberColors[i * 3 + 1] = c.g;
    emberColors[i * 3 + 2] = c.b;
  }
  const emberGeo = new THREE.BufferGeometry();
  emberGeo.setAttribute('position', new THREE.BufferAttribute(emberPositions, 3));
  emberGeo.setAttribute('color', new THREE.BufferAttribute(emberColors, 3));
  const emberMatPts = new THREE.PointsMaterial({
    size: 0.085,
    vertexColors: true,
    transparent: true,
    opacity: 0.9,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    sizeAttenuation: true,
    map: null,
  });
  const embers = new THREE.Points(emberGeo, emberMatPts);
  group.add(embers);

  return {
    group,
    flameMat,
    emberMat,
    emberMatPts,
    emberSeeds,
    emberGeo,
    fireLight,
    glow,
    torchMats,
    emberBed,
  };
}

/* ---------------- sandy trail ---------------- */
function createTrail() {
  const path = new THREE.CatmullRomCurve3(
    [
      new THREE.Vector3(-15.5, 0, 41.5),
      new THREE.Vector3(-11.0, 0, 37.0),
      new THREE.Vector3(-6.0, 0, 31.0),
      new THREE.Vector3(-2.0, 0, 30.8),
      new THREE.Vector3(4.0, 0, 31.2),
      new THREE.Vector3(10.0, 0, 32.4),
      new THREE.Vector3(16.0, 0, 33.2),
      new THREE.Vector3(21.0, 0, 34.0),
    ],
    false,
    'catmullrom',
    0.35
  );

  const samples = 150;
  const halfWidth = 0.85;
  const positions = [];
  const uvs = [];
  const indices = [];
  const pts = path.getSpacedPoints(samples);
  for (let i = 0; i <= samples; i++) {
    const p = pts[i];
    const p2 = pts[Math.min(samples, i + 1)];
    const p0 = pts[Math.max(0, i - 1)];
    const tx = p2.x - p0.x;
    const tz = p2.z - p0.z;
    const len = Math.hypot(tx, tz) || 1;
    const nx = -tz / len;
    const nz = tx / len;
    const width = halfWidth * (0.88 + 0.12 * Math.sin(i * 0.24));
    for (const side of [-1, 1]) {
      const x = p.x + nx * width * side;
      const z = p.z + nz * width * side;
      positions.push(x, terrainHeightAt(x, z) + 0.055, z);
      uvs.push((side + 1) / 2, i / samples);
    }
    if (i < samples) {
      const a = i * 2;
      indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({
    color: '#c9ab7c',
    roughness: 1,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  return mesh;
}

/* ---------------- festoon lights over the camp ---------------- */
function createFestoonLights() {
  const group = new THREE.Group();
  const poleMat = new THREE.MeshStandardMaterial({ color: '#4c3220', roughness: 0.95 });
  const wireMat = new THREE.MeshStandardMaterial({ color: '#1f1c17', roughness: 0.7, metalness: 0.2 });
  const bulbMat = new THREE.MeshStandardMaterial({
    color: '#3b2a12',
    emissive: new THREE.Color('#ffd18a'),
    emissiveIntensity: 0.3,
    roughness: 0.25,
  });
  const glowMat = new THREE.SpriteMaterial({
    map: null,
    color: new THREE.Color('#ffc16b'),
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: false,
  });

  const anchors = [
    [-6.8, 35.4, 4.6],
    [-18.2, 34.0, 4.2],
  ];
  const points = [];
  for (const [x, z, h] of anchors) {
    const base = terrainHeightAt(x, z);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.11, h, 7), poleMat);
    pole.position.set(x, base + h / 2, z);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.22, 7), poleMat);
    cap.position.set(x, base + h + 0.08, z);
    group.add(pole, cap);
    points.push(new THREE.Vector3(x, base + h - 0.1, z));
  }

  const [a, b] = points;
  const count = 17;
  const curvePts = [];
  for (let i = 0; i <= count; i++) {
    const t = i / count;
    const p = new THREE.Vector3().lerpVectors(a, b, t);
    p.y -= Math.sin(Math.PI * t) * 1.05;
    curvePts.push(p);
  }
  const curve = new THREE.CatmullRomCurve3(curvePts);
  const wire = new THREE.Mesh(new THREE.TubeGeometry(curve, 50, 0.018, 5, false), wireMat);
  group.add(wire);

  // lazy: share a glow material via the sprite's material after creation
  const glowTexture = makeGlowSprite('#ffd18a', 0.5, 0).material.map;
  glowMat.map = glowTexture;

  for (let i = 1; i < count; i++) {
    const p = curvePts[i];
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.075, 8, 6), bulbMat);
    bulb.position.copy(p);
    bulb.position.y -= 0.09;
    const glow = new THREE.Sprite(glowMat);
    glow.position.copy(bulb.position);
    glow.scale.setScalar(0.55);
    group.add(bulb, glow);
  }

  return { group, bulbMat, glowMat };
}

export function createVillage() {
  const group = new THREE.Group();
  group.name = 'Village';
  const windowMats = [];
  const lanternMats = [];
  const pointLights = [];

  const hutA = createRectHut(
    SITES.hutA,
    -0.08,
    { wood: '#8d5e3b', wall: '#eadcc0', thatch: '#b58d54', thatchDark: '#7f5d35' },
    windowMats
  );
  const hutB = createRoundHut(
    SITES.hutB,
    0.2,
    { wood: '#7d4e31', wall: '#8e5f3d', thatch: '#bd9559', thatchDark: '#856338' },
    windowMats
  );
  const hutC = createRoundHut(
    SITES.hutC,
    -0.35,
    { wood: '#8b5b37', wall: '#e2cba6', thatch: '#a97f49', thatchDark: '#73532f' },
    windowMats
  );

  group.add(hutA.group, hutB.group, hutC.group);
  for (const h of [hutA, hutB, hutC]) {
    pointLights.push(h.light);
    lanternMats.push(...h.lanternMats);
  }

  const camp = createCampfire();
  group.add(camp.group);

  const trail = createTrail();
  group.add(trail);

  const festoon = createFestoonLights();
  group.add(festoon.group);

  // small driftwood pile beside the trail
  const driftMat = new THREE.MeshStandardMaterial({ color: '#8b7458', roughness: 1 });
  for (let i = 0; i < 5; i++) {
    const d = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.16, 1.1 + Math.random() * 1.4, 6), driftMat);
    const x = 10.5 + Math.random() * 2.5;
    const z = 37.5 + Math.random() * 2;
    d.position.set(x, terrainHeightAt(x, z) + 0.15, z);
    d.rotation.set(Math.PI / 2, Math.random() * 3, Math.random() * 0.3);
    group.add(d);
  }

  shadowify(group);

  const emberPositions = camp.emberGeo.attributes.position.array;
  const fireBaseY = camp.group.position.y;

  function update(ctx) {
    const night = ctx.nightFactor;
    const dusk = ctx.duskFactor;
    const glow = 0.12 + night * 4.2 + dusk * 1.2;
    for (const m of windowMats) m.emissiveIntensity = glow;
    for (const m of lanternMats) m.emissiveIntensity = 0.18 + night * 4.5 + dusk * 1.3;

    for (const l of pointLights) l.intensity = 0.6 + night * 19 + dusk * 7;

    // fire
    const t = ctx.elapsed;
    const flicker = 0.78 + 0.22 * Math.sin(t * 11.3) * Math.sin(t * 4.1 + 1.3);
    camp.flameMat.uniforms.uTime.value = t;
    camp.flameMat.uniforms.uStrength.value = (0.16 + night * 0.92 + dusk * 0.26) * flicker;
    camp.fireLight.intensity = (5 + night * 85 + dusk * 22) * (0.82 + 0.18 * flicker);
    camp.glow.material.opacity = (0.02 + night * 0.34 + dusk * 0.1) * flicker;
    camp.glow.scale.setScalar(6.5 + night * 2.5 + flicker * 0.8);
    camp.emberMatPts.opacity = 0.25 + night * 0.75;
    camp.emberMat.emissiveIntensity = 0.8 + night * 2.6;
    for (const m of camp.torchMats) m.emissiveIntensity = 0.4 + night * 3.2 + dusk * 1.2;

    // embers drift upward
    for (let i = 0; i < camp.emberSeeds.length; i++) {
      const s = camp.emberSeeds[i];
      const life = (t * s.speed + s.phase * 0.3) % 1;
      const y = 0.25 + life * 3.4;
      emberPositions[i * 3] = s.x + Math.sin(t * 0.9 + s.phase) * 0.18 * life + Math.sin(t * 2.4 + s.drift) * 0.06;
      emberPositions[i * 3 + 1] = y;
      emberPositions[i * 3 + 2] = s.z + Math.cos(t * 0.7 + s.phase) * 0.18 * life;
    }
    camp.emberGeo.attributes.position.needsUpdate = true;

    // festoon bulbs
    festoon.bulbMat.emissiveIntensity = 0.2 + night * 4.8 + dusk * 1.4;
    festoon.glowMat.opacity = night * 0.42 + dusk * 0.12;

    // trail is always just a little damp-looking
    trail.material.color.setHSL(0.095, 0.32, 0.64 - night * 0.12);
  }

  return { group, update, camp, pointLights };
}
