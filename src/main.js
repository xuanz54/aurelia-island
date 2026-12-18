import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import './style.css';
import { computeCelestial, DAY_LENGTH_SECONDS } from './daycycle.js';
import { createTerrain } from './world/terrain.js';
import { createOcean } from './world/ocean.js';
import { createSky } from './world/sky.js';
import { createLighthouse } from './world/lighthouse.js';
import { createVillage } from './world/village.js';
import { createDock } from './world/dock.js';
import { createNature } from './world/nature.js';
import { IslandAudio } from './audio.js';

/* ------------------------------------------------------------------ *
 *  AURELIA · 潮汐屿 — orchestration
 *  One hand-built island, a 24h sky, six curated cameras and an
 *  entirely synthesized soundscape.
 * ------------------------------------------------------------------ */

const $ = (id) => document.getElementById(id);
const clamp = THREE.MathUtils.clamp;
const easeInOutCubic = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const coarsePointer = window.matchMedia('(pointer: coarse)').matches;
const smallScreen = () => window.innerWidth < 760 || (coarsePointer && window.innerWidth < 1024);

const SPEEDS = [1, 4, 12];
const MOON_GAIN = 2.0;

/* ------------------------------------------------------------------ *
 *  Camera presets. Times are chosen so the light flatters each view.
 * ------------------------------------------------------------------ */
const PRESETS = [
  {
    num: '01',
    title: '全岛鸟瞰',
    en: 'ISLAND OVERLOOK',
    desc: '一整座岛摊开在脚下，风从山脊与海湾之间穿过。',
    pos: [92, 72, 112],
    target: [0, 9, 0],
    fov: 42,
    time: 17.35,
  },
  {
    num: '02',
    title: '灯塔岬角',
    en: 'LIGHTHOUSE POINT',
    desc: '珊瑚色的灯塔立在岬角尽头，暮色漫过粉色的海，光束正缓缓亮起。',
    // OrbitControls caps the polar angle at 88° so the camera never dips
    // below the target's horizon; preset positions are stored post-clamp so
    // the fly-through lands exactly where it aimed with no snap at the end.
    pos: [-27.41, 25.53, -64.94],
    target: [-36, 24, -22],
    fov: 48,
    time: 18.0,
  },
  {
    num: '03',
    title: '月牙湾',
    en: 'CRESCENT COVE',
    desc: '月牙形的浅湾把正午的阳光收进青绿色的水里。',
    pos: [19.99, 6.89, 81.98],
    target: [6, 5, 30],
    fov: 48,
    time: 11.33,
  },
  {
    num: '04',
    title: '栈桥码头',
    en: 'THE TIDE PIER',
    desc: '清晨的栈桥还带着露水，木船在柔和的涌浪里轻轻打盹。',
    pos: [50, 5.4, 76],
    target: [35, 4.4, 53],
    fov: 48,
    time: 8.33,
  },
  {
    num: '05',
    title: '棕榈秘径',
    en: 'THE PALM GROVE',
    desc: '棕榈叶筛下斑驳的午后，吊床与沙径一路通向海风。',
    pos: [-24, 5.12, 45],
    target: [-10, 4.4, 30],
    fov: 54,
    time: 15.6,
  },
  {
    num: '06',
    title: '星空营地',
    en: 'STARLIT CAMP',
    desc: '篝火噼啪作响，银河正从营地头顶缓缓升起。',
    pos: [1.99, 4.82, 45.99],
    target: [-12, 4.2, 35],
    fov: 55,
    time: 22.25,
  },
];

const state = {
  hours: PRESETS[0].time,
  auto: !reducedMotion,
  speedIndex: 0,
  presetIndex: 0,
  holdNote: '',
  immersive: false,
  mixerOpen: false,
  ready: false,
  soundEverOn: false,
};

