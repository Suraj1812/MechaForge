import * as THREE from 'three';
import { componentDetails, offersCabAccess } from './details.js';

const { clamp } = THREE.MathUtils;

export function createInteraction({ canvas, camera, parts, redraw, assemble }) {
  const stage = canvas.parentElement;
  const inspector = document.querySelector('.inspector');
  const name = inspector.querySelector('[data-part-name]');
  const description = inspector.querySelector('[data-part-description]');
  const hint = inspector.querySelector('[data-part-hint]');
  const enter = inspector.querySelector('[data-enter-cab]');
  const exit = stage.querySelector('[data-exit-cab]');
  const close = inspector.querySelector('[data-close-inspector]');
  const poses = { yaw: 0, pitch: 0, zoom: 1, focus: 0, headYaw: 0, headPitch: -0.08, headZoom: 1 };
  const pointers = new Map();
  const components = new Map(parts.map((part) => [part.pivot, part]));
  const roots = [...components.keys()];
  const ray = new THREE.Raycaster();
  const cursor = new THREE.Vector2();

  let selected = null;
  let lastExteriorSelection = null;
  let seated = false;
  let travelled = 0;
  let wasPinching = false;

  function setSelection(part) {
    selected = part;
    if (part && !seated) lastExteriorSelection = part;
    poses.focus = Number(Boolean(part && !seated));
    inspector.hidden = !part;
    if (part) {
      name.textContent = part.name;
      description.textContent = componentDetails(part.name);
      enter.hidden = seated || !offersCabAccess(part.name);
      hint.textContent = seated ? 'Drag to look around · Scroll to zoom' : 'Drag to orbit · Scroll to zoom · Esc to close';
    }
    redraw();
  }

  function sit() {
    if (seated) return;
    seated = true;
    poses.headYaw = 0;
    poses.headPitch = -0.08;
    poses.headZoom = 1;
    setSelection(null);
    stage.dataset.cab = 'true';
    exit.hidden = false;
    assemble();
    redraw();
  }

  function stand() {
    seated = false;
    exit.hidden = true;
    delete stage.dataset.cab;
    setSelection(null);
    redraw();
  }

  function pick(x, y) {
    const rect = canvas.getBoundingClientRect();
    cursor.set((x - rect.left) / rect.width * 2 - 1, 1 - (y - rect.top) / rect.height * 2);
    ray.setFromCamera(cursor, camera);
    for (const hit of ray.intersectObjects(roots, true)) {
      let object = hit.object;
      while (object && !components.has(object)) object = object.parent;
      if (object) return components.get(object);
    }
    return null;
  }

  function zoom(delta) {
    const field = seated ? 'headZoom' : 'zoom';
    poses[field] = clamp(poses[field] * Math.exp(delta), seated ? 0.78 : 0.35, seated ? 1.55 : 2.2);
    redraw();
  }

  function rotate(dx, dy) {
    if (seated) {
      poses.headYaw = clamp(poses.headYaw + dx * 0.0048, -2.85, 2.85);
      poses.headPitch = clamp(poses.headPitch + dy * 0.0048, -1.18, 1.15);
    } else {
      poses.yaw -= dx * 0.0053;
      poses.pitch = clamp(poses.pitch + dy * 0.004, -0.24, 1.13);
    }
    redraw();
  }

  function pinchDistance() {
    const [first, second] = pointers.values();
    return Math.hypot(first.x - second.x, first.y - second.y);
  }

  canvas.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 && event.button !== 2) return;
    if (pointers.size === 0) {
      travelled = 0;
      wasPinching = false;
    }
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.size > 1) wasPinching = true;
    canvas.setPointerCapture(event.pointerId);
  });

  canvas.addEventListener('pointermove', (event) => {
    const previous = pointers.get(event.pointerId);
    if (!previous) return;
    const dx = event.clientX - previous.x;
    const dy = event.clientY - previous.y;
    const pinching = pointers.size === 2;
    const previousSpan = pinching ? pinchDistance() : 0;
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    travelled += Math.hypot(dx, dy);

    if (pinching) {
      const span = pinchDistance();
      if (previousSpan > 0 && span > 0) zoom(Math.log(previousSpan / span));
    } else if (travelled > 5) {
      stage.dataset.dragging = 'true';
      if (event.buttons === 2) zoom(dy * 0.008);
      else rotate(dx, dy);
    }
  });

  function finishPointer(event) {
    if (!pointers.delete(event.pointerId)) return;
    if (!pointers.size) delete stage.dataset.dragging;
    if (event.type === 'pointerup' && event.button === 0 && travelled < 6 && !wasPinching) {
      setSelection(pick(event.clientX, event.clientY));
    }
  }

  canvas.addEventListener('pointerup', finishPointer);
  canvas.addEventListener('pointercancel', finishPointer);
  canvas.addEventListener('lostpointercapture', finishPointer);
  canvas.addEventListener('contextmenu', (event) => event.preventDefault());
  canvas.addEventListener('dblclick', (event) => {
    const part = pick(event.clientX, event.clientY);
    if (!seated && part && offersCabAccess(part.name)) sit();
  });
  canvas.addEventListener('wheel', (event) => {
    if (!seated && !selected && !event.ctrlKey && !event.metaKey) return;
    event.preventDefault();
    const units = event.deltaMode === 1 ? 18 : event.deltaMode === 2 ? window.innerHeight : 1;
    zoom(clamp(event.deltaY * units * 0.0014, -0.22, 0.22));
  }, { passive: false });

  function returnToAssembly() {
    if (seated) stand();
    else if (selected) setSelection(null);
    else {
      Object.assign(poses, { yaw: 0, pitch: 0, zoom: 1 });
      redraw();
    }
  }

  addEventListener('keydown', (event) => {
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
    const { key } = event;
    if (key === 'Escape') returnToAssembly();
    else if (key === '+' || key === '=') zoom(-0.15);
    else if (key === '-' || key === '_') zoom(0.15);
    else if (key === 'ArrowLeft') rotate(-30, 0);
    else if (key === 'ArrowRight') rotate(30, 0);
    else if (seated && (key === 'ArrowUp' || key === 'ArrowDown')) rotate(0, key === 'ArrowUp' ? 28 : -28);
    else if (!seated || !['PageUp', 'PageDown', 'Home', 'End', ' '].includes(key)) return;
    event.preventDefault();
  });

  enter.addEventListener('click', sit);
  exit.addEventListener('click', stand);
  close.addEventListener('click', () => setSelection(null));

  return { poses, isSeated: () => seated, focusAnchor: () => lastExteriorSelection?.pivot.position };
}
