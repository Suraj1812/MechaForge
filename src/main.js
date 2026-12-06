import * as THREE from 'three';
import { createAssembly } from './assembly.js';
import { frameCab, frameTruck } from './camera.js';
import { createInteraction } from './interaction.js';
import { createStudio, loadHangar, loadStudioEnvironment, makeMaterials } from './studio.js';
import { buildCab } from './cab.js';
import { buildChassis } from './chassis.js';
import { buildPowertrain, loadPowertrainFinish } from './powertrain.js';
import { createCabMirrors } from './mirrors.js';
import { createPostFX } from './postfx.js';
import './style.css';

const canvas = document.querySelector('#truck');
const stage = canvas.parentElement;
const motionPreference = matchMedia('(prefers-reduced-motion: reduce)');
const smallScreen = matchMedia('(max-width: 680px), (pointer: coarse)');

function scrollProgress() {
  const { scrollTop, scrollHeight, clientHeight } = document.scrollingElement;
  return THREE.MathUtils.clamp(scrollTop / Math.max(1, scrollHeight - clientHeight), 0, 1);
}

async function startScene() {
  const compact = smallScreen.matches;
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: !compact || devicePixelRatio < 1.6,
    alpha: false,
    powerPreference: 'high-performance',
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 0.92;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.info.autoReset = false;
  const assets = Promise.all([
    loadStudioEnvironment(renderer),
    loadHangar(renderer, compact),
    loadPowertrainFinish(THREE),
  ]);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(34, 1, 0.14, 140);
  const assembly = createAssembly(scene);
  const materials = makeMaterials();
  const context = { THREE, materials, addPart: assembly.addPart };
  buildChassis(context);
  buildCab(context);
  const [environment, panorama, powertrainFinish] = await assets;
  buildPowertrain(context, powertrainFinish);
  const paintStudio = createStudio(scene, assembly.parts, compact, environment, panorama);
  const cabMirrors = createCabMirrors(scene, camera);
  const interaction = createInteraction({
    canvas,
    camera,
    parts: assembly.parts,
    redraw: schedule,
    assemble: () => {
      targetProgress = 1;
      document.scrollingElement.scrollTop = document.scrollingElement.scrollHeight;
    },
  });
  const view = { ...interaction.poses };
  const postfx = createPostFX(renderer, scene, camera, compact);

  let progress = scrollProgress();
  let targetProgress = progress;
  let cabinWeight = 0;
  let displayedProgress = Number.NaN;
  let animation = 0;
  let lastTime = 0;
  let lost = false;
  let frameInterval = 0;
  let slowFrames = 0;
  let width = 0;
  let height = 0;
  let resolution = Math.min(devicePixelRatio || 1, compact ? 1.45 : 1.8);

  function sizeRenderer() {
    renderer.setPixelRatio(resolution);
    renderer.setSize(width, height, false);
    postfx.setSize(width, height, resolution);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  }

  function render() {
    if (displayedProgress !== progress) {
      assembly.pose(progress);
      renderer.shadowMap.needsUpdate = true;
      displayedProgress = progress;
    }
    const driving = cabinWeight >= 0.5;
    if (driving) frameCab(camera, view);
    else frameTruck(camera, assembly.parts, progress, motionPreference.matches, view, cabinWeight, interaction.focusAnchor());
    paintStudio(camera, progress, driving);
    cabMirrors.setActive(driving);
    const cut = Math.pow(Math.sin(Math.PI * cabinWeight), 13);
    stage.style.setProperty('--camera-cut', cut.toFixed(3));
    renderer.info.reset();
    postfx.render();
  }

  function approach(value, target, rate, delta) {
    return motionPreference.matches || Math.abs(value - target) < 0.00025
      ? target
      : THREE.MathUtils.damp(value, target, rate, delta);
  }

  function animate(now) {
    animation = 0;
    if (lost) return;
    const elapsed = lastTime ? (now - lastTime) / 1000 : 1 / 60;
    const delta = Math.min(elapsed, 0.06);
    lastTime = now;

    progress = approach(progress, targetProgress, 13, delta);
    const cabinTarget = interaction.isSeated() && progress > 0.975 ? 1 : 0;
    cabinWeight = approach(cabinWeight, cabinTarget, 12, delta);
    let movingCamera = cabinWeight !== cabinTarget;
    for (const key of Object.keys(view)) {
      view[key] = approach(view[key], interaction.poses[key], 23, delta);
      movingCamera ||= view[key] !== interaction.poses[key];
    }

    if (frameInterval > 0 && elapsed < 0.16) {
      frameInterval = THREE.MathUtils.lerp(frameInterval, elapsed, 0.08);
      slowFrames = frameInterval > 0.025 ? slowFrames + 1 : Math.max(0, slowFrames - 2);
      if (slowFrames > 26 && resolution > 1) {
        resolution = Math.max(1, resolution - 0.19);
        slowFrames = 0;
        sizeRenderer();
      }
    } else {
      frameInterval = 1 / 60;
    }

    render();
    if (progress !== targetProgress || movingCamera) schedule();
    else lastTime = 0;
  }

  function schedule() {
    if (!animation && !lost) animation = requestAnimationFrame(animate);
  }

  function onScroll() {
    targetProgress = interaction.isSeated() ? 1 : scrollProgress();
    schedule();
  }

  function resize() {
    const nextWidth = Math.max(1, stage.clientWidth);
    const nextHeight = Math.max(1, stage.clientHeight);
    if (width !== nextWidth || height !== nextHeight) {
      width = nextWidth;
      height = nextHeight;
      sizeRenderer();
    }
    onScroll();
  }

  canvas.addEventListener('webglcontextlost', (event) => {
    event.preventDefault();
    lost = true;
    cancelAnimationFrame(animation);
    animation = 0;
    canvas.dataset.state = 'unavailable';
  });
  canvas.addEventListener('webglcontextrestored', () => {
    lost = false;
    displayedProgress = Number.NaN;
    canvas.dataset.state = 'ready';
    resize();
  });
  new ResizeObserver(resize).observe(stage);
  addEventListener('scroll', onScroll, { passive: true });
  addEventListener('pageshow', onScroll);
  motionPreference.addEventListener('change', onScroll);
  resize();
  render();
  canvas.dataset.state = 'ready';

  if (import.meta.env.DEV && new URLSearchParams(location.search).has('inspect')) {
    window.truckScene = {
      scene, camera, renderer, assembly, view,
      progress: () => progress,
      cabinWeight: () => cabinWeight,
    };
  }
}

startScene().catch((error) => {
  canvas.dataset.state = 'unavailable';
  console.error('The 3D truck studio could not start.', error);
});
