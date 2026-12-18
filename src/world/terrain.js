import * as THREE from 'three';

/* ------------------------------------------------------------------ *
 *  AURELIA — procedural island terrain
 *  All coordinates are in metres. Sea level is y = 0.
 * ------------------------------------------------------------------ */

export const WORLD_HALF = 100;
export const HEIGHT_RANGE = { min: -12, max: 54 };

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smoothstep = (e0, e1, x) => {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};

/* ---------- deterministic value noise ---------- */
function hash2(ix, iz) {
  let n = Math.imul(ix, 374761393) + Math.imul(iz, 668265263);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  n = n ^ (n >>> 16);
  return (n >>> 0) / 4294967295;
}
function vnoise(x, z) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
  const uz = fz * fz * fz * (fz * (fz * 6 - 15) + 10);
  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);
  return lerp(lerp(a, b, ux), lerp(c, d, ux), uz) * 2 - 1;
}
export function fbm(x, z, octaves = 4) {
  let v = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    v += vnoise(x * freq, z * freq) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2.03;
  }
  return v / norm;
}

/* ---------- island silhouette ---------- */
function coastlineRadius(theta) {
  return (
    55.5 +
    7.8 * Math.sin(3 * theta + 0.72) +
    4.6 * Math.sin(5 * theta + 1.92) +
    2.9 * Math.sin(2 * theta - 0.55) +
    1.4 * Math.sin(7 * theta + 0.3)
  );
}

function rawIslandHeight(x, z) {
  const r = Math.hypot(x, z);
  const theta = Math.atan2(z, x);
  const R = coastlineRadius(theta);

  // land amount: 1 at centre, 0 at coastline
  let s = 1 - r / R;

  // crescent cove carved into the south-east shore
  {
    const bx = (x - 24) / 19;
    const bz = (z - 54) / 15.5;
    s -= Math.exp(-(bx * bx + bz * bz)) * 0.56;
  }

  // small rounded cape jutting out toward the north-east
  {
    const cx = (x - 44) / 19;
    const cz = (z + 18) / 20;
    s += Math.exp(-(cx * cx + cz * cz)) * 0.28;
  }

  // a detached sandbar shoulder on the west
  {
    const wx = (x + 44) / 17;
    const wz = (z - 18) / 18;
    s += Math.exp(-(wx * wx + wz * wz)) * 0.22;
  }

  if (s <= 0) {
    // bathymetry: slopes gently away from the shoreline into deep water
    const d = -s;
    return -0.25 - Math.min(5.5, d * 6.5 + Math.pow(d, 1.15) * 4.5);
  }
  const t = clamp(s, 0, 1.25);
  const tc = clamp(t, 0, 1);

  // gentle beach apron rising to rolling lowlands
  let h = Math.pow(t, 1.42) * (2.6 + 7.2 * Math.pow(tc, 1.15));

  const ridge = (cx, cz, sx, sz, amp, power = 1.6) => {
    const dx = (x - cx) / sx;
    const dz = (z - cz) / sz;
    const d = dx * dx + dz * dz;
    return amp * Math.exp(-Math.pow(d, power));
  };

  const inlandMask = smoothstep(0.02, 0.24, s);

  // main volcanic ridge — broad and a little softer so jungle can climb it
  h += ridge(-10, -15, 23, 20.5, 23.2, 1.55) * inlandMask;
  h += ridge(-2, -24, 13, 11, 8.5, 1.5) * inlandMask;
  h += ridge(-26, -4, 14, 16, 7.0, 1.5) * inlandMask;
  h += ridge(12, -6, 15, 14, 5.0, 1.6) * inlandMask;

  // rugged western headland for the lighthouse
  h += ridge(-37, -23, 13.5, 12.5, 13.5, 1.25) * smoothstep(-0.08, 0.16, s);
  h += ridge(-46, -12, 9, 10, 5.5, 1.4) * smoothstep(-0.02, 0.2, s);

  // layered rock noise, strongest on high ground
  const high = smoothstep(5, 19, h);
  const n1 = fbm(x * 0.075 + 4.1, z * 0.075 - 2.7, 4);
  const n2 = fbm(x * 0.19 - 8.3, z * 0.19 + 5.9, 3);
  h += n1 * (0.9 + high * 3.6 + smoothstep(0.5, 0.75, Math.abs(n1)) * 2.0 * high);
  h += n2 * (0.34 + high * 1.2);

  // fine shoreline variation
  h += fbm(x * 0.34 + 1.7, z * 0.34 + 9.2, 2) * 0.22 * tc;

  return h;
}

/* Flattened terraces (filled in below) make buildings sit naturally. */
const TERRACES = [];
function flatten(h, x, z) {
  let out = h;
  for (const t of TERRACES) {
    const d = Math.hypot(x - t.x, z - t.z);
    if (d < t.r) {
      const w = 1 - smoothstep(t.inner, t.r, d);
      out = lerp(out, t.h, w);
    }
  }
  return out;
}
function addTerrace(name, x, z, r, inner, extra = 0) {
  const h = rawIslandHeight(x, z) + extra;
  TERRACES.push({ name, x, z, r, inner, h });
  return h;
}

