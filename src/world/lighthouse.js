import * as THREE from 'three';
import { SITES } from './terrain.js';
import { makeGlowSprite, shadowify } from './utils.js';

/* ------------------------------------------------------------------ *
 *  The coral-striped lighthouse on the western headland.
 *  Built entirely from primitives + a little custom light geometry.
 * ------------------------------------------------------------------ */

const beamVertex = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormalW;
  varying vec3 vViewW;
  void main() {
    vUv = uv;
    vec4 world = modelMatrix * vec4(position, 1.0);
    vNormalW = normalize(mat3(modelMatrix) * normal);
    vViewW = normalize(cameraPosition - world.xyz);
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const beamFragment = /* glsl */ `
  precision highp float;
  varying vec2 vUv;
  varying vec3 vNormalW;
  varying vec3 vViewW;
  uniform vec3 uColor;
  uniform float uOpacity;

  void main() {
    float along = clamp(vUv.y, 0.0, 1.0);
    float fade = pow(1.0 - along, 1.9) * smoothstep(0.0, 0.035, along);
    // brightest through the core of the cone, feathering out to nothing at
    // its silhouette so the beam reads as soft light instead of a hard wedge
    float facing = abs(dot(normalize(vNormalW), normalize(vViewW)));
    float glow = fade * (0.12 + 0.88 * pow(facing, 1.8));
    gl_FragColor = vec4(uColor * glow * uOpacity, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

function makeWindow(radius, height, angle, width = 0.55, tall = 0.82) {
  const g = new THREE.Group();
  const frameMat = new THREE.MeshStandardMaterial({ color: '#32302b', roughness: 0.7, metalness: 0.25 });
  const frame = new THREE.Mesh(new THREE.BoxGeometry(width + 0.18, tall + 0.18, 0.11), frameMat);
  frame.position.z = 0.02;
  const paneMat = new THREE.MeshStandardMaterial({
    color: '#1f1a13',
    emissive: new THREE.Color('#ffb45c'),
    emissiveIntensity: 0.15,
    roughness: 0.28,
    metalness: 0.15,
  });
  const pane = new THREE.Mesh(new THREE.BoxGeometry(width, tall, 0.07), paneMat);
  pane.position.z = 0.1;
  const barV = new THREE.Mesh(new THREE.BoxGeometry(0.035, tall, 0.09), frameMat);
  barV.position.z = 0.15;
  const barH = new THREE.Mesh(new THREE.BoxGeometry(width, 0.035, 0.09), frameMat);
  barH.position.z = 0.15;
  g.add(frame, pane, barV, barH);
  g.position.set(Math.cos(angle) * radius, height, Math.sin(angle) * radius);
  g.rotation.y = Math.PI / 2 - angle;
  return { group: g, paneMat };
}

export function createLighthouse() {
  const site = SITES.lighthouse;
  const group = new THREE.Group();
  group.name = 'Lighthouse';
  group.position.set(site.x, site.y - 0.18, site.z);

  const stoneMat = new THREE.MeshStandardMaterial({ color: '#7a7163', roughness: 0.98, flatShading: true });
  const creamMat = new THREE.MeshStandardMaterial({ color: '#efe3c8', roughness: 0.82 });
  const coralMat = new THREE.MeshStandardMaterial({ color: '#c54a3a', roughness: 0.8 });
  const ironMat = new THREE.MeshStandardMaterial({ color: '#262b2d', roughness: 0.52, metalness: 0.62 });
  const roofMat = new THREE.MeshStandardMaterial({ color: '#9d342b', roughness: 0.68, metalness: 0.08 });
  const woodMat = new THREE.MeshStandardMaterial({ color: '#5d3c26', roughness: 0.9 });
  const brassMat = new THREE.MeshStandardMaterial({ color: '#b8924d', roughness: 0.34, metalness: 0.85 });

  // rugged stone plinth
  const plinth = new THREE.Mesh(new THREE.CylinderGeometry(3.9, 4.55, 1.75, 14), stoneMat);
  plinth.position.y = 0.35;
  plinth.rotation.y = 0.25;
  group.add(plinth);

  const step = new THREE.Mesh(new THREE.CylinderGeometry(3.25, 3.55, 0.45, 14), stoneMat);
  step.position.y = 1.35;
  group.add(step);

  // tower: five gently tapered bands
  const towerBottom = 1.55;
  const towerHeight = 15.9;
  const bands = 5;
  const rBottom = 3.02;
  const rTop = 2.02;
  const radiusAt = (y) => {
    const t = THREE.MathUtils.clamp((y - towerBottom) / towerHeight, 0, 1);
    return THREE.MathUtils.lerp(rBottom, rTop, t);
  };
  const bandMats = [creamMat, coralMat, creamMat, coralMat, creamMat];
  for (let i = 0; i < bands; i++) {
    const h = towerHeight / bands;
    const y0 = towerBottom + i * h;
    const y1 = y0 + h;
    const geo = new THREE.CylinderGeometry(radiusAt(y1), radiusAt(y0), h, 28, 1, false);
    const band = new THREE.Mesh(geo, bandMats[i]);
    band.position.y = y0 + h / 2;
    band.castShadow = true;
    band.receiveShadow = true;
    group.add(band);
  }

  // slim iron collar between stripes
  for (let i = 1; i < bands; i++) {
    const y = towerBottom + (towerHeight / bands) * i;
    const r = radiusAt(y);
    const collar = new THREE.Mesh(new THREE.TorusGeometry(r + 0.015, 0.035, 5, 42), ironMat);
    collar.rotation.x = Math.PI / 2;
    collar.position.y = y;
    group.add(collar);
  }

  const doorAngle = 2.25;
  const door = new THREE.Group();
  const doorFrame = new THREE.Mesh(new THREE.BoxGeometry(1.42, 2.48, 0.18), woodMat);
  doorFrame.position.z = 0.03;
  const doorPanel = new THREE.Mesh(new THREE.BoxGeometry(1.12, 2.2, 0.1), new THREE.MeshStandardMaterial({ color: '#3b4a44', roughness: 0.8 }));
  doorPanel.position.z = 0.12;
  const doorLintel = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.18, 0.26), ironMat);
  doorLintel.position.set(0, 1.35, 0.06);
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 8), brassMat);
  knob.position.set(0.35, 0.05, 0.2);
  const doorStep = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.22, 0.9), stoneMat);
  doorStep.position.set(0, -1.35, 0.34);
  door.add(doorFrame, doorPanel, doorLintel, knob, doorStep);
  door.position.set(Math.cos(doorAngle) * 3.0, 2.7, Math.sin(doorAngle) * 3.0);
  door.rotation.y = Math.PI / 2 - doorAngle;
  group.add(door);

  // warm little windows spiralling up the tower
  const windowMats = [];
  const windowSpecs = [
    [4.9, doorAngle + 0.8, 0.58, 0.9],
    [8.1, doorAngle + 2.25, 0.5, 0.75],
    [11.2, doorAngle + 3.6, 0.5, 0.75],
    [14.2, doorAngle + 4.9, 0.46, 0.68],
  ];
  for (const [h, a, w, tall] of windowSpecs) {
    const win = makeWindow(radiusAt(h) + 0.005, h, a, w, tall);
    windowMats.push(win.paneMat);
    group.add(win.group);
  }

  // gallery deck
  const deck = new THREE.Mesh(new THREE.CylinderGeometry(2.95, 2.75, 0.32, 28), ironMat);
  deck.position.y = 17.62;
  const corbel = new THREE.Mesh(new THREE.CylinderGeometry(2.12, 2.95, 0.95, 28, 1, true), creamMat);
  corbel.position.y = 17.0;
  group.add(deck, corbel);

  const railPostGeo = new THREE.CylinderGeometry(0.055, 0.055, 1.02, 7);
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2;
    const post = new THREE.Mesh(railPostGeo, ironMat);
    post.position.set(Math.cos(a) * 2.78, 18.28, Math.sin(a) * 2.78);
    group.add(post);
  }
  for (const [y, tube] of [
    [18.79, 0.055],
    [18.34, 0.03],
  ]) {
    const rail = new THREE.Mesh(new THREE.TorusGeometry(2.78, tube, 5, 64), ironMat);
    rail.rotation.x = Math.PI / 2;
    rail.position.y = y;
    group.add(rail);
  }

  // lantern room
  const lanternBase = new THREE.Mesh(new THREE.CylinderGeometry(1.82, 1.95, 0.36, 24), coralMat);
  lanternBase.position.y = 17.95;
  group.add(lanternBase);

  const lanternGlassMat = new THREE.MeshStandardMaterial({
    color: '#f7e7bd',
    emissive: new THREE.Color('#ffc46a'),
    emissiveIntensity: 0.2,
    roughness: 0.14,
    metalness: 0.12,
    transparent: true,
    opacity: 0.48,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const glass = new THREE.Mesh(new THREE.CylinderGeometry(1.42, 1.48, 2.25, 24, 1, true), lanternGlassMat);
  glass.position.y = 19.2;
  group.add(glass);

  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const mullion = new THREE.Mesh(new THREE.BoxGeometry(0.055, 2.25, 0.055), ironMat);
    mullion.position.set(Math.cos(a) * 1.46, 19.2, Math.sin(a) * 1.46);
    mullion.rotation.y = -a;
    group.add(mullion);
  }

  const lanternMat = new THREE.MeshStandardMaterial({
    color: '#241d12',
    emissive: new THREE.Color('#ffd58a'),
    emissiveIntensity: 0.3,
    roughness: 0.3,
  });
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.5, 16, 12), lanternMat);
  bulb.position.y = 19.25;
  group.add(bulb);

  const halo = makeGlowSprite('#ffd693', 9, 0);
  halo.position.y = 19.25;
  group.add(halo);

  // roof cap
  const roofRim = new THREE.Mesh(new THREE.CylinderGeometry(1.94, 2.04, 0.18, 24), ironMat);
  roofRim.position.y = 20.36;
  group.add(roofRim);
  const roof = new THREE.Mesh(new THREE.ConeGeometry(2.02, 1.55, 24), roofMat);
  roof.position.y = 21.22;
  const finial = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 8), brassMat);
  finial.position.y = 22.08;
  const spike = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.06, 0.9, 6), brassMat);
  spike.position.y = 22.42;
  group.add(roof, finial, spike);

  // rotating light beams
  const beamPivot = new THREE.Group();
  beamPivot.position.y = 19.25;
  group.add(beamPivot);

  const beamMat = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color('#ffdd9c') },
      uOpacity: { value: 0.02 },
    },
    vertexShader: beamVertex,
    fragmentShader: beamFragment,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    fog: false,
  });

  const beamGeo = new THREE.CylinderGeometry(9.0, 0.22, 86, 26, 1, true);
  beamGeo.translate(0, 43, 0);
  beamGeo.rotateX(Math.PI / 2);

  const beamA = new THREE.Mesh(beamGeo, beamMat);
  const beamB = new THREE.Mesh(beamGeo, beamMat);
  beamB.rotation.y = Math.PI;
  beamA.renderOrder = 20;
  beamB.renderOrder = 20;
  beamPivot.add(beamA, beamB);

  const spot = new THREE.SpotLight('#ffe0a3', 0, 190, 0.14, 0.9, 1.35);
  spot.position.set(0, 0, 0);
  const spotTarget = new THREE.Object3D();
  spotTarget.position.set(0, -8, 75);
  beamPivot.add(spotTarget);
  spot.target = spotTarget;
  beamPivot.add(spot);

  const point = new THREE.PointLight('#ffca7d', 0, 45, 1.6);
  point.position.y = 19.25;
  group.add(point);

  shadowify(group);
  group.traverse((o) => {
    if (o.isSprite) {
      o.castShadow = false;
      o.receiveShadow = false;
    }
    if (o.material && o.material.transparent && o !== halo) {
      o.castShadow = false;
    }
  });

  function update(ctx) {
    const night = ctx.nightFactor;
    const dusk = ctx.duskFactor;
    const glow = 0.15 + night * 4.4 + dusk * 1.3;
    for (const m of windowMats) m.emissiveIntensity = glow;
    lanternMat.emissiveIntensity = 0.3 + night * 10 + dusk * 2.5;
    lanternGlassMat.emissiveIntensity = 0.2 + night * 3.8 + dusk * 1.1;
    halo.material.opacity = 0.05 + night * 0.5 + dusk * 0.2;
    halo.scale.setScalar(8 + night * 7 + dusk * 3);
    // keep the sweep subtle while the sky is still bright; it only blooms after dark
    beamMat.uniforms.uOpacity.value = 0.008 + night * 0.2 + dusk * 0.025;
    point.intensity = 3 + night * 70 + dusk * 25;
    spot.intensity = night * 950 + dusk * 90;
    beamPivot.rotation.y = ctx.elapsed * 0.24;
  }

  return { group, update, beamPivot, point, spot, beamMat, halo };
}
