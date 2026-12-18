import * as THREE from 'three';

/* ------------------------------------------------------------------ *
 *  AURELIA — procedural sky dome, stars, Milky Way & shooting stars
 * ------------------------------------------------------------------ */

const skyVertex = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const skyFragment = /* glsl */ `
  precision highp float;
  varying vec3 vDir;

  uniform float uTime;
  uniform vec3 uSunDir;
  uniform vec3 uMoonDir;
  uniform vec3 uSunGlow;
  uniform vec3 uSunCore;
  uniform vec3 uMoonColor;

  uniform vec3 uZenithDay;
  uniform vec3 uHorizonDay;
  uniform vec3 uZenithNight;
  uniform vec3 uHorizonNight;
  uniform vec3 uZenithDusk;
  uniform vec3 uDuskHorizonCool;
  uniform vec3 uDuskGlow;
  uniform vec3 uDuskGlowHot;
  uniform vec3 uMilkyA;
  uniform vec3 uMilkyB;

  uniform float uDayFactor;
  uniform float uDuskFactor;
  uniform float uNightFactor;

  float hash13(vec3 p3) {
    p3 = fract(p3 * 0.1031);
    p3 += dot(p3, p3.zyx + 31.32);
    return fract((p3.x + p3.y) * p3.z);
  }

  float noise3(vec3 p) {
    vec3 i = floor(p);
    vec3 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(mix(hash13(i), hash13(i + vec3(1.0, 0.0, 0.0)), f.x),
          mix(hash13(i + vec3(0.0, 1.0, 0.0)), hash13(i + vec3(1.0, 1.0, 0.0)), f.x), f.y),
      mix(mix(hash13(i + vec3(0.0, 0.0, 1.0)), hash13(i + vec3(1.0, 0.0, 1.0)), f.x),
          mix(hash13(i + vec3(0.0, 1.0, 1.0)), hash13(i + vec3(1.0, 1.0, 1.0)), f.x), f.y),
      f.z);
  }

  float fbm3(vec3 p) {
    float a = 0.5;
    float s = 0.0;
    for (int i = 0; i < 4; i++) {
      s += a * noise3(p);
      p = p * 2.03 + vec3(1.7, 9.2, 3.1);
      a *= 0.5;
    }
    return s;
  }

  void main() {
    vec3 dir = normalize(vDir);
    float y = dir.y;
    float up = max(y, 0.0);
    float horizon = pow(1.0 - up, 3.0);

    // --- base skies ---
    vec3 dayCol = mix(uZenithDay, uHorizonDay, horizon);
    vec3 nightCol = mix(uZenithNight, uHorizonNight, pow(1.0 - up, 4.0));

    vec2 dxz = normalize(dir.xz + vec2(1e-5));
    vec2 sxz = normalize(uSunDir.xz + vec2(1e-5));
    float sunAz = dot(dxz, sxz) * 0.5 + 0.5;

    vec3 duskHorizon = mix(uDuskHorizonCool, uDuskGlow, pow(sunAz, 2.2));
    duskHorizon = mix(duskHorizon, uDuskGlowHot, pow(sunAz, 8.0) * 0.85);
    vec3 duskCol = mix(uZenithDusk, duskHorizon, pow(1.0 - up, 2.35));
    // rose band above the sunset
    float roseBand = exp(-pow((y - 0.16) / 0.13, 2.0)) * pow(sunAz, 1.5);
    duskCol += vec3(0.16, 0.045, 0.10) * roseBand;
    // deeper violet on the anti-solar side
    duskCol = mix(duskCol, uZenithDusk * 0.9 + vec3(0.015, 0.01, 0.04), (1.0 - sunAz) * 0.35 * smoothstep(0.0, 0.5, y));

    vec3 col = mix(nightCol, dayCol, uDayFactor);
    col = mix(col, duskCol, clamp(uDuskFactor, 0.0, 1.0) * 0.86);

    // --- Milky Way (visible when the night deepens) ---
    float nightAmt = clamp(uNightFactor, 0.0, 1.0);
    if (nightAmt > 0.005) {
      vec3 mwNormal = normalize(vec3(0.46, 0.52, 0.72));
      float band = exp(-pow(dot(dir, mwNormal) / 0.25, 2.0));
      float cloud = fbm3(dir * 4.3 + vec3(2.1, 0.7, 4.3));
      float fine = fbm3(dir * 9.5 + vec3(8.0, 1.0, 3.0));
      float dust = smoothstep(0.32, 0.7, cloud) * band;
      float rift = smoothstep(0.38, 0.62, fine);
      vec3 mwCol = mix(uMilkyA, uMilkyB, cloud);
      col += mwCol * dust * (1.0 - rift * 0.62) * nightAmt * 1.25;
      col += vec3(0.018, 0.028, 0.07) * band * nightAmt;
    }

    // --- sun ---
    float sd = dot(dir, uSunDir);
    float sunVisible = smoothstep(-0.11, 0.015, uSunDir.y);
    float lowBoost = 1.0 - smoothstep(0.0, 0.5, uSunDir.y);
    float haloWide = pow(max(sd, 0.0), 6.0);
    float haloMid = pow(max(sd, 0.0), 52.0);
    float haloCore = pow(max(sd, 0.0), 520.0);
    col += uSunGlow * sunVisible *
           (haloWide * (0.16 + 0.2 * lowBoost) + haloMid * 0.46 + haloCore * 0.85);
    // warm wash on the horizon around the sun
    col += uSunGlow * sunVisible * pow(max(sd, 0.0), 2.0) * pow(1.0 - up, 5.0) * 0.35 * lowBoost;

    float sunDisc = smoothstep(0.99952, 0.99978, sd);
    float discVis = smoothstep(-0.035, 0.0, uSunDir.y);
    // sun stretches slightly larger near the horizon
    sunDisc = max(sunDisc, smoothstep(0.99942, 0.99974, sd) * lowBoost * 0.65);
    col = mix(col, uSunCore * 7.0, sunDisc * discVis);

    // --- moon ---
    float md = dot(dir, uMoonDir);
    float moonVis = smoothstep(-0.04, 0.05, uMoonDir.y);
    float moonDisc = smoothstep(0.99956, 0.99973, md);
    vec3 mRight = normalize(cross(vec3(0.0, 1.0, 0.0), uMoonDir));
    vec3 mUp = cross(uMoonDir, mRight);
    vec2 mUv = vec2(dot(dir, mRight), dot(dir, mUp)) / 0.029;
    float craters = fbm3(vec3(mUv * 2.2 + 4.0, 0.5));
    float limb = smoothstep(1.0, 0.68, length(mUv));
    float moonShade = (0.72 + 0.34 * craters) * (0.5 + 0.5 * limb);
    vec3 moonLit = uMoonColor * (0.65 + 1.75 * moonShade);
    col = mix(col, moonLit, moonDisc * moonVis * (0.5 + 0.5 * nightAmt));
    col += uMoonColor * moonVis * (0.28 * pow(max(md, 0.0), 420.0) + 0.045 * pow(max(md, 0.0), 28.0)) * (0.35 + 0.65 * nightAmt);

    // --- below the horizon: tinted sea haze so the dome meets the ocean seamlessly ---
    vec3 seaHaze = mix(uHorizonNight, uHorizonDay, uDayFactor);
    seaHaze = mix(seaHaze, duskHorizon, clamp(uDuskFactor, 0.0, 1.0) * 0.68);
    float below = smoothstep(0.0, -0.07, y);
    col = mix(col, seaHaze * 0.58, below);

    // filmic-ish micro dither to keep gradients band-free
    col += (hash13(vec3(gl_FragCoord.xy, 3.7)) - 0.5) * 0.0018;

    gl_FragColor = vec4(max(col, 0.0), 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const starVertex = /* glsl */ `
  attribute float aSize;
  attribute float aPhase;
  attribute float aSpeed;
  attribute vec3 aColor;
  uniform float uTime;
  uniform float uPixelRatio;
  varying vec3 vColor;
  varying float vTwinkle;
  varying float vFade;

  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    float elev = normalize(position).y;
    vFade = smoothstep(-0.02, 0.16, elev);
    float tw = 0.78 + 0.28 * sin(uTime * aSpeed + aPhase);
    vTwinkle = tw;
    vColor = aColor;
    gl_PointSize = aSize * uPixelRatio * tw;
  }
