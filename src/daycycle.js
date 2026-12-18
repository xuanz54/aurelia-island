import * as THREE from 'three';

/* ------------------------------------------------------------------ *
 *  Celestial maths + palette for the 24h cycle.
 *  Morning sun rises over the east bay, evening sun sets behind
 *  the lighthouse headland.
 * ------------------------------------------------------------------ */

export const DAY_LENGTH_SECONDS = 240; // one full day at 1× speed = 4 minutes

const clamp01 = (v) => Math.min(1, Math.max(0, v));
const smooth = (e0, e1, x) => {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
};
const lerp = (a, b, t) => a + (b - a) * t;

const C = (hex) => new THREE.Color(hex);
const PALETTE = {
  sunLow: C('#ff6e3a'),
  sunMid: C('#ffb060'),
  sunHigh: C('#fff2d2'),
  skyDay: C('#cfe7ee'),
  skyNight: C('#0b1735'),
  skyDusk: C('#f7a06a'),
  hemiSkyDay: C('#9cc8f2'),
  hemiSkyNight: C('#26376e'),
  hemiSkyDusk: C('#ffb088'),
  hemiGroundDay: C('#7d6e54'),
  hemiGroundNight: C('#0b1224'),
  hemiGroundDusk: C('#4d3340'),
  fogDay: C('#b7dce7'),
  fogNight: C('#0a1734'),
  fogDusk: C('#dd9b83'),
  deepDay: C('#0a4d73'),
  deepNight: C('#031126'),
  deepDusk: C('#222c54'),
  shallowDay: C('#36cdbf'),
  shallowNight: C('#0a3b55'),
  shallowDusk: C('#4a8c98'),
  foamDay: C('#f7fbff'),
  foamNight: C('#7ba6c8'),
  foamDusk: C('#ffd9c2'),
};

const tmpA = new THREE.Color();
const tmpB = new THREE.Color();

const _sunDir = new THREE.Vector3();
const _moonDir = new THREE.Vector3();