// Shared anchor heights (computed once from the raw terrain).
export const SITES = {
  lighthouse: { x: -36, z: -22, r: 6.4, inner: 3.6 },
  hutA: { x: -7, z: 27, r: 5.0, inner: 2.8 },
  hutB: { x: 4.5, z: 26, r: 4.6, inner: 2.5 },
  hutC: { x: -18, z: 23, r: 4.6, inner: 2.5 },
  camp: { x: -12.5, z: 38, r: 4.8, inner: 2.8 },
  dock: { x: 21, z: 34, r: 4.4, inner: 2.2 },
};
for (const key of Object.keys(SITES)) {
  const s = SITES[key];
  s.y = addTerrace(key, s.x, s.z, s.r, s.inner, key === 'camp' ? 0.9 : 0);
}

export function terrainHeightAt(x, z) {
  return flatten(rawIslandHeight(x, z), x, z);
}

export function terrainNormalAt(x, z, eps = 0.55) {
  const hL = terrainHeightAt(x - eps, z);
  const hR = terrainHeightAt(x + eps, z);
  const hD = terrainHeightAt(x, z - eps);
  const hU = terrainHeightAt(x, z + eps);
  return new THREE.Vector3(hL - hR, 2 * eps, hD - hU).normalize();
}

/* ---------- height texture for the ocean shader ---------- */
export function createHeightTexture() {
  const size = 256;
  const data = new Uint8Array(size * size * 4);
  const span = HEIGHT_RANGE.max - HEIGHT_RANGE.min;
  for (let j = 0; j < size; j++) {
    const z = -WORLD_HALF + (j / (size - 1)) * WORLD_HALF * 2;
    for (let i = 0; i < size; i++) {
      const x = -WORLD_HALF + (i / (size - 1)) * WORLD_HALF * 2;
      const h = terrainHeightAt(x, z);
      const n = clamp((h - HEIGHT_RANGE.min) / span, 0, 1);
      const k = (j * size + i) * 4;
      data[k] = Math.round(n * 255);
      data[k + 1] = Math.round(n * 255);
      data[k + 2] = 0;
      data[k + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

/* ---------- terrain mesh ---------- */
export function createTerrain() {
  const segments = 256;
  const size = WORLD_HALF * 2;
  const geo = new THREE.PlaneGeometry(size, size, segments, segments);
  geo.rotateX(-Math.PI / 2);

  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    pos.setY(i, terrainHeightAt(x, z));
  }
  geo.computeVertexNormals();

  const normals = geo.attributes.normal;
  const colors = new Float32Array(pos.count * 3);

  const cWetSand = new THREE.Color('#b99b6c');
  const cSand = new THREE.Color('#eed8a8');
  const cWarmSand = new THREE.Color('#e6c88f');
  const cGrass = new THREE.Color('#4f8a3d');
  const cGrassDeep = new THREE.Color('#28603c');
  const cGrassDry = new THREE.Color('#8c9a4f');
  const cRock = new THREE.Color('#7e7466');
  const cRockDark = new THREE.Color('#554f48');
  const cRockWarm = new THREE.Color('#a08b70');
  const c = new THREE.Color();
  const tmp = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const ny = normals.getY(i);
    const nA = fbm(x * 0.11 + 11.2, z * 0.11 - 4.4, 3);
    const nB = fbm(x * 0.3 - 2.1, z * 0.3 + 7.7, 2);
    const nC = fbm(x * 0.045 + 3.3, z * 0.045 + 8.8, 3);

    // --- sand ---
    c.copy(cWetSand).lerp(cSand, smoothstep(0.1, 0.95, y + nB * 0.25));
    c.lerp(cWarmSand, smoothstep(0.55, 0.85, nB * 0.5 + 0.5) * 0.6);

    // --- vegetation ---
    const grassLine = 2.0 + nA * 0.9 + nC * 0.7;
    const grassMix = smoothstep(grassLine, grassLine + 1.5, y);
    if (grassMix > 0.001) {
      tmp.copy(cGrass).lerp(cGrassDeep, smoothstep(-0.25, 0.45, nA + (y - 6) * 0.035));
      tmp.lerp(cGrassDry, smoothstep(0.25, 0.75, nB) * 0.4 * (1 - smoothstep(12, 22, y)));
      c.lerp(tmp, grassMix);
    }

    // --- rock on steep faces & high ground ---
    const rockNoise = nB * 0.1 + nC * 0.08;
    const steep = 1 - smoothstep(0.6, 0.83, ny + rockNoise);
    const highGround = smoothstep(21.0, 29.0, y + nA * 3.5);
    const rockMix = clamp(Math.max(steep, highGround * 0.92), 0, 1);
    if (rockMix > 0.001) {
      tmp.copy(cRock).lerp(cRockDark, smoothstep(-0.1, 0.55, nB * 0.7 + nA * 0.5));
      tmp.lerp(cRockWarm, smoothstep(0.15, 0.8, nC * 0.6 + 0.35) * 0.6);
      c.lerp(tmp, rockMix);
    }

    // --- wet underwater fringe ---
    if (y < 0.05) {
      c.lerp(new THREE.Color('#6f7d6a'), smoothstep(0.05, -0.8, y) * 0.75);
    }

    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.96,
    metalness: 0.0,
    envMapIntensity: 0.3,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  mesh.castShadow = true;
  mesh.name = 'IslandTerrain';
  mesh.matrixAutoUpdate = false;

  return { mesh, heightTexture: createHeightTexture() };
}