const dom = {
  loader: $('loader'),
  loadBar: $('loadBar'),
  loadText: $('loadText'),
  loadPct: $('loadPct'),
  soundBtn: $('soundBtn'),
  soundState: $('soundState'),
  mixBtn: $('mixBtn'),
  immerseBtn: $('immerseBtn'),
  soundPanel: $('soundPanel'),
  closeMixBtn: $('closeMixBtn'),
  oceanVol: $('oceanVol'),
  oceanVal: $('oceanVal'),
  gullVol: $('gullVol'),
  gullVal: $('gullVal'),
  cricketVol: $('cricketVol'),
  cricketVal: $('cricketVal'),
  panelStatus: $('panelStatus'),
  panelToggle: $('panelToggle'),
  viewNum: $('viewNum'),
  viewTitle: $('viewTitle'),
  viewEn: $('viewEn'),
  viewDesc: $('viewDesc'),
  viewCaption: document.querySelector('.view-caption'),
  cameraDock: $('cameraDock'),
  camBtns: Array.from(document.querySelectorAll('.cam-btn')),
  phaseGlyph: $('phaseGlyph'),
  clock: $('clock'),
  phaseZh: $('phaseZh'),
  phaseEn: $('phaseEn'),
  playBtn: $('playBtn'),
  speedBtn: $('speedBtn'),
  timeSlider: $('timeSlider'),
  liveDot: $('liveDot'),
  cycleState: $('cycleState'),
  restoreUi: $('restoreUi'),
  toast: $('toast'),
  toastText: $('toastText'),
  brandLink: $('brandLink'),
  canvas: $('scene'),
};

/* ------------------------------------------------------------------ *
 *  Shared mutable bits
 * ------------------------------------------------------------------ */
let camera = null;
let controls = null;
let camTween = null;
let timeTween = null;
let sliderDragging = false;
let elapsedTime = 0;
const celestial = {};

const _vPos = new THREE.Vector3();
const _white = new THREE.Color(1, 1, 1);
const _zenith = new THREE.Color();
const _horizon = new THREE.Color();
const _duskHorizon = new THREE.Color();
const SAND_DAY = new THREE.Color('#e9d5a6');
const SAND_NIGHT = new THREE.Color('#33526b');
const SAND_DUSK = new THREE.Color('#e2a184');

/* ------------------------------------------------------------------ *
 *  Toast
 * ------------------------------------------------------------------ */
let toastTimer = 0;
function showToast(text, ms = 2400) {
  dom.toastText.textContent = text;
  dom.toast.classList.add('is-visible');
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => dom.toast.classList.remove('is-visible'), ms);
}

/* ------------------------------------------------------------------ *
 *  Audio + mixer
 * ------------------------------------------------------------------ */
const audio = new IslandAudio();

audio.onStateChange = (on) => {
  dom.soundBtn.classList.toggle('is-on', on);
  dom.soundBtn.setAttribute('aria-pressed', String(on));
  dom.soundBtn.setAttribute('aria-label', on ? '关闭海岛环境声' : '开启海岛环境声');
  dom.soundState.textContent = on ? '正在播放' : '点击开启';
  dom.panelStatus.textContent = on ? '环境声已开启' : '环境声未开启';
  dom.panelStatus.parentElement.classList.toggle('is-on', on);
  dom.panelToggle.textContent = on ? '关闭' : '开启';
  dom.panelToggle.classList.toggle('is-on', on);
};

function openMixer() {
  state.mixerOpen = true;
  dom.soundPanel.classList.add('is-open');
  dom.soundPanel.setAttribute('aria-hidden', 'false');
  dom.mixBtn.classList.add('is-open');
  dom.mixBtn.setAttribute('aria-expanded', 'true');
}

function closeMixer() {
  if (!state.mixerOpen) return;
  state.mixerOpen = false;
  dom.soundPanel.classList.remove('is-open');
  dom.soundPanel.setAttribute('aria-hidden', 'true');
  dom.mixBtn.classList.remove('is-open');
  dom.mixBtn.setAttribute('aria-expanded', 'false');
}

async function toggleSound() {
  if (audio.enabled) {
    audio.disable();
    showToast('环境声已关闭');
    return;
  }
  try {
    const ok = await audio.enable();
    if (!ok) {
      showToast('当前浏览器不支持 Web Audio 环境声');
      return;
    }
    audio.updateEnvironment(celestial.dayFactor ?? 0.7, celestial.nightFactor ?? 0, 1);
    showToast('环境声已开启 · 海浪、海鸥与夜虫正在合奏');
    if (!state.soundEverOn) {
      state.soundEverOn = true;
      openMixer();
    }
  } catch (err) {
    console.warn('[AURELIA] could not start audio', err);
    showToast('环境声启动失败，请检查浏览器音频权限');
  }
}

