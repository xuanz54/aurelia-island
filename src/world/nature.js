import * as THREE from 'three';
import { SITES, terrainHeightAt, terrainNormalAt } from './terrain.js';
import { composeMatrix, getGlowTexture, makeGlowSprite, makeRockGeometry, mulberry32, rngRange, shadowify } from './utils.js';

/* ------------------------------------------------------------------ *
 *  Palms, jungle, rocks, clouds, gulls, fireflies & a hammock.
 *  Everything is generated from primitives and deterministic noise.
 * ------------------------------------------------------------------ */

const TAU = Math.PI * 2;
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _v = new THREE.Vector3();

function distToTrail(x, z) {
  const pts = [
    [-15.5, 41.5],
    [-11, 37],
    [-6, 31],
    [-2, 30.8],
    [4, 31.2],
    [10, 32.4],
    [16, 33.2],
    [21, 34],
  ];
  let best = Infinity;
  for (let i = 0; i < pts.length - 1; i++) {
    const [x1, z1] = pts[i];
    const [x2, z2] = pts[i + 1];
    const dx = x2 - x1;
    const dz = z2 - z1;
    const l2 = dx * dx + dz * dz;
    let t = ((x - x1) * dx + (z - z1) * dz) / l2;
    t = Math.max(0, Math.min(1, t));
    const px = x1 + dx * t;
    const pz = z1 + dz * t;
    best = Math.min(best, Math.hypot(x - px, z - pz));
  }
  return best;
}

function nearStructure(x, z, pad = 0) {
  const checks = [
    [SITES.lighthouse.x, SITES.lighthouse.z, 7.2],
    [SITES.hutA.x, SITES.hutA.z, 4.7],
    [SITES.hutB.x, SITES.hutB.z, 4.4],
    [SITES.hutC.x, SITES.hutC.z, 4.4],
    [SITES.camp.x, SITES.camp.z, 3.8],
    [SITES.dock.x, SITES.dock.z, 4.0],
    [43.6, 58.3, 6.5],
  ];
  for (const [cx, cz, r] of checks) {
    if (Math.hypot(x - cx, z - cz) < r + pad) return true;
  }
  return false;
}

