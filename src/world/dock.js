import * as THREE from 'three';
import { getGlowTexture, makeGlowSprite, mulberry32, shadowify, composeMatrix, yawFromDir, rngRange } from './utils.js';
import { SITES, terrainHeightAt } from './terrain.js';

/* ------------------------------------------------------------------ *
 *  The timber jetty, thatched pier pavilion and a bobbing rowboat.
 * ------------------------------------------------------------------ */

function makeDockLantern(emissiveList, glowList, color = '#ffc471') {
  const group = new THREE.Group();
  const metal = new THREE.MeshStandardMaterial({ color: '#2c2a26', roughness: 0.55, metalness: 0.55 });
  const mat = new THREE.MeshStandardMaterial({
    color: '#3a2a14',
    emissive: new THREE.Color('#ffc471'),
    emissiveIntensity: 0.2,
    roughness: 0.3,
  });
  emissiveList.push(mat);

  const cap = new THREE.Mesh(new THREE.ConeGeometry(0.26, 0.16, 6), metal);
  cap.position.y = 0.26;
  const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 0.4, 6), mat);
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.15, 0.08, 6), metal);
  base.position.y = -0.23;
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.022, 5, 12), metal);
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.03;
  group.add(cap, glass, base, ring);

  const glow = makeGlowSprite(color, 1.7, 0);
  glowList.push({ sprite: glow, base: 1.7 });
  group.add(glow);
  return group;
}

function createPierSign() {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, '#3e2a1b');
  g.addColorStop(1, '#2b1c12');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 1024, 256);
  ctx.strokeStyle = 'rgba(232, 203, 152, 0.55)';
  ctx.lineWidth = 4;
  ctx.strokeRect(16, 16, 992, 224);
  ctx.fillStyle = '#f4e8d2';
  ctx.textAlign = 'center';
  ctx.font = '600 94px Georgia, "Times New Roman", serif';
  ctx.fillText('A U R E L I A', 512, 124);
  ctx.fillStyle = '#e6bd7c';
  ctx.font = '500 30px "Segoe UI", Arial, sans-serif';
  ctx.fillText('T I D E   P I E R   ·   潮 汐 码 头', 512, 190);
  // little wave ornaments
  ctx.strokeStyle = 'rgba(230, 189, 124, 0.7)';
  ctx.lineWidth = 3;
  for (const dir of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(512 + dir * 300, 108);
    ctx.bezierCurveTo(512 + dir * 340, 92, 512 + dir * 360, 124, 512 + dir * 400, 108);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8 });
  const board = new THREE.Mesh(new THREE.BoxGeometry(3.1, 0.78, 0.1), [
    new THREE.MeshStandardMaterial({ color: '#3a281a', roughness: 0.9 }),
    new THREE.MeshStandardMaterial({ color: '#3a281a', roughness: 0.9 }),
    new THREE.MeshStandardMaterial({ color: '#3a281a', roughness: 0.9 }),
    new THREE.MeshStandardMaterial({ color: '#3a281a', roughness: 0.9 }),
    mat,
    new THREE.MeshStandardMaterial({ color: '#2a1c12', roughness: 0.9 }),
  ]);
  return board;
}