function paintRange(input, value) {
  input.style.setProperty('--fill', `${value}%`);
}

function bindVolume(input, label, apply) {
  paintRange(input, Number(input.value));
  input.addEventListener('input', () => {
    const v = clamp(Number(input.value), 0, 100);
    label.textContent = String(Math.round(v));
    paintRange(input, v);
    apply(v / 100);
  });
}

bindVolume(dom.oceanVol, dom.oceanVal, (v) => audio.setOceanVolume(v));
bindVolume(dom.gullVol, dom.gullVal, (v) => audio.setGullVolume(v));
bindVolume(dom.cricketVol, dom.cricketVal, (v) => audio.setCricketVolume(v));

dom.soundBtn.addEventListener('click', toggleSound);
dom.panelToggle.addEventListener('click', toggleSound);
dom.mixBtn.addEventListener('click', () => (state.mixerOpen ? closeMixer() : openMixer()));
dom.closeMixBtn.addEventListener('click', closeMixer);

/* ------------------------------------------------------------------ *
 *  Immersive mode
 * ------------------------------------------------------------------ */
function setImmersive(on) {
  if (state.immersive === on) return;
  state.immersive = on;
  document.body.classList.toggle('is-immersive', on);
  dom.immerseBtn.setAttribute('aria-pressed', String(on));
  dom.immerseBtn.setAttribute('aria-label', on ? '退出沉浸模式' : '进入沉浸模式');
  if (on) {
    closeMixer();
    showToast('沉浸模式 · 按 H 或 Esc 显示界面', 2800);
  } else {
    showToast('已恢复界面');
  }
}

dom.immerseBtn.addEventListener('click', () => setImmersive(!state.immersive));
dom.restoreUi.addEventListener('click', () => setImmersive(false));

/* ------------------------------------------------------------------ *
 *  Time UI
 * ------------------------------------------------------------------ */
const uiCache = { clock: '', zh: '', en: '', moon: null, slider: null };

function formatClock(hours) {
  let mins = Math.round(hours * 60) % 1440;
  if (mins < 0) mins += 1440;
  return `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`;
}

function syncPlayUI() {
  const on = state.auto;
  dom.playBtn.classList.toggle('is-playing', on);
  dom.playBtn.setAttribute('aria-label', on ? '暂停昼夜循环' : '开始昼夜循环');
  dom.playBtn.title = on ? '暂停昼夜循环 (Space)' : '开始昼夜循环 (Space)';
  dom.liveDot.classList.toggle('is-live', on);
  const speed = SPEEDS[state.speedIndex];
  dom.cycleState.textContent = on
    ? speed > 1
      ? `昼夜自动巡航中 · ${speed}×`
      : '昼夜自动巡航中'
    : state.holdNote || '昼夜已暂停 · 空格继续';
}

function updateTimeUI(cel, force = false) {
  const clockStr = formatClock(state.hours);
  if (force || clockStr !== uiCache.clock) {
    uiCache.clock = clockStr;
    dom.clock.textContent = clockStr;
  }
  if (force || cel.phase.zh !== uiCache.zh) {
    uiCache.zh = cel.phase.zh;
    dom.phaseZh.textContent = cel.phase.zh;
  }
  if (force || cel.phase.en !== uiCache.en) {
    uiCache.en = cel.phase.en;
    dom.phaseEn.textContent = cel.phase.en;
  }
  const moon = cel.nightFactor > 0.52;
  if (force || moon !== uiCache.moon) {
    uiCache.moon = moon;
    dom.phaseGlyph.classList.toggle('is-moon', moon);
  }
  if (!sliderDragging) {
    const target = state.hours >= 23.999 ? 24 : state.hours;
    const tv = target.toFixed(2);
    if (force || tv !== uiCache.slider) {
      uiCache.slider = tv;
      dom.timeSlider.value = tv;
    }
    dom.timeSlider.setAttribute('aria-valuetext', `${clockStr} · ${cel.phase.zh}`);
  }
}

function pauseAuto(note = '昼夜已暂停 · 空格继续') {
  state.auto = false;
  state.holdNote = note;
  syncPlayUI();
}