/* ---------------- palms ---------------- */
function buildTrunkGeometry(curve, seed) {
  const rand = mulberry32(seed);
  const segments = 13;
  const radial = 7;
  const frames = curve.computeFrenetFrames(segments, false);
  const positions = [];
  const colors = [];
  const indices = [];
  const cBase = new THREE.Color('#5f432b');
  const cTop = new THREE.Color('#a98658');
  const col = new THREE.Color();

  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const p = curve.getPointAt(t);
    const radius = (0.31 * (1 - t) + 0.12 * t) * (1 + 0.13 * Math.sin(t * Math.PI));
    const normal = frames.normals[i];
    const binormal = frames.binormals[i];
    for (let j = 0; j < radial; j++) {
      const a = (j / radial) * TAU;
      const nx = Math.cos(a);
      const nz = Math.sin(a);
      const rx = p.x + (normal.x * nx + binormal.x * nz) * radius;
      const ry = p.y + (normal.y * nx + binormal.y * nz) * radius;
      const rz = p.z + (normal.z * nx + binormal.z * nz) * radius;
      positions.push(rx, ry, rz);
      const band = 0.78 + 0.22 * (0.5 + 0.5 * Math.sin(t * 56 + j * 0.1));
      const shade = band * (0.86 + rand() * 0.14);
      col.copy(cBase).lerp(cTop, Math.min(1, t * 1.15 + 0.05)).multiplyScalar(shade);
      colors.push(col.r, col.g, col.b);
    }
  }
  for (let i = 0; i < segments; i++) {
    for (let j = 0; j < radial; j++) {
      const a = i * radial + j;
      const b = i * radial + ((j + 1) % radial);
      const c = (i + 1) * radial + j;
      const d = (i + 1) * radial + ((j + 1) % radial);
      indices.push(a, c, b, b, c, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function buildCrownGeometry(seed) {
  const rand = mulberry32(seed);
  const positions = [];
  const colors = [];
  const fronds = 11 + Math.floor(rand() * 3);
  const greens = [
    new THREE.Color('#2c6134'),
    new THREE.Color('#39783b'),
    new THREE.Color('#4d8a3f'),
    new THREE.Color('#6b9c43'),
    new THREE.Color('#839f48'),
  ];
  const cBase = new THREE.Color();
  const cTip = new THREE.Color();
  const col = new THREE.Color();

  const centerAt = (t, L) => new THREE.Vector3(0, 1.25 * t - 2.05 * t * t, L * t);

  function pushTri(a, b, c, colorA, colorB, colorC) {
    positions.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
    colors.push(colorA.r, colorA.g, colorA.b, colorB.r, colorB.g, colorB.b, colorC.r, colorC.g, colorC.b);
  }

  for (let f = 0; f < fronds; f++) {
    const angle = (f / fronds) * TAU + (rand() - 0.5) * 0.28;
    const tilt = -0.24 + rand() * 0.5 + (f % 4 === 0 ? 0.18 : 0);
    const L = 3.2 + rand() * 1.9;
    const base = greens[Math.floor(rand() * greens.length)];
    const tip = greens[Math.min(greens.length - 1, Math.floor(rand() * greens.length) + 1)];
    const rot = new THREE.Matrix4().makeRotationY(angle).multiply(new THREE.Matrix4().makeRotationX(tilt));
    const steps = 10;

    // feathery leaflets on both sides of the rib
    for (let i = 0; i < steps; i++) {
      const t0 = 0.1 + (i / steps) * 0.87;
      const t1 = 0.1 + ((i + 1) / steps) * 0.87;
      const c0 = centerAt(t0, L).applyMatrix4(rot);
      const c1 = centerAt(t1, L).applyMatrix4(rot);
      const width = Math.sin(Math.PI * Math.min(1, t1 * 1.04)) * (0.6 + rand() * 0.26) * (L / 4.2);
      for (const side of [-1, 1]) {
        const rootA = c0.clone();
        const rootB = c1.clone();
        rootA.x += side * 0.025;
        rootB.x += side * 0.025;
        const tipA = c1.clone();
        tipA.x += side * width;
        tipA.y -= 0.16 + rand() * 0.1;
        tipA.z += 0.1 + rand() * 0.12;
        const tipB = c0.clone();
        tipB.x += side * width * 0.68;
        tipB.y -= 0.08;
        tipB.z += 0.16;

        cBase.copy(base).multiplyScalar(0.76 + rand() * 0.1);
        cTip.copy(tip).multiplyScalar(0.9 + rand() * 0.16);
        col.copy(cBase);
        pushTri(rootA, rootB, tipA, cBase, cTip, cTip);
        pushTri(rootA, tipA, tipB, cBase, cTip, cTip);
      }
    }

    // dark central rib
    const ribSteps = 9;
    for (let i = 0; i < ribSteps; i++) {
      const t0 = 0.08 + (i / ribSteps) * 0.9;
      const t1 = 0.08 + ((i + 1) / ribSteps) * 0.9;
      const a = centerAt(t0, L).applyMatrix4(rot);
      const b = centerAt(t1, L).applyMatrix4(rot);
      const side = new THREE.Vector3(0.026, 0, 0);
      col.copy(base).multiplyScalar(0.52);
      pushTri(a.clone().sub(side), a.clone().add(side), b.clone().add(side), col, col, col);
      pushTri(a.clone().sub(side), b.clone().add(side), b.clone().sub(side), col, col, col);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

function createPalm(seed, heightScale = 1) {
  const rand = mulberry32(seed);
  const group = new THREE.Group();
  const height = rngRange(rand, 7.2, 11.8) * heightScale;
  const leanAngle = rand() * TAU;
  const lean = rngRange(rand, 0.7, 2.5);
  const bend = new THREE.Vector3(Math.cos(leanAngle) * lean, 0, Math.sin(leanAngle) * lean);
  const points = [
    new THREE.Vector3(0, -0.5, 0),
    new THREE.Vector3(bend.x * 0.1, height * 0.28, bend.z * 0.1),
    new THREE.Vector3(bend.x * 0.36, height * 0.58, bend.z * 0.36),
    new THREE.Vector3(bend.x * 0.7, height * 0.84, bend.z * 0.7),
    new THREE.Vector3(bend.x, height, bend.z),
  ];
  const curve = new THREE.CatmullRomCurve3(points, false, 'catmullrom', 0.45);
  const trunk = new THREE.Mesh(buildTrunkGeometry(curve, seed), palmTrunkMat);
  trunk.castShadow = true;
  trunk.receiveShadow = true;
  group.add(trunk);

  const crown = new THREE.Mesh(buildCrownGeometry(seed + 77), palmLeafMat);
  crown.position.copy(points[points.length - 1]);
  crown.rotation.y = rand() * TAU;
  crown.castShadow = true;
  crown.receiveShadow = false;
  group.add(crown);

  return { group, crown, height, seed, phase: rand() * TAU, lean };
}

const palmTrunkMat = new THREE.MeshStandardMaterial({
  vertexColors: true,
  roughness: 0.96,
  metalness: 0,
});
const palmLeafMat = new THREE.MeshStandardMaterial({
  vertexColors: true,
  roughness: 0.7,
  metalness: 0,
  side: THREE.DoubleSide,
});

function createPalms() {
  const group = new THREE.Group();
  group.name = 'Palms';
  const palms = [];
  const coconuts = [];
  const rand = mulberry32(91407);
  const hero = [
    [-16.5, 34, 1.02],
    [-10.8, 32.8, 1.12],
    [-22, 28, 0.92],
    [-19, 27.5, 1.04],
    [-27, 20, 0.86],
    [-33, 29, 0.88],
    [12, 29, 0.95],
    [21.5, 29, 1.06],
    [28, 26, 0.98],
    [24.5, 30, 0.84],
    [-24, 30, 0.94],
    [8.5, 30, 0.96],
    [2, 28, 0.88],
    [-8, 32.5, 0.88],
    [32, 28, 0.8],
    [-35, 24, 0.72],
    [13, 34, 0.8],
    [-10, 36, 0.94],
    [6, 33, 0.9],
    [-3, 29, 0.9],
    [18, 32, 0.8],
    [-21, 34, 0.86],
  ];

  const place = (x, z, scale) => {
    const h = terrainHeightAt(x, z);
    if (h < 0.45 || h > 10) return false;
    if (nearStructure(x, z, 0.2)) return false;
    if (distToTrail(x, z) < 1.4) return false;
    for (const p of palms) {
      if (Math.hypot(p.x - x, p.z - z) < 2.3) return false;
    }
    const palm = createPalm(501 + palms.length * 37, scale);
    palm.group.position.set(x, h, z);
    palm.group.rotation.y = rand() * TAU;
    palm.x = x;
    palm.z = z;
    palm.baseY = h;
    group.add(palm.group);
    palms.push(palm);

    // crown centre, used only for coconuts and optional hammock anchors
    palm.group.updateMatrixWorld(true);
    const crownWorld = palm.crown.getWorldPosition(new THREE.Vector3());
    for (let i = 0; i < 3; i++) {
      const a = rand() * TAU;
      coconuts.push({
        x: crownWorld.x + Math.cos(a) * 0.3,
        y: crownWorld.y - 0.32 - rand() * 0.25,
        z: crownWorld.z + Math.sin(a) * 0.3,
        s: 0.1 + rand() * 0.06,
      });
    }
    return true;
  };

  for (const [x, z, s] of hero) place(x, z, s);

  let attempts = 0;
  while (palms.length < 35 && attempts < 3000) {
    attempts++;
    const x = rngRange(rand, -48, 48);
    const z = rngRange(rand, -42, 48);
    const h = terrainHeightAt(x, z);
    if (h < 0.65 || h > 9) continue;
    const n = terrainNormalAt(x, z);
    if (n.y < 0.78) continue;
    if (Math.hypot(x, z) > 64) continue;
    place(x, z, 0.75 + rand() * 0.4);
  }

  // coconuts across every palm
  const coconutGeo = new THREE.IcosahedronGeometry(1, 0);
  const coconutMat = new THREE.MeshStandardMaterial({ color: '#6b4a2b', roughness: 0.9, flatShading: true });
  const coconutMesh = new THREE.InstancedMesh(coconutGeo, coconutMat, coconuts.length);
  coconuts.forEach((c, i) => {
    coconutMesh.setMatrixAt(i, composeMatrix(c.x, c.y, c.z, rand(), rand(), rand(), c.s, c.s * 1.15, c.s));
  });
  coconutMesh.castShadow = true;
  coconutMesh.instanceMatrix.needsUpdate = true;
  group.add(coconutMesh);

  return { group, palms };
}

/* ---------------- hammock ---------------- */
function createHammock(palms) {
  if (palms.length < 2) return null;
  const findNear = (x, z) =>
    palms.reduce((best, p) => (Math.hypot(p.x - x, p.z - z) < Math.hypot(best.x - x, best.z - z) ? p : best), palms[0]);
  const a = findNear(-16.5, 34);
  const b = findNear(-10.8, 32.8);
  if (a === b) return null;

  const A = new THREE.Vector3(a.x, a.baseY + 2.0, a.z);
  const B = new THREE.Vector3(b.x, b.baseY + 1.9, b.z);
  const mid = new THREE.Vector3().lerpVectors(A, B, 0.5);
  mid.y -= 0.85;
  const curve = new THREE.CatmullRomCurve3([A, mid, B], false, 'catmullrom', 0.5);
  const samples = 28;
  const positions = [];
  const indices = [];
  const width = 0.74;
  for (let i = 0; i <= samples; i++) {
    const t = i / samples;
    const p = curve.getPoint(t);
    const tan = curve.getTangent(t);
    const side = new THREE.Vector3(-tan.z, 0, tan.x).normalize();
    for (const s of [-1, 1]) {
      positions.push(p.x + side.x * width * 0.5 * s, p.y, p.z + side.z * width * 0.5 * s);
    }
    if (i < samples) {
      const k = i * 2;
      indices.push(k, k + 2, k + 1, k + 1, k + 2, k + 3);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({
    color: '#cf7056',
    roughness: 0.92,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;

  const ropeMat = new THREE.MeshStandardMaterial({ color: '#b9a783', roughness: 1 });
  const group = new THREE.Group();
  for (const [p, anchor] of [
    [A, a],
    [B, b],
  ]) {
    const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.6, 5), ropeMat);
    rope.position.set(p.x, p.y + 0.22, p.z);
    group.add(rope);
  }
  group.add(mesh);
  return group;
}

/* ---------------- jungle ---------------- */
function createJungle() {
  const group = new THREE.Group();
  group.name = 'Jungle';
  const rand = mulberry32(55192);
  const trunks = [];
  const blobs = [];
  const shrubs = [];
  const grass = [];

  for (let i = 0; i < 92; i++) {
    let x = 0;
    let z = 0;
    let h = 0;
    let ok = false;
    for (let tries = 0; tries < 90; tries++) {
      x = rngRange(rand, -40, 40);
      z = rngRange(rand, -39, 39);
      h = terrainHeightAt(x, z);
      if (h < 6.2 || h > 34) continue;
      if (terrainNormalAt(x, z).y < 0.56) continue;
      if (Math.hypot(x - SITES.lighthouse.x, z - SITES.lighthouse.z) < 8) continue;
      ok = true;
      break;
    }
    if (!ok) continue;
    const th = rngRange(rand, 3.5, 7.8);
    trunks.push({ x, y: h + th / 2, z, sx: 0.7 + rand() * 0.5, sy: th, sz: 0.7 + rand() * 0.5, ry: rand() * TAU });
    const blobsCount = 3 + Math.floor(rand() * 3);
    for (let b = 0; b < blobsCount; b++) {
      const a = rand() * TAU;
      const r = rngRange(rand, 0.2, 1.9);
      const sx = rngRange(rand, 1.7, 3.1);
      const sy = rngRange(rand, 1.1, 2.3);
      const sz = rngRange(rand, 1.7, 3.1);
      blobs.push({
        x: x + Math.cos(a) * r,
        y: h + th + rngRange(rand, -0.9, 1.4),
        z: z + Math.sin(a) * r,
        sx,
        sy,
        sz,
        ry: rand() * TAU,
        tint: rand(),
      });
    }
  }

  for (let i = 0; i < 220; i++) {
    const x = rngRange(rand, -46, 46);
    const z = rngRange(rand, -43, 47);
    const h = terrainHeightAt(x, z);
    if (h < 1.4 || h > 17) continue;
    if (terrainNormalAt(x, z).y < 0.78) continue;
    if (nearStructure(x, z, -1.2)) continue;
    if (distToTrail(x, z) < 1.0) continue;
    shrubs.push({
      x,
      y: h + 0.28,
      z,
      sx: rngRange(rand, 0.4, 1.2),
      sy: rngRange(rand, 0.28, 0.8),
      sz: rngRange(rand, 0.4, 1.2),
      ry: rand() * TAU,
      tint: rand(),
    });
  }

  for (let i = 0; i < 520; i++) {
    const x = rngRange(rand, -48, 48);
    const z = rngRange(rand, -44, 49);
    const h = terrainHeightAt(x, z);
    if (h < 1.1 || h > 11) continue;
    if (terrainNormalAt(x, z).y < 0.82) continue;
    if (nearStructure(x, z, -2.1)) continue;
    if (distToTrail(x, z) < 0.75) continue;
    grass.push({
      x,
      y: h + 0.02,
      z,
      s: rngRange(rand, 0.55, 1.35),
      ry: rand() * TAU,
      tint: rand(),
    });
  }

  // mossy scrub clinging to the steeper volcanic flanks so the high ground
  // reads as living green cover rather than bare rock
  const moss = [];
  for (let i = 0; i < 720; i++) {
    const x = rngRange(rand, -40, 40);
    const z = rngRange(rand, -38, 38);
    const h = terrainHeightAt(x, z);
    if (h < 8.5 || h > 35) continue;
    if (nearStructure(x, z, -1.2)) continue;
    const ny = terrainNormalAt(x, z).y;
    if (ny < 0.4) continue;
    moss.push({
      x,
      y: h - 0.3,
      z,
      sx: rngRange(rand, 0.9, 2.0),
      sy: rngRange(rand, 0.6, 1.15),
      sz: rngRange(rand, 0.9, 2.0),
      ry: rand() * TAU,
      tint: rand(),
      steep: ny < 0.66,
    });
  }

  // trunks
  const trunkGeo = new THREE.CylinderGeometry(0.18, 0.3, 1, 6);
  const trunkMat = new THREE.MeshStandardMaterial({ color: '#5e4530', roughness: 0.98 });
  const trunkMesh = new THREE.InstancedMesh(trunkGeo, trunkMat, trunks.length);
  trunks.forEach((t, i) => {
    trunkMesh.setMatrixAt(i, composeMatrix(t.x, t.y, t.z, 0, t.ry, 0, t.sx, t.sy, t.sz));
  });
  trunkMesh.castShadow = true;
  trunkMesh.receiveShadow = true;
  trunkMesh.instanceMatrix.needsUpdate = true;
  group.add(trunkMesh);

  // canopy blobs
  const blobGeo = new THREE.IcosahedronGeometry(1, 1);
  const blobMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.93, flatShading: true });
  const blobMesh = new THREE.InstancedMesh(blobGeo, blobMat, blobs.length);
  const cA = new THREE.Color('#2f6538');
  const cB = new THREE.Color('#5f8f44');
  const cC = new THREE.Color('#86a84b');
  const col = new THREE.Color();
  blobs.forEach((b, i) => {
    blobMesh.setMatrixAt(i, composeMatrix(b.x, b.y, b.z, 0, b.ry, 0, b.sx, b.sy, b.sz));
    col.copy(cA).lerp(b.tint > 0.7 ? cC : cB, b.tint * 0.85);
    blobMesh.setColorAt(i, col);
  });
  blobMesh.castShadow = true;
  blobMesh.receiveShadow = true;
  blobMesh.instanceMatrix.needsUpdate = true;
  blobMesh.instanceColor.needsUpdate = true;
  group.add(blobMesh);

  // moss clumps on the mountain flanks
  const mossGeo = new THREE.IcosahedronGeometry(1, 1);
  const mossMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.96, flatShading: true });
  const mossMesh = new THREE.InstancedMesh(mossGeo, mossMat, moss.length);
  const mA = new THREE.Color('#35653a');
  const mB = new THREE.Color('#6f9646');
  moss.forEach((m, i) => {
    mossMesh.setMatrixAt(i, composeMatrix(m.x, m.y, m.z, 0, m.ry, 0, m.sx, m.sy, m.sz));
    col.copy(mA).lerp(mB, m.tint * 0.85);
    if (m.steep) col.multiplyScalar(0.9);
    mossMesh.setColorAt(i, col);
  });
  mossMesh.castShadow = true;
  mossMesh.receiveShadow = true;
  mossMesh.instanceMatrix.needsUpdate = true;
  mossMesh.instanceColor.needsUpdate = true;
  group.add(mossMesh);

  // shrubs
  const shrubGeo = new THREE.IcosahedronGeometry(1, 0);
  const shrubMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.95, flatShading: true });
  const shrubMesh = new THREE.InstancedMesh(shrubGeo, shrubMat, shrubs.length);
  const sA = new THREE.Color('#3e7137');
  const sB = new THREE.Color('#7f9b4c');
  shrubs.forEach((s, i) => {
    shrubMesh.setMatrixAt(i, composeMatrix(s.x, s.y, s.z, 0, s.ry, 0, s.sx, s.sy, s.sz));
    col.copy(sA).lerp(sB, s.tint * 0.9);
    shrubMesh.setColorAt(i, col);
  });
  shrubMesh.castShadow = true;
  shrubMesh.receiveShadow = true;
  shrubMesh.instanceMatrix.needsUpdate = true;
  shrubMesh.instanceColor.needsUpdate = true;
  group.add(shrubMesh);

  // grass tufts
  const grassPositions = [];
  const bladeCount = 5;
  for (let i = 0; i < bladeCount; i++) {
    const a = (i / bladeCount) * TAU + 0.2;
    const w = 0.035;
    const lean = 0.16;
    const cx = Math.cos(a) * lean;
    const cz = Math.sin(a) * lean;
    const px = -Math.sin(a) * w;
    const pz = Math.cos(a) * w;
    grassPositions.push(-px, 0, -pz, px, 0, pz, cx, 0.55 + (i % 2) * 0.22, cz);
  }
  const grassGeo = new THREE.BufferGeometry();
  grassGeo.setAttribute('position', new THREE.Float32BufferAttribute(grassPositions, 3));
  grassGeo.computeVertexNormals();
  const grassMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    roughness: 0.95,
    side: THREE.DoubleSide,
    flatShading: true,
  });
  const grassMesh = new THREE.InstancedMesh(grassGeo, grassMat, grass.length);
  const gA = new THREE.Color('#5f8737');
  const gB = new THREE.Color('#9cab54');
  grass.forEach((g, i) => {
    grassMesh.setMatrixAt(i, composeMatrix(g.x, g.y, g.z, 0, g.ry, 0, g.s, g.s, g.s));
    col.copy(gA).lerp(gB, g.tint * 0.8);
    grassMesh.setColorAt(i, col);
  });
  grassMesh.receiveShadow = true;
  grassMesh.instanceMatrix.needsUpdate = true;
  grassMesh.instanceColor.needsUpdate = true;
  group.add(grassMesh);

  return group;
}