function createBoat() {
  const group = new THREE.Group();
  const L = 4.8;
  const W = 1.75;
  const D = 0.95;
  const stations = 14;
  const section = [
    [-1.0, 0.0],
    [-0.87, 0.42],
    [-0.56, 0.82],
    [0.0, 1.0],
    [0.56, 0.82],
    [0.87, 0.42],
    [1.0, 0.0],
  ];
  const verts = [];
  const cols = 7;
  const rows = [];
  for (let i = 0; i <= stations; i++) {
    const t = i / stations;
    const z = (t - 0.5) * L;
    const taper = Math.pow(Math.sin(Math.PI * Math.max(0.0001, Math.min(0.9999, t))), 0.55);
    const half = (W / 2) * (0.08 + 0.92 * taper);
    const deep = D * (0.5 + 0.5 * taper) + 0.12;
    const row = [];
    for (let j = 0; j < cols; j++) {
      const [ux, uy] = section[j];
      const x = ux * half;
      const y = -uy * deep + (j === 0 || j === cols - 1 ? 0.0 : 0.0);
      row.push(verts.length / 3);
      verts.push(x, y, z);
    }
    rows.push(row);
  }
  const indices = [];
  for (let i = 0; i < stations; i++) {
    for (let j = 0; j < cols - 1; j++) {
      const a = rows[i][j];
      const b = rows[i][j + 1];
      const c = rows[i + 1][j];
      const d = rows[i + 1][j + 1];
      indices.push(a, c, b, b, c, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const hullMat = new THREE.MeshStandardMaterial({
    color: '#9a6942',
    roughness: 0.82,
    side: THREE.DoubleSide,
    flatShading: false,
  });
  const hull = new THREE.Mesh(geo, hullMat);
  group.add(hull);

  // cream gunwales following the rim
  const rimMat = new THREE.MeshStandardMaterial({ color: '#e8d8b8', roughness: 0.75 });
  for (const side of [0, cols - 1]) {
    const pts = rows.map((row) => {
      const idx = row[side];
      return new THREE.Vector3(verts[idx * 3], verts[idx * 3 + 1] + 0.03, verts[idx * 3 + 2]);
    });
    const curve = new THREE.CatmullRomCurve3(pts);
    const rim = new THREE.Mesh(new THREE.TubeGeometry(curve, 36, 0.06, 6, false), rimMat);
    group.add(rim);
  }

  // thwarts and floorboards
  const plankMat = new THREE.MeshStandardMaterial({ color: '#6e482b', roughness: 0.9 });
  for (const z of [-1.25, 0.1, 1.25]) {
    const seat = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.07, 0.32), plankMat);
    seat.position.set(0, -0.28, z);
    group.add(seat);
  }
  const floor = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.06, 2.7), plankMat);
  floor.position.set(0, -0.72, 0);
  group.add(floor);

  // oars resting across the boat
  const oarMat = new THREE.MeshStandardMaterial({ color: '#c49b66', roughness: 0.85 });
  for (const side of [-1, 1]) {
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.04, 2.9, 6), oarMat);
    shaft.rotation.z = Math.PI / 2;
    shaft.rotation.y = 0.16 * side;
    shaft.position.set(0.18 * side, -0.14, 0.15 + side * 0.25);
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.035, 0.24), oarMat);
    blade.position.set(-1.05 + 0.3 * side, -0.14, 0.15 + side * 0.25 + 0.06 * side);
    group.add(shaft, blade);
  }

  return group;
}