function toggleAuto() {
  if (state.auto) {
    pauseAuto();
  } else {
    state.auto = true;
    state.holdNote = '';
    timeTween = null;
    syncPlayUI();
  }
}

dom.playBtn.addEventListener('click', toggleAuto);

dom.speedBtn.addEventListener('click', () => {
  state.speedIndex = (state.speedIndex + 1) % SPEEDS.length;
  const s = SPEEDS[state.speedIndex];
  dom.speedBtn.textContent = `${s}×`;
  dom.speedBtn.setAttribute('aria-label', `昼夜流速 ${s} 倍速`);
  syncPlayUI();
  showToast(`昼夜流速 · ${s}×`);
});

dom.timeSlider.addEventListener('pointerdown', () => {
  sliderDragging = true;
  timeTween = null;
});
window.addEventListener('pointerup', () => {
  sliderDragging = false;
});
window.addEventListener('pointercancel', () => {
  sliderDragging = false;
});
dom.timeSlider.addEventListener('input', () => {
  const v = parseFloat(dom.timeSlider.value);
  timeTween = null;
  state.hours = v >= 24 ? 23.9995 : v;
  pauseAuto('时间已定格 · 空格继续');
});

function stepHours(delta) {
  timeTween = null;
  state.hours = (state.hours + delta + 24) % 24;
  pauseAuto('时间已定格 · 空格继续');
}

/* ------------------------------------------------------------------ *
 *  Cameras
 * ------------------------------------------------------------------ */
function updateCaption(p, animate = true) {
  dom.viewNum.textContent = p.num;
  dom.viewTitle.textContent = p.title;
  dom.viewEn.textContent = p.en;
  dom.viewDesc.textContent = p.desc;
  if (animate && !reducedMotion && dom.viewCaption.animate) {
    dom.viewCaption.animate(
      [
        { opacity: 0, transform: 'translateY(10px)' },
        { opacity: 1, transform: 'translateY(0)' },
      ],
      { duration: 620, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }
    );
  }
}

function updateDock(index) {
  dom.camBtns.forEach((btn, i) => {
    const active = i === index;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-pressed', String(active));
  });
  const dock = dom.cameraDock;
  if (dock.scrollWidth > dock.clientWidth + 4) {
    const btn = dom.camBtns[index];
    const dRect = dock.getBoundingClientRect();
    const bRect = btn.getBoundingClientRect();
    const left = dock.scrollLeft + (bRect.left - dRect.left) - (dock.clientWidth - bRect.width) / 2;
    dock.scrollTo({ left: Math.max(0, left), behavior: reducedMotion ? 'auto' : 'smooth' });
  }
}

function applyCamera(p) {
  camera.position.fromArray(p.pos);
  controls.target.fromArray(p.target);
  camera.fov = p.fov;
  camera.updateProjectionMatrix();
  camera.lookAt(controls.target);
  controls.update();
}

/* Drop any leftover orbit momentum from a recent drag. Without this, the
 * damping applied on the first controls.update() after a fly-through would
 * nudge the camera off its preset, because OrbitControls is disabled (and
 * its inertia is frozen) while the tween runs. */
function clearOrbitInertia() {
  if (controls._sphericalDelta) controls._sphericalDelta.set(0, 0, 0);
  if (controls._panOffset) controls._panOffset.set(0, 0, 0);
}

function flyTo(p, dur) {
  clearOrbitInertia();
  const fromPos = camera.position.clone();
  const toPos = new THREE.Vector3().fromArray(p.pos);
  const dist = fromPos.distanceTo(toPos);
  camTween = {
    fromPos,
    fromTarget: controls.target.clone(),
    toPos,
    toTarget: new THREE.Vector3().fromArray(p.target),
    fromFov: camera.fov,
    toFov: p.fov,
    arc: Math.min(16, 2 + dist * 0.14),
    t: 0,
    dur,
  };
  controls.enabled = false;
}