/* ---------------- rocks & sea stacks ---------------- */
function createRocks() {
  const group = new THREE.Group();
  group.name = 'Rocks';
  const rand = mulberry32(22391);
  const items = [];

  const shoreRadius = (theta) => {
    let lo = 12;
    let hi = 92;
    for (let i = 0; i < 20; i++) {
      const mid = (lo + hi) / 2;
      const h = terrainHeightAt(Math.cos(theta) * mid, Math.sin(theta) * mid);
      if (h > 0.2) lo = mid;
      else hi = mid;
    }
    return (lo + hi) / 2;
  };

  for (let i = 0; i < 52; i++) {
    const theta = rand() * TAU;
    const r = shoreRadius(theta) + rngRange(rand, -2.5, 2.8);
    const x = Math.cos(theta) * r;
    const z = Math.sin(theta) * r;
    const h = terrainHeightAt(x, z);
    if (h < -1.4 || h > 2.5) continue;
    if (Math.hypot(x - SITES.dock.x, z - SITES.dock.z) < 6) continue;
    const s = rngRange(rand, 0.3, 1.35);
    items.push({
      x,
      y: h + s * 0.22,
      z,
      rx: rand() * TAU,
      ry: rand() * TAU,
      rz: rand() * TAU,
      sx: s * rngRange(rand, 0.75, 1.4),
      sy: s * rngRange(rand, 0.45, 0.95),
      sz: s * rngRange(rand, 0.75, 1.4),
      tint: rand(),
    });
  }

  for (let i = 0; i < 34; i++) {
    const a = rand() * TAU;
    const r = rngRange(rand, 6, 17);
    const x = SITES.lighthouse.x + Math.cos(a) * r;
    const z = SITES.lighthouse.z + Math.sin(a) * r;
    const h = terrainHeightAt(x, z);
    if (h < 1.5) continue;
    if (Math.hypot(x - SITES.lighthouse.x, z - SITES.lighthouse.z) < 4.2) continue;
    const s = rngRange(rand, 1.0, 2.9);
    items.push({
      x,
      y: h + s * 0.14,
      z,
      rx: rand() * TAU,
      ry: rand() * TAU,
      rz: rand() * TAU,
      sx: s * rngRange(rand, 0.8, 1.5),
      sy: s * rngRange(rand, 0.55, 1.1),
      sz: s * rngRange(rand, 0.8, 1.5),
      tint: rand(),
    });
  }

  // sea stacks in the sunset water off the lighthouse
  const stacks = [
    [-52, -30, 3.8],
    [-45.5, -36, 2.8],
    [-59, -18, 2.2],
    [-50, -18, 1.7],
  ];
  for (const [sx, sz, s] of stacks) {
    for (let k = 0; k < 3; k++) {
      const scale = s * (1 - k * 0.2);
      items.push({
        x: sx + rngRange(rand, -0.6, 0.6),
        y: -1.8 + k * s * 1.2,
        z: sz + rngRange(rand, -0.6, 0.6),
        rx: rand() * 0.7,
        ry: rand() * TAU,
        rz: rand() * 0.7,
        sx: scale * 1.1,
        sy: scale * rngRange(rand, 1.2, 1.8),
        sz: scale * 0.95,
        tint: rand(),
      });
    }
  }

  const geo = makeRockGeometry(1, 777);
  const mat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    roughness: 0.98,
    flatShading: true,
  });
  const mesh = new THREE.InstancedMesh(geo, mat, items.length);
  const cA = new THREE.Color('#5d5a51');
  const cB = new THREE.Color('#8b806f');
  const cC = new THREE.Color('#a7957d');
  const col = new THREE.Color();
  items.forEach((r, i) => {
    mesh.setMatrixAt(i, composeMatrix(r.x, r.y, r.z, r.rx, r.ry, r.rz, r.sx, r.sy, r.sz));
    col.copy(cA).lerp(r.tint > 0.65 ? cC : cB, r.tint);
    mesh.setColorAt(i, col);
  });
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.instanceMatrix.needsUpdate = true;
  mesh.instanceColor.needsUpdate = true;
  group.add(mesh);

  return group;
}

