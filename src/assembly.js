import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const { clamp, smootherstep } = THREE.MathUtils;
const mountedRotation = new THREE.Quaternion();
const routePoint = new THREE.Vector3();
const rotatedCorner = new THREE.Vector3();

function insertionAxis(name, mount, spread) {
  const side = Math.sign(mount.x || spread.x) || 1;
  if (/crankshaft|windage tray/.test(name)) return new THREE.Vector3(0, -1, 0);
  if (/wheel rim|truck tire|brake rotor|brake caliper|cab door|door window|mirror|fender|fairing|tank|mud flap|splash guard|chassis longitudinal/i.test(name)) {
    return new THREE.Vector3(side, 0, 0);
  }
  if (/radiator|shroud|belt-driven|headlight|bumper|cowl|windshield|wiper/i.test(name)) {
    return new THREE.Vector3(0, /windshield|cowl/.test(name) ? 0.28 : 0, 1).normalize();
  }
  if (/flywheel|bellhousing|prop shaft|propeller shaft/i.test(name)) return new THREE.Vector3(0, 0, -1);
  return new THREE.Vector3(0, 1, 0);
}

function assemblyRoute(name, mount, spread, size, floorClearance) {
  const axis = insertionAxis(name, mount, spread);
  const length = spread.length();
  const stroke = Math.min(0.85, Math.max(size.length() * 0.19, 0.16), length * 0.55);
  const staging = axis.clone().multiplyScalar(stroke);
  const lateral = new THREE.Vector3(-spread.z, 0, spread.x)
    .multiplyScalar(Math.min(0.2, 0.60 / Math.max(1, length)));

  // The second control point aims into the mount. Only the final stroke is
  // constrained to that axis, leaving room to reorient out in the open.
  const first = spread.clone().lerp(staging, 0.31).add(lateral);
  first.y += Math.min(0.64, length * 0.2);
  const second = staging.clone().addScaledVector(axis, Math.min(stroke * 0.76, length * 0.23));
  return { first, second, staging, floorClearance };
}

function optimizePart(root) {
  const byMaterial = new Map();
  const inverseRoot = root.matrixWorld.clone().invert();

  root.traverse((node) => {
    if (!node.isMesh) return;
    const material = node.material;

    if (Array.isArray(material)) {
      node.castShadow = material.every((entry) => !entry.transparent);
      node.receiveShadow = true;
      return;
    }

    const opaque = !material.transparent && !material.transmission;
    node.castShadow = opaque && node.userData.castShadow !== false;
    node.receiveShadow = opaque && node.userData.receiveShadow !== false;

    const geometry = node.geometry;
    if (node === root || !opaque || node.isInstancedMesh || node.isBatchedMesh || node.isSkinnedMesh
      || node.children.length || node.renderOrder !== 0 || node.userData.preserveMesh) return;

    const layout = Object.entries(geometry.attributes)
      .sort(([first], [second]) => first.localeCompare(second))
      .map(([name, attribute]) => [name, attribute.itemSize, attribute.normalized, attribute.array.constructor.name].join('/'))
      .join(':');
    const key = [material.id, Boolean(geometry.index), node.castShadow, node.receiveShadow, layout].join('|');
    const batch = byMaterial.get(key) ?? [];
    batch.push(node);
    byMaterial.set(key, batch);
  });

  for (const batch of byMaterial.values()) {
    if (batch.length < 2) continue;

    const localTransform = new THREE.Matrix4();
    const copies = batch.map((mesh) => mesh.geometry.clone().applyMatrix4(
      localTransform.multiplyMatrices(inverseRoot, mesh.matrixWorld),
    ));
    const combined = mergeGeometries(copies);
    copies.forEach((geometry) => geometry.dispose());
    if (!combined) continue;

    const first = batch[0];
    const merged = new THREE.Mesh(combined, first.material);
    merged.castShadow = first.castShadow;
    merged.receiveShadow = first.receiveShadow;
    root.add(merged);
    batch.forEach((mesh) => mesh.removeFromParent());
  }
}

function boundingCorners(box, pivot) {
  const corners = [];
  for (const x of [box.min.x, box.max.x]) {
    for (const y of [box.min.y, box.max.y]) {
      for (const z of [box.min.z, box.max.z]) {
        corners.push(new THREE.Vector3(x, y, z).sub(pivot));
      }
    }
  }
  return corners;
}

export function createAssembly(scene) {
  const parts = [];
  const container = new THREE.Group();
  container.name = 'Truck';
  scene.add(container);

  function addPart(name, geometry, options = {}) {
    const { start = 0.1, end = 0.9, offset = [0, 0, 0], rotation = [0, 0, 0] } = options;
    if (!(start >= 0 && start < end && end <= 1)) {
      throw new Error(`Invalid assembly interval for ${name}`);
    }

    geometry.updateMatrixWorld(true);
    const bounds = new THREE.Box3().setFromObject(geometry);
    if (bounds.isEmpty()) throw new Error(`Missing geometry for ${name}`);

    optimizePart(geometry);

    // Rotate about the component itself while preserving its authored mount.
    const mount = bounds.getCenter(new THREE.Vector3());
    const pivot = new THREE.Group();
    pivot.name = name;
    geometry.position.sub(mount);
    pivot.add(geometry);
    container.add(pivot);

    const spread = new THREE.Vector3().fromArray(offset);
    const turn = new THREE.Quaternion().setFromEuler(new THREE.Euler().fromArray(rotation));
    const corners = boundingCorners(bounds, mount);
    const size = bounds.getSize(new THREE.Vector3());
    const route = assemblyRoute(name, mount, spread, size, Math.min(bounds.min.y, 0));

    parts.push({ name, pivot, mount, spread, turn, route, corners, size, start, end });
  }

  function pose(progress) {
    for (const part of parts) {
      const t = clamp((progress - part.start) / (part.end - part.start), 0, 1);
      if (t === 1) {
        part.pivot.position.copy(part.mount);
        part.pivot.quaternion.copy(mountedRotation);
        continue;
      }

      const { first, second, staging, floorClearance } = part.route;
      const fly = smootherstep(t, 0, 0.76);
      const remaining = 1 - fly;
      const seated = 1 - smootherstep(t, 0.76, 1);
      routePoint.copy(part.spread).multiplyScalar(remaining ** 3)
        .addScaledVector(first, 3 * remaining ** 2 * fly)
        .addScaledVector(second, 3 * remaining * fly ** 2)
        .addScaledVector(staging, fly ** 3);
      const align = smootherstep(t, 0.1, 0.70);
      part.pivot.quaternion.copy(part.turn).slerp(mountedRotation, align);
      part.pivot.position.copy(part.mount).addScaledVector(routePoint, seated);

      // Keep tilted pieces above the floor. Their mounted positions stay exact.
      let lowest = Infinity;
      for (const point of part.corners) {
        const y = rotatedCorner.copy(point).applyQuaternion(part.pivot.quaternion).y;
        lowest = Math.min(lowest, y);
      }
      part.pivot.position.y = Math.max(part.pivot.position.y, floorClearance - lowest);
    }
  }

  return { parts, addPart, pose };
}
