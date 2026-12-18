import * as THREE from 'three';
import { WORLD_HALF, HEIGHT_RANGE } from './terrain.js';

/* ------------------------------------------------------------------ *
 *  AURELIA — living ocean
 *  Radial mesh (dense around the island, stretching to the horizon)
 *  + shoreline-aware depth colour, swash foam, fresnel sky reflection,
 *    sun / moon glitter paths.
 * ------------------------------------------------------------------ */

const oceanVertex = /* glsl */ `
  uniform sampler2D uHeightMap;
  uniform float uTime;
  uniform float uWaveScale;

  varying vec3 vWorldPos;
  varying float vTerrainH;

  #include <fog_pars_vertex>

  const float MAP_HALF = ${WORLD_HALF.toFixed(1)};
  const float H_MIN = ${HEIGHT_RANGE.min.toFixed(1)};
  const float H_SPAN = ${(HEIGHT_RANGE.max - HEIGHT_RANGE.min).toFixed(1)};

  float terrainAt(vec2 xz) {
    vec2 uv = (xz + MAP_HALF) / (MAP_HALF * 2.0);
    // outside the height map we are always in the deep open sea
    if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) return H_MIN;
    return texture2D(uHeightMap, uv).r * H_SPAN + H_MIN;
  }

  float swell(vec2 p, float t) {
    float h = 0.0;
    h += 0.24 * sin(dot(p, vec2(0.18, 0.10)) + t * 0.94);
    h += 0.13 * sin(dot(p, vec2(-0.27, 0.33)) + t * 1.26 + 1.7);
    h += 0.07 * sin(dot(p, vec2(0.48, 0.36)) + t * 1.72 + 0.4);
    h += 0.034 * sin(dot(p, vec2(-0.86, 0.67)) + t * 2.3 + 2.1);
    return h;
  }

  void main() {
    vec3 p = position;
    float th = terrainAt(p.xz);

    // flatten the swell over the shallows and far from the camera
    float shoreCalm = mix(1.0, 0.2, smoothstep(-4.0, -0.25, th));
    float farCalm = mix(1.0, 0.4, smoothstep(90.0, 420.0, length(p.xz - cameraPosition.xz)));
    p.y += swell(p.xz, uTime) * shoreCalm * farCalm * uWaveScale;

    vec4 worldPos = modelMatrix * vec4(p, 1.0);
    vWorldPos = worldPos.xyz;
    vTerrainH = th;

    vec4 mvPosition = viewMatrix * worldPos;
    gl_Position = projectionMatrix * mvPosition;

    #include <fog_vertex>
  }
`;