/* ---------------- clouds ---------------- */
function createClouds() {
  const rand = mulberry32(4432);
  const clusters = 18;
  const puffs = [];
  const clusterData = [];
  for (let c = 0; c < clusters; c++) {
    const a = rand() * TAU;
    const dist = rngRange(rand, 130, 330);
    const cx = Math.cos(a) * dist;
    const cz = Math.sin(a) * dist;
    const cy = rngRange(rand, 74, 132);
    const speed = rngRange(rand, 0.3, 0.9);
    const puffsCount = 6 + Math.floor(rand() * 5);
    const base = puffs.length;
    for (let p = 0; p < puffsCount; p++) {
      // a tall central puff and smaller ones trailing off to the sides
      const edge = p / Math.max(1, puffsCount - 1) - 0.5;
      const mid = 1 - Math.abs(edge) * 1.3;
      puffs.push({
        cluster: c,
        ox: edge * rngRange(rand, 20, 30) + rngRange(rand, -2.5, 2.5),
        oy: mid * rngRange(rand, 0.5, 2.6) + rngRange(rand, -1.2, 1.0),
        oz: rngRange(rand, -6, 6),
        sx: rngRange(rand, 5.5, 9.5) * (0.55 + mid * 0.6),
        sy: rngRange(rand, 2.6, 4.8) * (0.6 + mid * 0.55),
        sz: rngRange(rand, 4.2, 7.4),
        ry: rand() * TAU,
        phase: rand() * TAU,
      });
    }
    clusterData.push({ cx, cy, cz, speed, base, count: puffsCount, a });
  }

  // soft, self-lit cotton rather than shadowed spheres: the colour and glow
  // follow the time of day (cream by day, peach at dusk, slate-blue at night)
  const geo = new THREE.SphereGeometry(1, 16, 12);
  const mat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    emissive: new THREE.Color('#fff3e0'),
    emissiveIntensity: 0.55,
    roughness: 1,
    metalness: 0,
    transparent: true,
    opacity: 0.93,
    depthWrite: false,
  });
  const mesh = new THREE.InstancedMesh(geo, mat, puffs.length);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.renderOrder = -5;

  const BASE_DAY = new THREE.Color('#ffffff');
  const BASE_DUSK = new THREE.Color('#ffc4a0');
  const BASE_NIGHT = new THREE.Color('#3b4f80');
  const GLOW_DAY = new THREE.Color('#fff4e2');
  const GLOW_DUSK = new THREE.Color('#ff9f78');
  const GLOW_NIGHT = new THREE.Color('#3d5390');
  const _base = new THREE.Color();
  const _glow = new THREE.Color();

  function update(t, ctx) {
    if (ctx) {
      const day = ctx.dayFactor ?? 1;
      const dusk = ctx.duskFactor ?? 0;
      const night = ctx.nightFactor ?? 0;
      _base.copy(BASE_NIGHT).lerp(BASE_DAY, day).lerp(BASE_DUSK, dusk * 0.85);
      _glow.copy(GLOW_NIGHT).lerp(GLOW_DAY, day).lerp(GLOW_DUSK, dusk * 0.9);
      mat.color.copy(_base);
      mat.emissive.copy(_glow);
      mat.emissiveIntensity = 0.2 + day * 0.42 + dusk * 0.34 + night * 0.05;
      // clouds thin out and climb away in the dark; always at least a few drifting
      mat.opacity = 0.78 + day * 0.17;
    }
    for (const cl of clusterData) {
      const dist = Math.hypot(cl.cx, cl.cz);
      const angle = cl.a + (t * cl.speed) / Math.max(30, dist);
      const cx = Math.cos(angle) * dist;
      const cz = Math.sin(angle) * dist;
      for (let i = 0; i < cl.count; i++) {
        const p = puffs[cl.base + i];
        const x = cx + p.ox;
        const y = cl.cy + p.oy + Math.sin(t * 0.08 + p.phase) * 0.6;
        const z = cz + p.oz;
        mesh.setMatrixAt(cl.base + i, composeMatrix(x, y, z, 0, p.ry + t * 0.004, 0, p.sx, p.sy, p.sz));
      }
    }
    mesh.instanceMatrix.needsUpdate = true;
  }

  return { mesh, update };
}