`;

const starFragment = /* glsl */ `
  precision highp float;
  uniform float uOpacity;
  varying vec3 vColor;
  varying float vTwinkle;
  varying float vFade;

  void main() {
    vec2 uv = gl_PointCoord - 0.5;
    float d = length(uv);
    float core = smoothstep(0.5, 0.02, d);
    float glow = exp(-d * d * 18.0);
    float alpha = (core * core * 0.95 + glow * 0.35) * uOpacity * vFade * vTwinkle;
    if (alpha < 0.006) discard;
    gl_FragColor = vec4(vColor * (0.7 + 1.3 * core) * alpha, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export function createSky() {
  const group = new THREE.Group();
  group.name = 'Sky';

  const uniforms = {
    uTime: { value: 0 },
    uSunDir: { value: new THREE.Vector3(0, 0.4, 0.5).normalize() },
    uMoonDir: { value: new THREE.Vector3(0, -0.4, -0.5).normalize() },
    uSunGlow: { value: new THREE.Color('#ff9d5c') },
    uSunCore: { value: new THREE.Color('#fff4d6') },
    uMoonColor: { value: new THREE.Color('#dbe6ff') },
    uZenithDay: { value: new THREE.Color('#1554b2') },
    uHorizonDay: { value: new THREE.Color('#a3d7ea') },
    uZenithNight: { value: new THREE.Color('#020612') },
    uHorizonNight: { value: new THREE.Color('#0c1b3c') },
    uZenithDusk: { value: new THREE.Color('#1c2960') },
    uDuskHorizonCool: { value: new THREE.Color('#77639f') },
    uDuskGlow: { value: new THREE.Color('#ff8c57') },
    uDuskGlowHot: { value: new THREE.Color('#ff5a3c') },
    uMilkyA: { value: new THREE.Color('#14244c') },
    uMilkyB: { value: new THREE.Color('#3a2a4c') },
    uDayFactor: { value: 1 },
    uDuskFactor: { value: 0 },
    uNightFactor: { value: 0 },
  };

  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(6000, 48, 32),
    new THREE.ShaderMaterial({
      uniforms,
      vertexShader: skyVertex,
      fragmentShader: skyFragment,
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: false,
      fog: false,
    })
  );
  dome.renderOrder = -1000;
  dome.frustumCulled = false;
  group.add(dome);

  /* ---------------- stars ---------------- */
  const R = 5400;
  const count = 1900;
  const rand = mulberry32(20260817);
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  const phases = new Float32Array(count);
  const speeds = new Float32Array(count);
  const mwNormal = new THREE.Vector3(0.46, 0.52, 0.72).normalize();
  const mwA = new THREE.Vector3(1, 0, 0).cross(mwNormal).normalize();
  const mwB = new THREE.Vector3().crossVectors(mwNormal, mwA).normalize();
  const tintPalette = [
    new THREE.Color('#ffffff'),
    new THREE.Color('#cfe0ff'),
    new THREE.Color('#a9c4ff'),
    new THREE.Color('#fff0d2'),
    new THREE.Color('#ffd9b0'),
  ];
  const v = new THREE.Vector3();

  for (let i = 0; i < count; i++) {
    const inBand = i < 900;
    if (inBand) {
      const a = rand() * Math.PI * 2;
      const off = (rand() + rand() + rand() - 1.5) * 0.24;
      v.copy(mwA)
        .multiplyScalar(Math.cos(a))
        .addScaledVector(mwB, Math.sin(a))
        .addScaledVector(mwNormal, off)
        .normalize();
      if (v.y < 0.015) v.y = 0.02 + rand() * 0.2;
      v.normalize();
    } else {
      const y = Math.pow(rand(), 0.72) * 0.98 + 0.02;
      const phi = rand() * Math.PI * 2;
      const rr = Math.sqrt(Math.max(0, 1 - y * y));
      v.set(Math.cos(phi) * rr, y, Math.sin(phi) * rr);
    }
    positions[i * 3] = v.x * R;
    positions[i * 3 + 1] = v.y * R;
    positions[i * 3 + 2] = v.z * R;

    const tint = tintPalette[Math.floor(rand() * tintPalette.length)];
    const bright = 0.55 + rand() * 0.45;
    colors[i * 3] = tint.r * bright;
    colors[i * 3 + 1] = tint.g * bright;
    colors[i * 3 + 2] = tint.b * bright;

    const big = rand();
    sizes[i] = big > 0.965 ? 5.0 + rand() * 2.6 : big > 0.84 ? 3.0 + rand() * 1.8 : 1.5 + rand() * 1.6;
    phases[i] = rand() * Math.PI * 2;
    speeds[i] = 0.5 + rand() * 2.1;
  }

  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  starGeo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
  starGeo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  starGeo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
  starGeo.setAttribute('aSpeed', new THREE.BufferAttribute(speeds, 1));

  const starMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: uniforms.uTime,
      uOpacity: { value: 0 },
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
    },
    vertexShader: starVertex,
    fragmentShader: starFragment,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    blending: THREE.AdditiveBlending,
    fog: false,
  });

  const stars = new THREE.Points(starGeo, starMat);
  stars.renderOrder = -900;
  stars.frustumCulled = false;
  group.add(stars);

  /* ---------------- shooting star ---------------- */
  const shootGeo = new THREE.BufferGeometry();
  shootGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));
  const shootMat = new THREE.LineBasicMaterial({
    color: 0xd8e6ff,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthTest: false,
    fog: false,
  });
  const shootingStar = new THREE.Line(shootGeo, shootMat);
  shootingStar.renderOrder = -850;
  shootingStar.frustumCulled = false;
  shootingStar.visible = false;
  group.add(shootingStar);

  const shoot = {
    active: false,
    t: 0,
    dur: 0.85,
    cooldown: 3.5,
    head: new THREE.Vector3(),
    vel: new THREE.Vector3(),
  };

  function spawnShootingStar() {
    const az = rand() * Math.PI * 2;
    const el = 0.35 + rand() * 0.65;
    const rr = Math.sqrt(1 - el * el);
    shoot.head.set(Math.cos(az) * rr, el, Math.sin(az) * rr).multiplyScalar(R);
    const tangent = new THREE.Vector3(-Math.sin(az), (rand() - 0.5) * 0.5, Math.cos(az))
      .normalize()
      .multiplyScalar(1)
      .add(new THREE.Vector3(0, -0.45 - rand() * 0.3, 0))
      .normalize();
    shoot.vel.copy(tangent).multiplyScalar(R * 0.42);
    shoot.t = 0;
    shoot.dur = 0.65 + rand() * 0.35;
    shoot.active = true;
    shootingStar.visible = true;
  }

  function updateShootingStar(dt, elapsed, nightFactor) {
    if (shoot.active) {
      shoot.t += dt;
      const p = shoot.t / shoot.dur;
      if (p >= 1) {
        shoot.active = false;
        shootingStar.visible = false;
        shoot.cooldown = 5 + rand() * 9;
      } else {
        const arr = shootGeo.attributes.position.array;
        const tailLen = 0.16;
        const head = shoot.head.clone().addScaledVector(shoot.vel, p);
        const tail = shoot.head.clone().addScaledVector(shoot.vel, Math.max(0, p - tailLen));
        arr[0] = head.x; arr[1] = head.y; arr[2] = head.z;
        arr[3] = tail.x; arr[4] = tail.y; arr[5] = tail.z;
        shootGeo.attributes.position.needsUpdate = true;
        shootMat.opacity = Math.sin(Math.PI * p) * 0.95 * Math.min(1, nightFactor * 1.3);
      }
    } else {
      shoot.cooldown -= dt;
      if (shoot.cooldown <= 0 && nightFactor > 0.55) spawnShootingStar();
    }
  }

  function update(camera, elapsed, dt) {
    group.position.copy(camera.position);
    uniforms.uTime.value = elapsed;
    updateShootingStar(dt, elapsed, uniforms.uNightFactor.value);
  }

  return { group, dome, uniforms, starMat, update };
}