export function computeCelestial(hours, out = {}) {
  const h = ((hours % 24) + 24) % 24;
  const angle = ((h - 6) / 24) * Math.PI * 2;

  // Sun path: east (+x) → high over the southern sea (+z) → west (−x)
  _sunDir.set(Math.cos(angle), Math.sin(angle) * 0.94, 0.25).normalize();
  // Moon loosely opposite the sun, tilted so it hangs over the eastern sky at dusk
  _moonDir
    .set(-Math.cos(angle) * 0.95 + 0.04, -Math.sin(angle) * 0.94 + 0.02, -0.2)
    .normalize();

  const sy = _sunDir.y;
  const my = _moonDir.y;

  out.hours = h;
  out.sunDir = (out.sunDir || new THREE.Vector3()).copy(_sunDir);
  out.moonDir = (out.moonDir || new THREE.Vector3()).copy(_moonDir);

  out.sunY = sy;
  out.dayFactor = smooth(-0.12, 0.18, sy); // global brightness
  out.direct = smooth(-0.025, 0.18, sy); // direct sunlight strength
  out.duskFactor = Math.exp(-Math.pow(sy / 0.165, 2)); // sunrise / sunset scattering
  out.nightFactor = 1 - smooth(-0.16, 0.035, sy); // 1 in deep night
  out.goldenFactor = smooth(0.0, 0.1, sy) * (1 - smooth(0.12, 0.36, sy));
  out.moonUp = smooth(-0.04, 0.08, my);

  // --- sun colour & intensity ---
  if (sy < 0.1) tmpA.copy(PALETTE.sunLow).lerp(PALETTE.sunMid, smooth(-0.03, 0.1, sy));
  else tmpA.copy(PALETTE.sunMid).lerp(PALETTE.sunHigh, smooth(0.1, 0.42, sy));
  (out.sunColor = out.sunColor || new THREE.Color()).copy(tmpA);
  out.sunIntensity =
    out.direct * lerp(2.0, 3.35, smooth(0.08, 0.5, sy)) + 0.12 * out.goldenFactor;

  // --- moon light ---
  out.moonIntensity = 0.72 * out.nightFactor * out.moonUp + 0.1 * (1 - out.direct);

  // --- hemisphere ---
  const dayHemi = tmpA.copy(PALETTE.hemiSkyDay);
  const nightHemi = tmpB.copy(PALETTE.hemiSkyNight);
  (out.hemiSky = out.hemiSky || new THREE.Color()).copy(nightHemi).lerp(dayHemi, out.dayFactor);
  out.hemiSky.lerp(PALETTE.hemiSkyDusk, out.duskFactor * 0.45);
  (out.hemiGround = out.hemiGround || new THREE.Color())
    .copy(PALETTE.hemiGroundNight)
    .lerp(PALETTE.hemiGroundDay, out.dayFactor);
  out.hemiGround.lerp(PALETTE.hemiGroundDusk, out.duskFactor * 0.5);
  out.hemiIntensity = lerp(0.55, 1.08, out.dayFactor) + 0.18 * out.goldenFactor;

  // --- fog / horizon ---
  (out.fogColor = out.fogColor || new THREE.Color())
    .copy(PALETTE.fogNight)
    .lerp(PALETTE.fogDay, out.dayFactor);
  out.fogColor.lerp(PALETTE.fogDusk, out.duskFactor * 0.78);
  out.fogDensity = lerp(0.0018, 0.00105, out.dayFactor) + 0.00045 * out.duskFactor;

  // --- water palette ---
  const lerpCol = (target, night, day, dusk, amt) => {
    target.copy(night).lerp(day, out.dayFactor);
    target.lerp(dusk, out.duskFactor * amt);
    return target;
  };
  lerpCol((out.deepColor = out.deepColor || new THREE.Color()), PALETTE.deepNight, PALETTE.deepDay, PALETTE.deepDusk, 0.72);
  lerpCol((out.shallowColor = out.shallowColor || new THREE.Color()), PALETTE.shallowNight, PALETTE.shallowDay, PALETTE.shallowDusk, 0.62);
  lerpCol((out.foamColor = out.foamColor || new THREE.Color()), PALETTE.foamNight, PALETTE.foamDay, PALETTE.foamDusk, 0.7);

  // --- exposure ---
  out.exposure = lerp(1.18, 1.02, out.dayFactor) + 0.05 * out.duskFactor;

  // --- human readable phase ---
  out.phase = phaseName(h, sy, out);
  return out;
}

function phaseName(h, sy, s) {
  if (h >= 4.6 && h < 6.1) return { zh: '破晓', en: 'FIRST LIGHT' };
  if (h >= 6.1 && h < 7.8) return { zh: '日出', en: 'SUNRISE' };
  if (h >= 7.8 && h < 10.5) return { zh: '清晨', en: 'MORNING' };
  if (h >= 10.5 && h < 14.5) return { zh: '正午', en: 'HIGH NOON' };
  if (h >= 14.5 && h < 16.6) return { zh: '午后', en: 'AFTERNOON' };
  if (h >= 16.6 && h < 18.15) return { zh: '黄金时刻', en: 'GOLDEN HOUR' };
  if (h >= 18.15 && h < 19.25) return { zh: '落日', en: 'SUNSET' };
  if (h >= 19.25 && h < 20.6) return { zh: '暮色', en: 'BLUE HOUR' };
  if (h >= 20.6 || h < 1.0) return { zh: '星夜', en: 'STARLIGHT' };
  return { zh: '深夜', en: 'MIDNIGHT' };
}

/* A compact list of palette stops for the time slider's CSS gradient. */
export const PHASE_STOPS = [
  { h: 0, zh: '深夜', icon: 'moon' },
  { h: 6, zh: '日出', icon: 'sunrise' },
  { h: 12, zh: '正午', icon: 'sun' },
  { h: 18, zh: '落日', icon: 'sunset' },
  { h: 24, zh: '深夜', icon: 'moon' },
];