/* ---------------- seagulls ---------------- */
function makeGull() {
  const group = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: '#f2f1e9', roughness: 0.62, flatShading: false });
  const wingMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    roughness: 0.66,
    side: THREE.DoubleSide,
    vertexColors: true,
  });
  const beakMat = new THREE.MeshStandardMaterial({ color: '#e2a13e', roughness: 0.55 });

  const body = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 8), bodyMat);
  body.scale.set(0.16, 0.13, 0.47);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 7), bodyMat);
  head.position.set(0, 0.08, 0.37);
  const beak = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.18, 6), beakMat);
  beak.rotation.x = Math.PI / 2;
  beak.position.set(0, 0.06, 0.55);
  group.add(body, head, beak);

  const wingPositions = [];
  const wingColors = [];
  const white = new THREE.Color('#f4f2e8');
  const grey = new THREE.Color('#8f9aa1');
  const dark = new THREE.Color('#4f5960');
  const p0 = [0, 0, 0.24];
  const p1 = [0, 0, -0.16];
  const p2 = [0.55, 0.04, -0.26];
  const p3 = [0.58, 0.04, 0.12];
  const p4 = [1.18, -0.02, -0.3];
  const p5 = [1.02, -0.02, -0.02];
  const cols = [white, white, grey, white, dark, grey];
  const tris = [
    [0, 1, 2],
    [0, 2, 3],
    [3, 2, 4],
    [3, 4, 5],
  ];
  const pts = [p0, p1, p2, p3, p4, p5];
  for (const tri of tris) {
    for (const idx of tri) {
      wingPositions.push(...pts[idx]);
      const c = cols[idx];
      wingColors.push(c.r, c.g, c.b);
    }
  }
  const wingGeo = new THREE.BufferGeometry();
  wingGeo.setAttribute('position', new THREE.Float32BufferAttribute(wingPositions, 3));
  wingGeo.setAttribute('color', new THREE.Float32BufferAttribute(wingColors, 3));
  wingGeo.computeVertexNormals();

  const right = new THREE.Group();
  right.position.set(0.1, 0.02, 0);
  const rightWing = new THREE.Mesh(wingGeo, wingMat);
  right.add(rightWing);
  const left = new THREE.Group();
  left.position.set(-0.1, 0.02, 0);
  const leftWing = new THREE.Mesh(wingGeo, wingMat);
  leftWing.scale.x = -1;
  left.add(leftWing);
  group.add(right, left);
  group.scale.setScalar(0.75);

  return { group, left, right };
}