const oceanFragment = /* glsl */ `
  precision highp float;

  uniform sampler2D uHeightMap;
  uniform float uTime;
  uniform float uWaveScale;

  uniform vec3 uDeepColor;
  uniform vec3 uShallowColor;
  uniform vec3 uSandTint;
  uniform vec3 uFoamColor;
  uniform vec3 uZenithSky;
  uniform vec3 uHorizonSky;
  uniform vec3 uSunDir;
  uniform vec3 uMoonDir;
  uniform vec3 uSunSpecColor;
  uniform vec3 uMoonSpecColor;
  uniform vec3 uSunReflectColor;
  uniform float uSunPower;
  uniform float uMoonPower;
  uniform float uSunReflectPower;

  varying vec3 vWorldPos;
  varying float vTerrainH;

  #include <fog_pars_fragment>

  const float MAP_HALF = ${WORLD_HALF.toFixed(1)};
  const float H_MIN = ${HEIGHT_RANGE.min.toFixed(1)};
  const float H_SPAN = ${(HEIGHT_RANGE.max - HEIGHT_RANGE.min).toFixed(1)};

  float terrainAt(vec2 xz) {
    vec2 uv = (xz + MAP_HALF) / (MAP_HALF * 2.0);
    // outside the height map we are always in the deep open sea, so the
    // turquoise shallows fade evenly into the deep colour with no seam
    if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) return H_MIN;
    return texture2D(uHeightMap, uv).r * H_SPAN + H_MIN;
  }

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float vnoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
      mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
      f.y);
  }

  float fbm2(vec2 p) {
    float a = 0.5;
    float s = 0.0;
    for (int i = 0; i < 3; i++) {
      s += a * vnoise(p);
      p = p * 2.03 + vec2(17.1, 9.2);
      a *= 0.5;
    }
    return s;
  }

  float waveField(vec2 p, float t, float detail) {
    float f = 0.48 * sin(dot(p, vec2(0.21, 0.12)) + t * 1.10);
    f += 0.28 * sin(dot(p, vec2(-0.29, 0.38)) + t * 1.46 + 1.7);
    f += 0.16 * sin(dot(p, vec2(0.61, 0.44)) + t * 2.10 + 0.3);
    f += 0.085 * detail * sin(dot(p, vec2(-1.08, 0.78)) + t * 2.82 + 2.4);
    f += 0.052 * detail * sin(dot(p, vec2(2.2, 1.42)) + t * 3.72 + 5.0);
    f += 0.042 * detail * sin(p.x * 3.9 + t * 2.2 + 2.0 * sin(p.y * 0.82 + t * 0.45));
    f += 0.032 * detail * sin(p.y * 4.7 - t * 2.6 + 1.5 * sin(p.x * 0.71 - t * 0.35));
    return f;
  }

  void main() {
    vec3 p = vWorldPos;
    vec3 toCam = cameraPosition - p;
    float dist = length(toCam);
    vec3 V = toCam / max(dist, 0.0001);

    float terrainH = terrainAt(p.xz);
    float depth = max(0.0, 0.0 - terrainH);

    // high-frequency ripples fade out well before the grazing far field so
    // the open sea stays silky instead of shimmering into moiré streaks
    float detail = 1.0 - smoothstep(55.0, 235.0, dist);
    float calm = mix(0.42, 1.0, smoothstep(0.0, 3.2, depth));

    // analytic-style normal from finite differences of the wave field
    float eps = mix(0.75, 0.17, detail);
    float h0 = waveField(p.xz, uTime, detail);
    float hx = waveField(p.xz + vec2(eps, 0.0), uTime, detail);
    float hz = waveField(p.xz + vec2(0.0, eps), uTime, detail);
    vec2 grad = vec2(hx - h0, hz - h0) / eps;
    grad *= 0.58 * calm * uWaveScale * mix(0.46, 1.0, detail);
    vec3 N = normalize(vec3(-grad.x, 1.0, -grad.y));

    // --- water body colour by depth over the sand ---
    float wobble = h0 * 0.16 * calm;
    float d = depth + wobble;
    vec3 body = mix(uShallowColor, uDeepColor, smoothstep(0.3, 4.6, d));

    // translucent sandy bottom + soft caustic shimmer in the shallows
    float sandBottom = smoothstep(2.0, 0.0, d);
    float caustic = vnoise(p.xz * 0.72 + vec2(uTime * 0.18, -uTime * 0.12)) *
                    vnoise(p.xz * 1.37 - vec2(uTime * 0.16, uTime * 0.2));
    body *= 0.94 + caustic * 0.34 * sandBottom;
    body = mix(body, uSandTint, sandBottom * 0.32);

    // --- sky reflection ---
    vec3 R = reflect(-V, N);
    R.y = abs(R.y) + 0.015;
    vec3 skyRefl = mix(uHorizonSky, uZenithSky, pow(clamp(R.y, 0.0, 1.0), 0.46));

    float sunR = max(dot(R, uSunDir), 0.0);
    skyRefl += uSunReflectColor * (pow(sunR, 5.0) * 0.34 + pow(sunR, 42.0) * 0.85) * uSunReflectPower;

    float moonR = max(dot(R, uMoonDir), 0.0);
    skyRefl += uMoonSpecColor * (pow(moonR, 22.0) * 0.24 + pow(moonR, 160.0) * 0.5) * uMoonPower;

    float ndv = max(dot(N, V), 0.0);
    float fres = 0.02 + 0.98 * pow(1.0 - ndv, 5.0);
    vec3 col = mix(body, skyRefl, clamp(fres * 0.86, 0.0, 0.88));

    // --- sun glitter path ---
    float sunSpec = pow(sunR, 240.0) * 4.4 + pow(sunR, 26.0) * 0.18;
    // sparse sparkle cells sharpen the path
    float sparkle = pow(vnoise(p.xz * 4.2 + vec2(uTime * 0.5, -uTime * 0.35)), 7.0);
    sunSpec += sparkle * pow(sunR, 16.0) * 1.6 * detail;
    col += uSunSpecColor * sunSpec * uSunPower;

    // --- moon path ---
    float moonSpec = pow(moonR, 170.0) * 2.8 + pow(moonR, 18.0) * 0.16;
    moonSpec += sparkle * pow(moonR, 14.0) * 0.8 * detail;
    col += uMoonSpecColor * moonSpec * uMoonPower;

    // --- foam ---
    vec2 fp = p.xz;
    float n1 = fbm2(fp * 0.42 + vec2(uTime * 0.14, uTime * 0.04));
    float n2 = fbm2(fp * 1.3 - vec2(uTime * 0.26, -uTime * 0.13));
    float n = n1 * 0.62 + n2 * 0.38;

    // crisp swash edge hugging the beach
    float foamEdge = smoothstep(0.34, 0.015, depth + (n2 - 0.5) * 0.26);
    // travelling broken bands rolling shoreward
    float bandPhase = depth * 6.2 + n * 3.1 - uTime * 2.0;
    float bands = pow(0.5 + 0.5 * sin(bandPhase), 2.8);
    bands *= smoothstep(3.8, 0.1, depth) * smoothstep(0.012, 0.13, depth);
    bands *= smoothstep(0.42, 0.68, n1 + n2 * 0.35);
    // soft milky froth behind the edge
    float froth = smoothstep(0.5, 0.8, n2) * smoothstep(0.7, 0.05, depth) * 0.42;

    float foam = max(foamEdge, max(bands * 0.94, froth));

    // sparse whitecaps out in open water
    float capNoise = smoothstep(0.72, 0.9, vnoise(fp * 0.31 + vec2(uTime * 0.03, -uTime * 0.02)) * 0.6 + n2 * 0.4);
    float crest = smoothstep(0.42, 0.9, h0 * 0.5 + 0.5);
    float caps = capNoise * crest * 0.24 * smoothstep(2.2, 5.5, depth) * (1.0 - smoothstep(90.0, 260.0, dist));
    foam = max(foam, caps);

    col = mix(col, uFoamColor * (0.84 + 0.16 * n2), clamp(foam, 0.0, 1.0));

    gl_FragColor = vec4(max(col, 0.0), 1.0);

    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
  }
`;