function updateCameraTween(dt) {
  const tw = camTween;
  if (!tw) return;
  tw.t = Math.min(1, tw.t + dt / tw.dur);
  const k = easeInOutCubic(tw.t);
  camera.position.lerpVectors(tw.fromPos, tw.toPos, k);
  camera.position.y += Math.sin(Math.PI * k) * tw.arc;
  controls.target.lerpVectors(tw.fromTarget, tw.toTarget, k);
  camera.fov = THREE.MathUtils.lerp(tw.fromFov, tw.toFov, k);
  camera.updateProjectionMatrix();
  camera.lookAt(controls.target);
  if (tw.t >= 1) {
    camTween = null;
    controls.enabled = true;
    controls.update();
  }
}

function startTimeTween(targetHour) {
  const from = ((state.hours % 24) + 24) % 24;
  const to = ((targetHour % 24) + 24) % 24;
  let delta = to - from;
  if (delta < 0) delta += 24;
  if (delta < 0.06) {
    timeTween = null;
    state.hours = to;
    return;
  }
  timeTween = { from, delta, t: 0, dur: clamp(1.65 + delta * 0.065, 1.9, 2.75) };
}

function selectPreset(index, opts = {}) {
  const { instant = false, syncTime = true } = opts;
  const n = PRESETS.length;
  const i = ((index % n) + n) % n;
  const p = PRESETS[i];
  const changed = state.presetIndex !== i;
  state.presetIndex = i;
  // Picking a curated camera pauses the automatic day cycle.
  state.auto = false;
  state.holdNote = '机位已就位 · 昼夜暂停';
  updateCaption(p, changed);
  updateDock(i);
  syncPlayUI();

  if (!controls) return;

  const snap = instant || reducedMotion;
  if (snap) {
    camTween = null;
    controls.enabled = true;
    applyCamera(p);
  } else {
    const dist = camera.position.distanceTo(_vPos.fromArray(p.pos));
    flyTo(p, clamp(1.55 + dist * 0.013, 1.85, 2.7));
  }

  if (syncTime) {
    if (snap) {
      timeTween = null;
      state.hours = ((p.time % 24) + 24) % 24;
    } else {
      startTimeTween(p.time);
    }
  }
}

dom.camBtns.forEach((btn, i) => btn.addEventListener('click', () => selectPreset(i)));
dom.brandLink.addEventListener('click', (e) => {
  e.preventDefault();
  selectPreset(0);
});

/* while a fly-through is running, the first touch / wheel hands control back */
function interruptCameraTween() {
  if (!camTween) return;
  camTween = null;
  clearOrbitInertia();
  controls.enabled = true;
  controls.update();
}
dom.canvas.addEventListener('pointerdown', interruptCameraTween, { capture: true });
dom.canvas.addEventListener('wheel', interruptCameraTween, { capture: true, passive: true });

/* clicking anywhere outside closes the mixer */
document.addEventListener('pointerdown', (e) => {
  if (!state.mixerOpen) return;
  const t = e.target;
  if (dom.soundPanel.contains(t) || dom.mixBtn.contains(t) || dom.soundBtn.contains(t)) return;
  closeMixer();
});

/* ------------------------------------------------------------------ *
 *  Keyboard shortcuts
 * ------------------------------------------------------------------ */
window.addEventListener('keydown', (e) => {
  const tag = e.target && e.target.tagName;
  const isField = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
  const isButton = tag === 'BUTTON' || tag === 'A';
  if (e.metaKey || e.ctrlKey || e.altKey) return;

  if (e.code === 'Escape') {
    if (state.mixerOpen) {
      closeMixer();
    } else if (state.immersive) {
      setImmersive(false);
    } else if (isField && e.target.blur) {
      e.target.blur();
    }
    return;
  }

  if (isField) return;

  if (e.key >= '1' && e.key <= '6' && e.key.length === 1) {
    selectPreset(Number(e.key) - 1);
    e.preventDefault();
    return;
  }

  switch (e.code) {
    case 'Space':
      if (isButton) return; // let the focused control handle its own activation
      e.preventDefault();
      toggleAuto();
      break;
    case 'ArrowLeft':
      e.preventDefault();
      stepHours(-0.25);
      break;
    case 'ArrowRight':
      e.preventDefault();
      stepHours(0.25);
      break;
    case 'KeyM':
      e.preventDefault();
      toggleSound();
      break;
    case 'KeyH':
      e.preventDefault();
      setImmersive(!state.immersive);
      break;
    default:
      break;
  }
});