function createBirds() {
  const group = new THREE.Group();
  group.name = 'Seagulls';
  const rand = mulberry32(8203);
  const paths = [
    { x: -28, z: -16, r: 27, h: 28, speed: 0.09 },
    { x: -42, z: -26, r: 22, h: 33, speed: -0.08 },
    { x: 18, z: 27, r: 21, h: 15, speed: 0.11 },
    { x: 35, z: -18, r: 30, h: 24, speed: -0.07 },
    { x: -8, z: 35, r: 18, h: 19, speed: 0.1 },
    { x: 28, z: 5, r: 26, h: 22, speed: 0.08 },
  ];
  const birds = [];
  for (let i = 0; i < 13; i++) {
    const path = paths[i % paths.length];
    const gull = makeGull();
    const scale = rngRange(rand, 0.7, 1.15);
    gull.group.scale.setScalar(scale);
    gull.group.position.set(path.x, path.h, path.z);
    group.add(gull.group);
    birds.push({
      ...gull,
      path,
      angle: rand() * TAU,
      offset: rand() * 0.4,
      heightOffset: rngRange(rand, -3.5, 3.5),
      flapSpeed: rngRange(rand, 6.2, 9.5),
      flapAmp: rngRange(rand, 0.38, 0.62),
      phase: rand() * TAU,
      bank: 0,
    });
  }

  function update(t, dayFactor, nightFactor) {
    group.visible = nightFactor < 0.84;
    for (const b of birds) {
      const a = b.angle + t * b.path.speed;
      const r = b.path.r + Math.sin(t * 0.16 + b.phase) * 2.2;
      const x = b.path.x + Math.cos(a) * r;
      const z = b.path.z + Math.sin(a) * r;
      const y = b.path.h + b.heightOffset + Math.sin(t * 0.42 + b.phase) * 1.4;
      b.group.position.set(x, y, z);
      const dirX = -Math.sin(a) * Math.sign(b.path.speed);
      const dirZ = Math.cos(a) * Math.sign(b.path.speed);
      b.group.rotation.y = Math.atan2(dirX, dirZ);
      b.group.rotation.z = Math.sin(t * 0.3 + b.phase) * 0.06;
      const flap = Math.sin(t * b.flapSpeed + b.phase) * b.flapAmp;
      b.left.rotation.z = -flap - 0.06;
      b.right.rotation.z = flap + 0.06;
    }
  }

  return { group, update, birds };
}