function buildRadius() {
  const rings = 190;
  const sectors = 220;
  const inner = 0.12;
  const outer = 9000;
  const k = Math.log(outer / inner);
  const positions = new Float32Array((rings + 1) * sectors * 3);
  let ptr = 0;
  for (let i = 0; i <= rings; i++) {
    const t = i / rings;
    const r = inner + (outer - inner) * (Math.exp(k * t) - 1) / (Math.exp(k) - 1);
    for (let j = 0; j < sectors; j++) {
      const a = (j / sectors) * Math.PI * 2;
      // start rotated a little so there is no seam right on the axes
      positions[ptr++] = Math.cos(a + 0.13) * r;
      positions[ptr++] = 0;
      positions[ptr++] = Math.sin(a + 0.13) * r;
    }
  }
  const indices = [];
  for (let i = 0; i < rings; i++) {
    for (let j = 0; j < sectors; j++) {
      const a = i * sectors + j;
      const b = i * sectors + ((j + 1) % sectors);
      const c = (i + 1) * sectors + j;
      const d = (i + 1) * sectors + ((j + 1) % sectors);
      // counter-clockwise seen from above so the surface faces the sky
      indices.push(a, b, c, b, d, c);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), outer * 1.1);
  return geo;
}

export function createOcean(heightTexture) {
  const uniforms = Object.assign({}, THREE.UniformsLib.fog, {
    uHeightMap: { value: heightTexture },
    uTime: { value: 0 },
    uWaveScale: { value: 1.0 },
    uDeepColor: { value: new THREE.Color('#0a4d73') },
    uShallowColor: { value: new THREE.Color('#36cdbf') },
    uSandTint: { value: new THREE.Color('#e4d2a2') },
    uFoamColor: { value: new THREE.Color('#f7fbff') },
    uZenithSky: { value: new THREE.Color('#2b6fc0') },
    uHorizonSky: { value: new THREE.Color('#bfe4ee') },
    uSunDir: { value: new THREE.Vector3(0, 0.5, 0.5) },
    uMoonDir: { value: new THREE.Vector3(0, -0.5, -0.5) },
    uSunSpecColor: { value: new THREE.Color('#fff1cf') },
    uMoonSpecColor: { value: new THREE.Color('#bfd4ff') },
    uSunReflectColor: { value: new THREE.Color('#ffb070') },
    uSunPower: { value: 1 },
    uMoonPower: { value: 0 },
    uSunReflectPower: { value: 0.5 },
  });

  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: oceanVertex,
    fragmentShader: oceanFragment,
    fog: true,
    side: THREE.FrontSide,
  });

  const mesh = new THREE.Mesh(buildRadius(), material);
  mesh.name = 'Ocean';
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;

  return { mesh, material, uniforms };
}