export function createDock() {
  const group = new THREE.Group();
  group.name = 'Dock';

  const emissiveMats = [];
  const glowSprites = [];
  const rand = mulberry32(8812);

  const wood = new THREE.MeshStandardMaterial({ color: '#8a5b38', roughness: 0.9 });
  const woodDark = new THREE.MeshStandardMaterial({ color: '#573822', roughness: 0.92 });
  const woodLight = new THREE.MeshStandardMaterial({ color: '#a5764a', roughness: 0.88 });
  const thatch = new THREE.MeshStandardMaterial({ color: '#b68c52', roughness: 1, flatShading: true });
  const thatchDark = new THREE.MeshStandardMaterial({ color: '#7c5a33', roughness: 1, flatShading: true });

  // path of the walkway
  const A = new THREE.Vector3(21.3, 0, 34.4);
  const B = new THREE.Vector3(41.2, 0, 55.6);
  const dir = new THREE.Vector2(B.x - A.x, B.z - A.z);
  const len = dir.length();
  dir.normalize();
  const perp = new THREE.Vector2(-dir.y, dir.x);
  const yaw = yawFromDir(dir.x, dir.y);
  const deckY = (t) => 1.28 + t * 0.14;

  /* ---------------- walkway planks (instanced) ---------------- */
  const plankCount = 44;
  const plankGeo = new THREE.BoxGeometry(2.96, 0.12, 0.6);
  const plankMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.88 });
  const planks = new THREE.InstancedMesh(plankGeo, plankMat, plankCount);
  const col = new THREE.Color();
  for (let i = 0; i < plankCount; i++) {
    const t = (i + 0.5) / plankCount;
    const x = A.x + dir.x * len * t;
    const z = A.z + dir.y * len * t;
    const y = deckY(t) - 0.06 + rngRange(rand, -0.015, 0.015);
    const m = composeMatrix(x, y, z, 0, yaw + rngRange(rand, -0.018, 0.018), 0, 1, 1, 1);
    planks.setMatrixAt(i, m);
    const shade = 0.82 + rand() * 0.3;
    col.setRGB(0.56 * shade, 0.37 * shade, 0.22 * shade);
    planks.setColorAt(i, col);
  }
  planks.instanceMatrix.needsUpdate = true;
  planks.instanceColor.needsUpdate = true;
  planks.castShadow = true;
  planks.receiveShadow = true;
  planks.frustumCulled = false;
  group.add(planks);

  // stringers
  for (const side of [-1, 1]) {
    const beam = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.24, len + 0.3), woodDark);
    beam.position.set(
      (A.x + B.x) / 2 + perp.x * 0.9 * side,
      1.2,
      (A.z + B.z) / 2 + perp.y * 0.9 * side
    );
    beam.rotation.y = yaw;
    beam.castShadow = true;
    group.add(beam);
  }

  /* ---------------- support posts ---------------- */
  const postGeo = new THREE.CylinderGeometry(0.13, 0.17, 1, 7);
  const postCount = 14;
  const posts = new THREE.InstancedMesh(postGeo, woodDark, postCount);
  let pi = 0;
  for (let i = 0; i < 7; i++) {
    const t = 0.03 + (i / 6) * 0.94;
    for (const side of [-1, 1]) {
      const x = A.x + dir.x * len * t + perp.x * 1.24 * side;
      const z = A.z + dir.y * len * t + perp.y * 1.24 * side;
      const top = deckY(t) - 0.1;
      const bottom = -5.5;
      const m = composeMatrix(x, (top + bottom) / 2, z, 0, 0, 0, 1, top - bottom, 1);
      posts.setMatrixAt(pi++, m);
    }
  }
  posts.instanceMatrix.needsUpdate = true;
  posts.castShadow = true;
  posts.receiveShadow = true;
  posts.frustumCulled = false;
  group.add(posts);

  /* ---------------- railings ---------------- */
  const railMat = new THREE.MeshStandardMaterial({ color: '#9a6c44', roughness: 0.86 });
  const railTs = [0.02, 0.2, 0.38, 0.56, 0.74, 0.92, 1.0];
  for (const side of [-1, 1]) {
    for (let i = 0; i < railTs.length; i++) {
      const t = railTs[i];
      const x = A.x + dir.x * len * t + perp.x * 1.42 * side;
      const z = A.z + dir.y * len * t + perp.y * 1.42 * side;
      const top = deckY(t);
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.11, 1.05, 0.11), woodDark);
      post.position.set(x, top + 0.48, z);
      post.rotation.y = yaw;
      post.castShadow = true;
      group.add(post);

      if (i < railTs.length - 1) {
        const t2 = railTs[i + 1];
        const mx = A.x + dir.x * len * ((t + t2) / 2) + perp.x * 1.42 * side;
        const mz = A.z + dir.y * len * ((t + t2) / 2) + perp.y * 1.42 * side;
        const my = (deckY(t) + deckY(t2)) / 2;
        const segLen = (t2 - t) * len - 0.06;
        for (const [h, thick, mat] of [
          [0.94, 0.085, railMat],
          [0.53, 0.055, railMat],
        ]) {
          const rail = new THREE.Mesh(new THREE.BoxGeometry(thick, thick, segLen), mat);
          rail.position.set(mx, my + h, mz);
          rail.rotation.y = yaw;
          rail.castShadow = true;
          group.add(rail);
        }
      }
    }
  }

  /* ---------------- lantern posts along the walkway ---------------- */
  const lanternPosts = [
    { t: 0.3, side: 1 },
    { t: 0.62, side: -1 },
    { t: 0.9, side: 1 },
  ];
  for (const lp of lanternPosts) {
    const x = A.x + dir.x * len * lp.t + perp.x * 1.48 * lp.side;
    const z = A.z + dir.y * len * lp.t + perp.y * 1.48 * lp.side;
    const top = deckY(lp.t) + 2.25;
    const bottom = -3.5;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.1, top - bottom, 7), woodDark);
    pole.position.set(x, (top + bottom) / 2, z);
    pole.castShadow = true;
    group.add(pole);

    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.065, 0.065), woodDark);
    arm.position.set(x - dir.x * 0.28 * 0 - perp.x * 0.22 * lp.side, top - 0.08, z - perp.y * 0.22 * lp.side);
    arm.rotation.y = yaw;
    group.add(arm);

    const lantern = makeDockLantern(emissiveMats, glowSprites);
    lantern.position.set(x - perp.x * 0.42 * lp.side, top - 0.48, z - perp.y * 0.42 * lp.side);
    group.add(lantern);
  }

  /* ---------------- end platform + pavilion ---------------- */
  const P = new THREE.Vector3(B.x + dir.x * 3.4, 0, B.z + dir.y * 3.4);
  const platformY = 1.46;
  const platform = new THREE.Group();
  platform.position.set(P.x, platformY, P.z);
  platform.rotation.y = yaw;
  group.add(platform);

  const pPlankMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.88 });
  const pPlankGeo = new THREE.BoxGeometry(7.5, 0.16, 0.62);
  const pPlanks = new THREE.InstancedMesh(pPlankGeo, pPlankMat, 11);
  for (let i = 0; i < 11; i++) {
    const z = -3.3 + i * 0.66;
    const m = composeMatrix(0, 0.08, z, 0, (i % 2 ? 1 : -1) * 0.006, 0, 1, 1, 0.94);
    pPlanks.setMatrixAt(i, m);
    const shade = 0.84 + rand() * 0.26;
    col.setRGB(0.56 * shade, 0.37 * shade, 0.22 * shade);
    pPlanks.setColorAt(i, col);
  }
  pPlanks.instanceMatrix.needsUpdate = true;
  pPlanks.instanceColor.needsUpdate = true;
  pPlanks.castShadow = true;
  pPlanks.receiveShadow = true;
  pPlanks.frustumCulled = false;
  platform.add(pPlanks);

  // heavy beams + piles under the platform
  for (const z of [-3.45, 0, 3.45]) {
    const beam = new THREE.Mesh(new THREE.BoxGeometry(7.6, 0.24, 0.22), woodDark);
    beam.position.set(0, -0.08, z);
    platform.add(beam);
  }
  for (const [x, z] of [
    [-3.2, -3.2],
    [3.2, -3.2],
    [-3.2, 3.2],
    [3.2, 3.2],
  ]) {
    const pile = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.26, 7.2, 9), woodDark);
    pile.position.set(x, -3.5, z);
    pile.castShadow = true;
    platform.add(pile);
  }

  // gazebo frame
  const postPositions = [
    [-2.55, -2.55],
    [2.55, -2.55],
    [-2.55, 2.55],
    [2.55, 2.55],
  ];
  for (const [x, z] of postPositions) {
    const p = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 3.3, 8), woodDark);
    p.position.set(x, 1.65, z);
    p.castShadow = true;
    platform.add(p);
  }
  for (const [x, z, w, d] of [
    [0, -2.55, 5.5, 0.16],
    [0, 2.55, 5.5, 0.16],
    [-2.55, 0, 0.16, 5.4],
    [2.55, 0, 0.16, 5.4],
  ]) {
    const beam = new THREE.Mesh(new THREE.BoxGeometry(w, 0.16, d), woodDark);
    beam.position.set(x, 3.24, z);
    platform.add(beam);
  }
  const roof = new THREE.Mesh(new THREE.ConeGeometry(4.55, 2.15, 4, 1), thatch);
  roof.rotation.y = Math.PI / 4;
  roof.position.y = 4.38;
  const roofFringe = new THREE.Mesh(new THREE.ConeGeometry(4.72, 0.58, 4, 1, true), thatchDark);
  roofFringe.rotation.y = Math.PI / 4;
  roofFringe.position.y = 3.36;
  platform.add(roof, roofFringe);

  // railings on the three open-water sides, leaving the walkway side open
  const addRail = (x1, z1, x2, z2, withPosts = true) => {
    const dx = x2 - x1;
    const dz = z2 - z1;
    const railLen = Math.hypot(dx, dz);
    const mx = (x1 + x2) / 2;
    const mz = (z1 + z2) / 2;
    const ry = Math.atan2(dx, dz);
    for (const [h, thick] of [
      [0.96, 0.09],
      [0.54, 0.06],
    ]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(thick, thick, railLen), railMat);
      rail.position.set(mx, h, mz);
      rail.rotation.y = ry;
      rail.castShadow = true;
      platform.add(rail);
    }
    if (withPosts) {
      const n = Math.max(2, Math.round(railLen / 1.65));
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.09, 1.02, 0.09), woodDark);
        post.position.set(x1 + dx * t, 0.48, z1 + dz * t);
        post.rotation.y = yaw;
        post.castShadow = true;
        platform.add(post);
      }
    }
  };
  addRail(-3.55, -3.55, -3.55, 3.55);
  addRail(3.55, -3.55, 3.55, 3.55);
  addRail(-3.55, 3.55, 3.55, 3.55);
  addRail(-3.55, -3.55, -1.7, -3.55);
  addRail(1.7, -3.55, 3.55, -3.55);

  // wooden bench facing the open sea
  const bench = new THREE.Group();
  const seat = new THREE.Mesh(new THREE.BoxGeometry(2.7, 0.1, 0.62), railMat);
  seat.position.y = 0.52;
  const back = new THREE.Mesh(new THREE.BoxGeometry(2.7, 0.66, 0.09), railMat);
  back.position.set(0, 0.94, -0.32);
  back.rotation.x = -0.16;
  for (const x of [-1.1, 1.1]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.52, 0.55), woodDark);
    leg.position.set(x, 0.26, 0);
    bench.add(leg);
  }
  bench.add(seat, back);
  bench.position.set(0, 0.1, 2.25);
  bench.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });
  platform.add(bench);

  // little side table with two cups
  const tableTop = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.07, 14), railMat);
  tableTop.position.set(1.85, 0.62, 1.7);
  const tableLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.16, 0.5, 8), woodDark);
  tableLeg.position.set(1.85, 0.35, 1.7);
  platform.add(tableTop, tableLeg);
  const cupMat = new THREE.MeshStandardMaterial({ color: '#e8dcc6', roughness: 0.6 });
  for (const [x, z] of [
    [1.78, 1.62],
    [1.96, 1.78],
  ]) {
    const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.045, 0.12, 8), cupMat);
    cup.position.set(x, 0.72, z);
    platform.add(cup);
  }

  // hanging lantern under the gazebo
  const pavilionLantern = makeDockLantern(emissiveMats, glowSprites);
  pavilionLantern.position.set(0, 2.95, 0);
  pavilionLantern.scale.setScalar(1.25);
  platform.add(pavilionLantern);
  const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.45, 5), woodDark);
  chain.position.set(0, 3.45, 0);
  platform.add(chain);

  const pavilionLight = new THREE.PointLight('#ffbd6c', 0, 22, 1.65);
  pavilionLight.position.set(0, 2.55, 0);
  platform.add(pavilionLight);

  // branded board hung under the front beam, facing the sea — low enough to
  // clear the thatch fringe so the lettering reads from the water
  const sign = createPierSign();
  sign.position.set(0, 2.62, 2.68);
  platform.add(sign);

  /* ---------------- rowboat ---------------- */
  const boat = createBoat();
  const boatHome = new THREE.Vector3(35.6, 0.14, 62.0);
  boat.position.copy(boatHome);
  boat.rotation.y = 1.08;
  shadowify(boat);
  group.add(boat);

  // mooring rope from boat bow to a platform pile
  const ropeMat = new THREE.MeshStandardMaterial({ color: '#c7b58f', roughness: 1 });
  const ropeCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(37.0, 0.42, 60.9),
    new THREE.Vector3(38.1, 0.48, 60.2),
    new THREE.Vector3(39.3, 0.72, 59.6),
    new THREE.Vector3(40.4, 1.0, 58.9),
  ]);
  const rope = new THREE.Mesh(new THREE.TubeGeometry(ropeCurve, 20, 0.03, 5, false), ropeMat);
  group.add(rope);

  // soft sense of scale at the shore end: two bollards
  for (const side of [-1, 1]) {
    const bollard = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 0.7, 9), woodDark);
    const x = A.x + perp.x * 1.85 * side + dir.x * 0.5;
    const z = A.z + perp.y * 1.85 * side + dir.y * 0.5;
    bollard.position.set(x, terrainHeightAt(x, z) + 0.25, z);
    bollard.castShadow = true;
    group.add(bollard);
  }

  shadowify(group);
  group.traverse((o) => {
    if (o.isMesh && (o.material.transparent || o.material.isShaderMaterial)) o.castShadow = false;
  });

  function update(ctx) {
    const night = ctx.nightFactor;
    const dusk = ctx.duskFactor;
    const flick = 0.94 + 0.06 * Math.sin(ctx.elapsed * 7.1) * Math.sin(ctx.elapsed * 3.3);
    for (const m of emissiveMats) m.emissiveIntensity = (0.18 + night * 4.8 + dusk * 1.4) * flick;
    for (const g of glowSprites) {
      g.sprite.material.opacity = (0.02 + night * 0.55 + dusk * 0.14) * flick;
      g.sprite.scale.setScalar(g.base * (1 + night * 0.35));
    }
    pavilionLight.intensity = (0.4 + night * 36 + dusk * 10) * flick;

    // rowboat bobbing
    const t = ctx.elapsed;
    boat.position.y = boatHome.y + Math.sin(t * 1.05 + 0.4) * 0.075 + Math.sin(t * 1.7) * 0.025;
    boat.rotation.z = Math.sin(t * 0.82 + 0.2) * 0.032;
    boat.rotation.x = Math.sin(t * 0.66 + 1.1) * 0.022;
  }

  return { group, update, pavilionLight, platformY };
}