/* ---------------- fireflies ---------------- */
function createFireflies() {
  const rand = mulberry32(1553);
  const count = 90;
  const positions = new Float32Array(count * 3);
  const base = [];
  const hotSpots = [
    [-13, 37, 7],
    [-18, 31, 6],
    [2, 32, 7],
    [10, 35, 5],
    [-30, 27, 4],
  ];
  for (let i = 0; i < count; i++) {
    const hs = hotSpots[i % hotSpots.length];
    const a = rand() * TAU;
    const r = Math.sqrt(rand()) * hs[2];
    const x = hs[0] + Math.cos(a) * r;
    const z = hs[1] + Math.sin(a) * r;
    const h = terrainHeightAt(x, z);
    const y = Math.max(0.8, h) + rngRange(rand, 0.5, 3.4);
    base.push({ x, y, z, phase: rand() * TAU, speed: rngRange(rand, 0.3, 0.9) });
    positions[i * 3] = x;
    positions[i * 3 + 1] = y;
    positions[i * 3 + 2] = z;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const mat = new THREE.PointsMaterial({
    color: '#dcff9e',
    size: 0.38,
    map: getGlowTexture(),
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    sizeAttenuation: true,
    alphaTest: 0.01,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;

  function update(t, nightFactor) {
    mat.opacity = Math.max(0, nightFactor - 0.25) * 1.1;
    points.visible = mat.opacity > 0.01;
    if (!points.visible) return;
    const arr = geo.attributes.position.array;
    for (let i = 0; i < base.length; i++) {
      const b = base[i];
      arr[i * 3] = b.x + Math.sin(t * b.speed + b.phase) * 1.1;
      arr[i * 3 + 1] = b.y + Math.sin(t * b.speed * 0.7 + b.phase * 1.7) * 0.55;
      arr[i * 3 + 2] = b.z + Math.cos(t * b.speed * 0.8 + b.phase) * 1.1;
    }
    geo.attributes.position.needsUpdate = true;
  }

  return { points, update };
}

export function createNature() {
  const group = new THREE.Group();
  group.name = 'Nature';

  const palms = createPalms();
  group.add(palms.group);
  const hammock = createHammock(palms.palms);
  if (hammock) group.add(hammock);

  group.add(createJungle());
  group.add(createRocks());
  const clouds = createClouds();
  group.add(clouds.mesh);
  const birds = createBirds();
  group.add(birds.group);
  const fireflies = createFireflies();
  group.add(fireflies.points);

  shadowify(group);
  group.traverse((o) => {
    if (o.isSprite || o.isPoints) {
      o.castShadow = false;
      o.receiveShadow = false;
    }
    if (o.isMesh && o.material && (o.material.transparent || o.material.isShaderMaterial)) {
      o.castShadow = false;
    }
  });
  // clouds are huge and soft — don't let them stamp or catch hard shadows
  clouds.mesh.castShadow = false;
  clouds.mesh.receiveShadow = false;

  function update(ctx) {
    const t = ctx.elapsed;
    for (const p of palms.palms) {
      p.crown.rotation.z = Math.sin(t * 0.55 + p.phase) * 0.028;
      p.crown.rotation.x = Math.cos(t * 0.43 + p.phase * 1.3) * 0.018;
    }
    birds.update(t, ctx.dayFactor, ctx.nightFactor);
    fireflies.update(t, ctx.nightFactor);
    clouds.update(t, ctx);
  }

  return { group, update, palms: palms.palms, birds, clouds, fireflies };
}