/* initial UI sync (before the world finishes building) */
updateCaption(PRESETS[0], false);
updateDock(0);
syncPlayUI();
dom.immerseBtn.setAttribute('aria-pressed', 'false');
dom.speedBtn.textContent = `${SPEEDS[state.speedIndex]}×`;

/* ------------------------------------------------------------------ *
 *  Boot
 * ------------------------------------------------------------------ */
async function boot() {
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas: dom.canvas,
      antialias: true,
      powerPreference: 'high-performance',
      alpha: false,
      stencil: false,
    });
  } catch (err) {
    throw new Error('无法初始化 WebGL，请启用浏览器硬件加速后重试');
  }

  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#071417');
  scene.fog = new THREE.FogExp2('#b7dce7', 0.0012);

  camera = new THREE.PerspectiveCamera(PRESETS[0].fov, window.innerWidth / window.innerHeight, 0.1, 12000);
  camera.position.fromArray(PRESETS[0].pos);

  const pixelCap = smallScreen() ? 1.5 : 1.75;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, pixelCap));
  renderer.setSize(window.innerWidth, window.innerHeight, false);

  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.06;
  controls.enablePan = false;
  controls.rotateSpeed = 0.46;
  controls.zoomSpeed = 0.8;
  controls.minDistance = 6;
  controls.maxDistance = 240;
  controls.minPolarAngle = 0.1;
  controls.maxPolarAngle = Math.PI / 2 - 0.035;
  controls.target.fromArray(PRESETS[0].target);
  controls.update();

  /* ---------------- lights ---------------- */
  const hemi = new THREE.HemisphereLight('#9cc8f2', '#7d6e54', 1.0);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight('#fff2d2', 3);
  sun.castShadow = true;
  const shadowRes = smallScreen() ? 1024 : 2048;
  sun.shadow.mapSize.set(shadowRes, shadowRes);
  sun.shadow.camera.left = -92;
  sun.shadow.camera.right = 92;
  sun.shadow.camera.top = 92;
  sun.shadow.camera.bottom = -92;
  sun.shadow.camera.near = 20;
  sun.shadow.camera.far = 480;
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.55;
  scene.add(sun, sun.target);

  const moon = new THREE.DirectionalLight('#a9c2ff', 0);
  scene.add(moon, moon.target);

  /* ---------------- staged world build ---------------- */
  // Let the loader repaint between heavy stages without ever stalling in a
  // background tab (rAF may be paused there, the timeout always resolves).
  const nextPaint = () =>
    new Promise((resolve) => {
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        resolve();
      };
      requestAnimationFrame(() => window.setTimeout(finish, 0));
      window.setTimeout(finish, 90);
    });

  async function stage(pct, text, fn) {
    dom.loadBar.style.width = `${pct}%`;
    dom.loadPct.textContent = `${Math.round(pct)}%`;
    if (text) dom.loadText.textContent = text;
    await nextPaint();
    return fn ? fn() : undefined;
  }

  await stage(5, '正在铺开沙滩与山脊');
  const terrain = createTerrain();
  scene.add(terrain.mesh);

  await stage(19, '正在引入潮汐与海面');
  const ocean = createOcean(terrain.heightTexture);
  scene.add(ocean.mesh);

  await stage(33, '正在点亮天空与星辰');
  const sky = createSky();
  scene.add(sky.group);

  await stage(48, '正在筑起珊瑚色灯塔');
  const lighthouse = createLighthouse();
  scene.add(lighthouse.group);

  await stage(62, '正在搭建海边小屋与篝火');
  const village = createVillage();
  scene.add(village.group);

  await stage(75, '正在铺好栈桥与木船');
  const dock = createDock();
  scene.add(dock.group);

  await stage(87, '正在种下棕榈、放归海鸥');
  const nature = createNature();
  scene.add(nature.group);

  await stage(94, '正在校准光线与潮声');

  /* ---------------- environment ---------------- */
  const ctx = { elapsed: 0, dt: 0 };

  function resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, smallScreen() ? 1.5 : 1.75));
    renderer.setSize(w, h, false);
    sky.starMat.uniforms.uPixelRatio.value = renderer.getPixelRatio();
  }
  window.addEventListener('resize', resize);
  resize();

  function applyEnvironment(cel, dt) {
    // --- direct lights ---
    sun.position.copy(cel.sunDir).multiplyScalar(220);
    sun.color.copy(cel.sunColor);
    sun.intensity = cel.sunIntensity;
    moon.position.copy(cel.moonDir).multiplyScalar(240);
    moon.intensity = cel.moonIntensity * MOON_GAIN;
    hemi.color.copy(cel.hemiSky);
    hemi.groundColor.copy(cel.hemiGround);
    hemi.intensity = cel.hemiIntensity;
    scene.fog.color.copy(cel.fogColor);
    scene.fog.density = cel.fogDensity;
    renderer.toneMappingExposure = cel.exposure;

    // --- sky ---
    const su = sky.uniforms;
    su.uSunDir.value.copy(cel.sunDir);
    su.uMoonDir.value.copy(cel.moonDir);
    su.uDayFactor.value = cel.dayFactor;
    su.uDuskFactor.value = cel.duskFactor;
    su.uNightFactor.value = cel.nightFactor;
    su.uSunGlow.value.copy(cel.sunColor).lerp(_white, 0.12);
    su.uSunCore.value.copy(cel.sunColor).lerp(_white, 0.62);
    sky.starMat.uniforms.uOpacity.value = clamp(cel.nightFactor * 1.35 - 0.12, 0, 1);

    // --- ocean ---
    const ou = ocean.uniforms;
    ou.uTime.value = elapsedTime;
    ou.uDeepColor.value.copy(cel.deepColor);
    ou.uShallowColor.value.copy(cel.shallowColor);
    ou.uFoamColor.value.copy(cel.foamColor);
    ou.uSandTint.value.copy(SAND_DAY).lerp(SAND_NIGHT, 1 - cel.dayFactor).lerp(SAND_DUSK, cel.duskFactor * 0.4);
    ou.uSunDir.value.copy(cel.sunDir);
    ou.uMoonDir.value.copy(cel.moonDir);

    _zenith
      .copy(su.uZenithNight.value)
      .lerp(su.uZenithDay.value, cel.dayFactor)
      .lerp(su.uZenithDusk.value, cel.duskFactor * 0.72);
    ou.uZenithSky.value.copy(_zenith);

    _horizon.copy(su.uHorizonNight.value).lerp(su.uHorizonDay.value, cel.dayFactor);
    _duskHorizon.copy(su.uDuskHorizonCool.value).lerp(su.uDuskGlow.value, 0.55);
    _horizon.lerp(_duskHorizon, cel.duskFactor * 0.82);
    ou.uHorizonSky.value.copy(_horizon);

    ou.uSunSpecColor.value.copy(cel.sunColor).lerp(_white, 0.28);
    ou.uSunReflectColor.value.copy(cel.sunColor).lerp(_white, 0.12);
    ou.uSunPower.value = cel.direct * (1.05 + 0.55 * cel.goldenFactor + 0.35 * cel.duskFactor);
    ou.uSunReflectPower.value = cel.direct * (0.42 + 0.9 * cel.duskFactor);
    ou.uMoonPower.value = clamp(cel.nightFactor * cel.moonUp * 1.55 + cel.duskFactor * 0.12, 0, 2);

    // --- animated world ---
    Object.assign(ctx, cel);
    ctx.elapsed = elapsedTime;
    ctx.dt = dt;
    sky.update(camera, elapsedTime, dt);
    lighthouse.update(ctx);
    village.update(ctx);
    dock.update(ctx);
    nature.update(ctx);
    audio.updateEnvironment(cel.dayFactor, cel.nightFactor, dt);
  }

  function simulate(dt) {
    if (timeTween) {
      timeTween.t = Math.min(1, timeTween.t + dt / timeTween.dur);
      const k = easeInOutCubic(timeTween.t);
      state.hours = (((timeTween.from + timeTween.delta * k) % 24) + 24) % 24;
      if (timeTween.t >= 1) {
        state.hours = (((timeTween.from + timeTween.delta) % 24) + 24) % 24;
        timeTween = null;
      }
    } else if (state.auto) {
      state.hours = (state.hours + (dt * SPEEDS[state.speedIndex] * 24) / DAY_LENGTH_SECONDS) % 24;
    }
    elapsedTime += dt;
    const cel = computeCelestial(state.hours, celestial);
    applyEnvironment(cel, dt);
    updateTimeUI(cel);
  }

  /* ---------------- first frame ---------------- */
  state.hours = ((PRESETS[0].time % 24) + 24) % 24;
  applyCamera(PRESETS[0]);
  simulate(0);
  updateTimeUI(celestial, true);

  try {
    renderer.compile(scene, camera);
  } catch (err) {
    console.warn('[AURELIA] shader precompile warning', err);
  }
  renderer.render(scene, camera);

  await stage(100, '欢迎来到潮汐屿');
  await new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      resolve();
    };
    requestAnimationFrame(() => requestAnimationFrame(finish));
    window.setTimeout(finish, 260);
  });

  state.ready = true;
  let lastFrame = performance.now();
  let rafId = 0;

  function animate(now) {
    rafId = requestAnimationFrame(animate);
    const dt = Math.min(0.05, Math.max(0.0001, (now - lastFrame) / 1000));
    lastFrame = now;
    simulate(dt);
    if (camTween) updateCameraTween(dt);
    else controls.update();
    renderer.render(scene, camera);
  }
  rafId = requestAnimationFrame(animate);

  window.setTimeout(() => {
    document.body.classList.add('is-ready');
    dom.loader.classList.add('is-done');
    window.setTimeout(() => {
      dom.loader.style.display = 'none';
    }, 1200);
  }, 240);

  /* ---------------- debug / test hook ---------------- */
  window.__AURELIA__ = {
    state,
    presets: PRESETS,
    scene,
    camera,
    renderer,
    controls,
    lights: { sun, moon, hemi },
    world: { terrain, ocean, sky, lighthouse, village, dock, nature },
    audio,
    selectPreset,
    setAuto(on) {
      if (on) {
        state.auto = true;
        state.holdNote = '';
        syncPlayUI();
      } else {
        pauseAuto();
      }
    },
    setHours(hours, { pause = true } = {}) {
      timeTween = null;
      if (pause) pauseAuto('时间已定格 · 空格继续');
      state.hours = ((hours % 24) + 24) % 24;
      simulate(0);
      renderer.render(scene, camera);
      return state.hours;
    },
    jumpTo(index, hours) {
      selectPreset(index, { instant: true, syncTime: hours === undefined });
      if (hours !== undefined) {
        timeTween = null;
        state.hours = ((hours % 24) + 24) % 24;
      }
      if (camTween) {
        camTween = null;
        controls.enabled = true;
      }
      updateTimeUI(celestial, true);
      simulate(0);
      renderer.render(scene, camera);
      return { preset: state.presetIndex, hours: state.hours };
    },
    setView(pos, target, fov = 50, hours) {
      camTween = null;
      clearOrbitInertia();
      controls.enabled = true;
      camera.position.fromArray(pos);
      controls.target.fromArray(target);
      camera.fov = fov;
      camera.updateProjectionMatrix();
      camera.lookAt(controls.target);
      controls.update();
      if (hours !== undefined) {
        timeTween = null;
        state.auto = false;
        state.holdNote = '机位已就位 · 昼夜暂停';
        state.hours = ((hours % 24) + 24) % 24;
        syncPlayUI();
      }
      updateTimeUI(celestial, true);
      simulate(0);
      renderer.render(scene, camera);
      return { pos: camera.position.toArray(), target: controls.target.toArray(), fov, hours: state.hours };
    },
    setImmersive,
    openMixer,
    closeMixer,
    toggleSound,
    getState: () => ({
      hours: state.hours,
      auto: state.auto,
      speed: SPEEDS[state.speedIndex],
      preset: state.presetIndex,
      mixerOpen: state.mixerOpen,
      immersive: state.immersive,
      audio: audio.enabled,
      ready: state.ready,
      camTween: !!camTween,
      timeTween: !!timeTween,
    }),
  };
}

boot().catch((err) => {
  console.error('[AURELIA] failed to wake the island:', err);
  dom.loader.classList.add('is-error');
  dom.loadText.textContent = `载入失败：${err && err.message ? err.message : '未知错误'}`;
  dom.loadPct.textContent = '!';
});
