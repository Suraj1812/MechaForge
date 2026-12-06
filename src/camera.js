import * as THREE from 'three';

const { degToRad, lerp, smootherstep } = THREE.MathUtils;
const worldUp = new THREE.Vector3(0, 1, 0);
const corner = new THREE.Vector3();
const position = new THREE.Vector3();
const right = new THREE.Vector3();
const up = new THREE.Vector3();
const back = new THREE.Vector3();
const target = new THREE.Vector3();
const driverEye = new THREE.Vector3(0.65, 2.58, 0.67);
const shot = new Float64Array(4);

// Each stop specifies scroll position, orbit, elevation, lens and standoff.
const cameraTrack = [
  [0, 50, 17.5, 35, 1.025],
  [0.20, 74, 15.8, 36, 1.025],
  [0.43, 111, 19.5, 39, 0.985],
  [0.62, 127, 14.0, 37, 0.98],
  [0.80, 99, 10.5, 32, 1.00],
  [1, 38, 7.8, 29, 0.975],
];

function sampleTrack(progress) {
  const endIndex = cameraTrack.findIndex(([stop]) => stop >= progress);
  const firstIndex = Math.max(0, endIndex - 1);
  const first = cameraTrack[firstIndex];
  const last = cameraTrack[Math.max(1, endIndex)];
  const before = cameraTrack[Math.max(0, firstIndex - 1)];
  const after = cameraTrack[Math.min(cameraTrack.length - 1, endIndex + 1)];
  const span = last[0] - first[0];
  const t = THREE.MathUtils.clamp((progress - first[0]) / span, 0, 1);
  const t2 = t * t;
  const t3 = t2 * t;

  for (let channel = 1; channel <= shot.length; channel++) {
    const lift = last[channel] - first[channel];
    // Limit tangents at the turn so the dolly doesn't overshoot or abruptly stop.
    const from = before === first || (first[channel] - before[channel]) * lift <= 0
      ? 0
      : (last[channel] - before[channel]) / (last[0] - before[0]) * span;
    const to = after === last || (after[channel] - last[channel]) * lift <= 0
      ? 0
      : (after[channel] - first[channel]) / (after[0] - first[0]) * span;
    shot[channel - 1] = first[channel] * (2 * t3 - 3 * t2 + 1) + last[channel] * (3 * t2 - 2 * t3)
      + from * (t3 - 2 * t2 + t) + to * (t3 - t2);
  }
  return shot;
}

function setLens(camera, fieldOfView, near) {
  if (camera.fov !== fieldOfView || camera.near !== near) {
    camera.fov = fieldOfView;
    camera.near = near;
    camera.updateProjectionMatrix();
  }
}

export function frameCab(camera, view) {
  const verticalFov = camera.aspect < 0.85 ? 79 : 75;
  setLens(camera, Math.min(101, verticalFov / view.headZoom), 0.027);
  const cosine = Math.cos(view.headPitch);
  target.copy(driverEye).add(position.set(
    Math.sin(view.headYaw) * cosine,
    Math.sin(view.headPitch),
    Math.cos(view.headYaw) * cosine,
  ));
  camera.position.copy(driverEye);
  camera.lookAt(target);
  camera.userData.focusDistance = 1.55 / view.headZoom;
}

export function frameTruck(camera, parts, progress, steadyCamera, view, cabinWeight, focusAnchor) {
  const portrait = smootherstep(1.1 - camera.aspect, 0, 0.59);
  const travel = steadyCamera ? 1 : smootherstep(progress, 0, 1);
  const [yaw, height, fieldOfView, standoff] = sampleTrack(steadyCamera ? 1 : progress);
  setLens(camera, fieldOfView + portrait * 3, 0.14);
  const orbit = degToRad(yaw - portrait * 3) + view.yaw;
  const lift = Math.max(0.045, degToRad(height + portrait * 3) + view.pitch);

  back.set(Math.sin(orbit) * Math.cos(lift), Math.sin(lift), Math.cos(orbit) * Math.cos(lift));
  right.crossVectors(worldUp, back).normalize();
  up.crossVectors(back, right).normalize();

  let left = Infinity;
  let bottom = Infinity;
  let far = Infinity;
  let rightEdge = -Infinity;
  let top = -Infinity;
  let near = -Infinity;

  for (const { corners, pivot } of parts) {
    for (const point of corners) {
      corner.copy(point).applyQuaternion(pivot.quaternion).add(pivot.position);
      const x = corner.dot(right);
      const y = corner.dot(up);
      const z = corner.dot(back);
      left = Math.min(left, x);
      rightEdge = Math.max(rightEdge, x);
      bottom = Math.min(bottom, y);
      top = Math.max(top, y);
      far = Math.min(far, z);
      near = Math.max(near, z);
    }
  }

  const span = top - bottom;
  const centerX = (left + rightEdge) * 0.5;
  const centerY = (bottom + top) * 0.5 - span * lerp(0.015, 0.04, travel);
  const centerZ = (far + near) * 0.5;
  target.copy(right).multiplyScalar(centerX)
    .addScaledVector(up, centerY)
    .addScaledVector(back, centerZ);

  const verticalLimit = Math.tan(degToRad(camera.fov * 0.5)) * lerp(0.83, 0.84, travel);
  const horizontalLimit = Math.tan(degToRad(camera.fov * 0.5)) * camera.aspect
    * lerp(0.88, 0.84, travel);
  let distance = 0;

  for (const { corners, pivot } of parts) {
    for (const point of corners) {
      corner.copy(point).applyQuaternion(pivot.quaternion).add(pivot.position);
      const x = Math.abs(corner.dot(right) - centerX);
      const y = Math.abs(corner.dot(up) - centerY);
      const depth = corner.dot(back) - centerZ;
      distance = Math.max(distance, depth + x / horizontalLimit, depth + y / verticalLimit);
    }
  }

  distance = Math.max(near - centerZ + 0.72,
    (distance + lerp(0.38, 0.48, travel)) * standoff * view.zoom * (1 - cabinWeight * 0.2));
  let projectedLeft = Infinity;
  let projectedRight = -Infinity;
  for (const { corners, pivot } of parts) {
    for (const point of corners) {
      corner.copy(point).applyQuaternion(pivot.quaternion).add(pivot.position);
      const depth = distance - corner.dot(back) + centerZ;
      const x = (corner.dot(right) - centerX) / depth;
      projectedLeft = Math.min(projectedLeft, x);
      projectedRight = Math.max(projectedRight, x);
    }
  }
  target.addScaledVector(right, (projectedLeft + projectedRight) * 0.5 * distance);
  if (focusAnchor && view.focus > 0) {
    const weight = view.focus * smootherstep(1 - view.zoom, 0.04, 0.52) * 0.84;
    // Dolly toward the detail in the camera plane while keeping the same
    // clearance from the nearest surface.
    corner.copy(focusAnchor).sub(target);
    target.addScaledVector(right, weight * corner.dot(right))
      .addScaledVector(up, weight * corner.dot(up));
  }
  position.copy(target).addScaledVector(back, distance);
  camera.position.copy(position);
  camera.lookAt(target);
  camera.userData.focusDistance = Math.max(2, distance - (near - centerZ) * 0.28);
}
