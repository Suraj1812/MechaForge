import * as THREE from 'three';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';

const PI = Math.PI;
const V = (x, y, z) => new THREE.Vector3(x, y, z);

function makeMaterials(shared) {
  return {
    paint: shared?.bodyPaint ?? new THREE.MeshPhysicalMaterial({
      color: 0x7e0c12, metalness: 0.12, roughness: 0.42, clearcoat: 1.0,
      clearcoatRoughness: 0.035, specularIntensity: 0.9, envMapIntensity: 1.25,
      sheen: 0.12, sheenColor: 0x5a0a0d, sheenRoughness: 0.5, side: THREE.DoubleSide
    }),
    darkPaint: new THREE.MeshPhysicalMaterial({ color: 0x4c0a0d, metalness: 0.15, roughness: 0.4, clearcoat: 1.0, clearcoatRoughness: 0.05 }),
    chrome: shared?.chrome ?? new THREE.MeshStandardMaterial({ color: 0xd6dade, metalness: 1.0, roughness: 0.07, envMapIntensity: 1.4 }),
    satin: new THREE.MeshStandardMaterial({ color: 0x888e96, metalness: 0.73, roughness: 0.39 }),
    grip: new THREE.MeshStandardMaterial({ color: 0x18191b, metalness: 0.12, roughness: 0.69 }),
    gasket: new THREE.MeshStandardMaterial({ color: 0x090b0d, roughness: 0.8 }),
    shell: new THREE.MeshPhysicalMaterial({ color: 0x1b2025, metalness: 0.53, roughness: 0.27, clearcoat: 0.4 }),
    grilleMesh: new THREE.MeshStandardMaterial({ color: 0x363940, metalness: 0.68, roughness: 0.49 }),
    lensTrim: new THREE.MeshStandardMaterial({ color: 0xd0d4d6, metalness: 1.0, roughness: 0.11, envMapIntensity: 1.3 }),
    dash: new THREE.MeshStandardMaterial({ color: 0x242527, roughness: 0.77 }),
    dashTop: new THREE.MeshStandardMaterial({ color: 0x303134, roughness: 0.78 }),
    leather: new THREE.MeshStandardMaterial({ color: 0x211c1b, roughness: 0.88 }),
    stitching: new THREE.MeshStandardMaterial({ color: 0x5b453c, roughness: 0.91 }),
    windshield: new THREE.MeshPhysicalMaterial({
      color: 0x1c2a30, transparent: true, opacity: 0.42, metalness: 0.0,
      roughness: 0.02, specularIntensity: 1.0, ior: 1.52, clearcoat: 1.0, clearcoatRoughness: 0.0,
      envMapIntensity: 2.2, side: THREE.DoubleSide, depthWrite: false
    }),
    sideGlass: new THREE.MeshPhysicalMaterial({
      color: 0x18242a, transparent: true, opacity: 0.38, metalness: 0.0,
      roughness: 0.02, ior: 1.52, clearcoat: 1.0, clearcoatRoughness: 0.0,
      envMapIntensity: 2.2, side: THREE.DoubleSide, depthWrite: false
    }),
    sleeperGlass: new THREE.MeshPhysicalMaterial({
      color: 0x303f48, transparent: true, opacity: 0.76, metalness: 0.38,
      roughness: 0.16, clearcoat: 0.72, envMapIntensity: 1.2, depthWrite: false
    }),
    headGlass: new THREE.MeshPhysicalMaterial({
      color: 0xdfe8ec, transparent: true, opacity: 0.18, metalness: 0.0,
      roughness: 0.01, ior: 1.49, clearcoat: 1, clearcoatRoughness: 0.0, envMapIntensity: 2.0,
      side: THREE.DoubleSide, depthWrite: false
    }),
    led: new THREE.MeshStandardMaterial({
      color: 0xe3edf2, metalness: 0.16, roughness: 0.2, emissive: 0xc9e1f0,
      emissiveIntensity: 0.28
    }),
    amber: new THREE.MeshPhysicalMaterial({
      color: 0xfd9a27, roughness: 0.24, clearcoat: 0.85,
      emissive: 0xff750e, emissiveIntensity: 0.32
    }),
    markerRed: new THREE.MeshPhysicalMaterial({
      color: 0x8a151a, roughness: 0.23, clearcoat: 0.8,
      emissive: 0xa31719, emissiveIntensity: 0.22
    }),
    instrument: new THREE.MeshStandardMaterial({
      color: 0x1b2a33, metalness: 0.27, roughness: 0.39, emissive: 0x172c3a,
      emissiveIntensity: 0.45
    }),
    needle: new THREE.MeshStandardMaterial({ color: 0xe85e39, roughness: 0.57, emissive: 0xe94b26, emissiveIntensity: 0.29 }),
  };
}

function varyCabSurface(material, dustStrength) {
  material.userData.cabSurface = true;
  material.customProgramCacheKey = () => 'cab-surface-' + dustStrength;
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 cabSurface;\nvarying vec3 cabPosition;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\ncabPosition = cabSurface;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `
      #include <common>
      varying vec3 cabPosition;
      float cabHash(vec3 p) {
        p = fract(p * 0.1031);
        p += dot(p, p.zyx + 31.32);
        return fract((p.x + p.y) * p.z);
      }
      float cabNoise(vec3 p) {
        vec3 cell = floor(p);
        vec3 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(mix(cabHash(cell), cabHash(cell + vec3(1, 0, 0)), f.x),
              mix(cabHash(cell + vec3(0, 1, 0)), cabHash(cell + vec3(1, 1, 0)), f.x), f.y),
          mix(mix(cabHash(cell + vec3(0, 0, 1)), cabHash(cell + vec3(1, 0, 1)), f.x),
              mix(cabHash(cell + vec3(0, 1, 1)), cabHash(cell + vec3(1, 1, 1)), f.x), f.y), f.z);
      }
    `)
      .replace('#include <color_fragment>', `
        #include <color_fragment>
        float cabFine = cabNoise(cabPosition * 196.0);
        float cabCloud = cabNoise(cabPosition * vec3(4.8, 10.0, 6.5));
        float cabStreak = cabNoise(cabPosition * vec3(39.0, 4.9, 32.0));
        float cabDust = (1.0 - smoothstep(0.62, 1.57, cabPosition.y + cabCloud * 0.13))
          * (0.38 + 0.56 * cabStreak) * ${dustStrength.toFixed(3)};
        diffuseColor.rgb *= 0.972 + 0.048 * cabFine + 0.017 * cabCloud;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.173, 0.121, 0.085), cabDust);
      `)
      .replace('#include <roughnessmap_fragment>', `
        #include <roughnessmap_fragment>
        roughnessFactor = clamp(roughnessFactor + 0.039 * (cabFine - 0.48)
          + 0.032 * (cabCloud - 0.50) + cabDust * 0.34, 0.06, 1.0);
      `);
  };
}

function shadeLaminatedGlass(material) {
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
      float glassFacing = abs(dot(normalize(vViewPosition), normal));
      float grazing = pow(1.0 - clamp(glassFacing, 0.0, 1.0), 2.5);
      diffuseColor.a *= 0.62 + grazing * 0.96;
      #include <opaque_fragment>
    `);
  };
}

function mapCabSurfaces(piece) {
  piece.updateMatrixWorld(true);
  const point = new THREE.Vector3();
  piece.traverse((mesh) => {
    if (!mesh.isMesh || !mesh.material.userData.cabSurface) return;
    const positions = mesh.geometry.getAttribute('position');
    const coordinates = new Float32Array(positions.count * 3);
    for (let i = 0; i < positions.count; i += 1) {
      point.fromBufferAttribute(positions, i).applyMatrix4(mesh.matrixWorld).toArray(coordinates, i * 3);
    }
    mesh.geometry.setAttribute('cabSurface', new THREE.BufferAttribute(coordinates, 3));
  });
}

function place(parent, geometry, material, x = 0, y = 0, z = 0) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.castShadow = !material.transparent;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function rectangle(width, height, radius) {
  const w = width / 2;
  const h = height / 2;
  return [['M', -w + radius, -h], ['L', w - radius, -h], ['Q', w, -h, w, -h + radius],
    ['L', w, h - radius], ['Q', w, h, w - radius, h], ['L', -w + radius, h],
    ['Q', -w, h, -w, h - radius], ['L', -w, -h + radius], ['Q', -w, -h, -w + radius, -h]];
}

function pathFor(commands, scaleX = 1) {
  const path = new THREE.Shape();
  for (const [cmd, x, y, x2, y2, x3, y3] of commands) {
    if (cmd === 'M') path.moveTo(scaleX * x, y);
    if (cmd === 'L') path.lineTo(scaleX * x, y);
    if (cmd === 'Q') path.quadraticCurveTo(scaleX * x, y, scaleX * x2, y2);
    if (cmd === 'C') path.bezierCurveTo(scaleX * x, y, scaleX * x2, y2, scaleX * x3, y3);
  }
  path.closePath();
  return path;
}

function extrude(parent, material, path, depth, bevel, x = 0, y = 0, z = 0, side = 0, opening) {
  const pathSign = side ? -side : 1;
  const shape = pathFor(path, pathSign);
  if (opening) shape.holes.push(pathFor(opening, pathSign));
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel,
    bevelSegments: 4, curveSegments: 14
  });
  geometry.clearGroups();
  const mesh = place(parent, toCreasedNormals(geometry, PI * 0.275), material, x, y, z);
  mesh.rotation.y = side * PI / 2;
  return mesh;
}

function trim(parent, material, points, radius = 0.014, closed = false) {
  const curve = new THREE.CatmullRomCurve3(points.map(point => V(...point)), closed, 'centripetal');
  return place(parent, new THREE.TubeGeometry(curve, Math.max(8, points.length * 5), radius, 7, closed), material);
}

function straightRod(parent, material, start, end, radius, endRadius = radius, sides = 16) {
  const a = V(...start);
  const b = V(...end);
  const center = a.clone().lerp(b, 0.5);
  const rod = place(parent, new THREE.CylinderGeometry(endRadius, radius, a.distanceTo(b), sides), material, ...center);
  rod.quaternion.setFromUnitVectors(V(0, 1, 0), b.sub(a).normalize());
  return rod;
}

function grid(parent, material, rows, columns, point, flip = false) {
  const positions = [];
  const indices = [];
  for (let row = 0; row <= rows; row += 1) {
    for (let col = 0; col <= columns; col += 1) {
      positions.push(...point(row / rows, col / columns));
      if (row === rows || col === columns) continue;
      const a = row * (columns + 1) + col;
      const b = a + 1;
      const c = a + columns + 1;
      const d = c + 1;
      indices.push(...(flip ? [a, b, c, c, b, d] : [a, c, b, c, d, b]));
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return place(parent, geometry, material);
}

function smoothSection(values) {
  return new THREE.CatmullRomCurve3(values.map(value => V(...value)), false, 'catmullrom', 0.43);
}

function visorZ(y, x) {
  const blend = THREE.MathUtils.clamp((y - 2.37) / 0.89, 0, 1);
  return THREE.MathUtils.lerp(2.083, 1.57, blend) - 0.122 * x * x;
}

function cockpitTexture(paint, size = 256) {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  paint(canvas.getContext('2d'), size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.anisotropy = 4;
  return texture;
}

function fitCabinMaterials(m) {
  const grain = cockpitTexture((context, size) => {
    const image = context.createImageData(size, size);
    let state = 21732;
    for (let i = 0; i < image.data.length; i += 4) {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      const speckle = 106 + (state >>> 27);
      image.data.set([speckle, speckle, speckle, 255], i);
    }
    context.putImageData(image, 0, 0);
  });
  if (!grain) return;
  grain.wrapS = grain.wrapT = THREE.RepeatWrapping;
  grain.repeat.set(3, 3);
  m.dash.bumpMap = m.dashTop.bumpMap = m.leather.bumpMap = grain;
  m.dash.bumpScale = m.dashTop.bumpScale = 0.012;
  m.leather.bumpScale = 0.006;
}

function printedFace(group, x, y, z, width, height, paint) {
  const map = cockpitTexture(paint, 384);
  if (!map) return;
  map.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.MeshStandardMaterial({
    map, emissiveMap: map, emissive: 0xffffff, emissiveIntensity: 0.62,
    roughness: 0.69, alphaTest: 0.03
  });
  const face = place(group, new THREE.PlaneGeometry(width, height), material, x, y, z);
  face.rotation.y = PI;
  face.userData.castShadow = false;
}

function driverDial(group, m, x, y, z, radius, max, caption, position) {
  straightRod(group, m.satin, [x, y, z + 0.036], [x, y, z], radius, radius, 36);
  straightRod(group, m.gasket, [x, y, z], [x, y, z - 0.012], radius * 0.917, radius * 0.917, 36);
  printedFace(group, x, y, z - 0.013, 1.84 * radius, 1.84 * radius, (context, size) => {
    const half = size / 2;
    const fill = context.createRadialGradient(half, half, 6, half, half, half);
    fill.addColorStop(0, '#222d31');
    fill.addColorStop(1, '#121819');
    context.fillStyle = fill;
    context.beginPath();
    context.arc(half, half, half, 0, PI * 2);
    context.fill();
    for (let t = 0; t <= 40; t += 1) {
      const angle = PI * (0.73 + 1.54 * t / 40);
      const major = t % 5 === 0;
      const x = Math.cos(angle);
      const y = Math.sin(angle);
      context.strokeStyle = major ? '#e2ebec' : '#929fa4';
      context.lineWidth = major ? 4 : 2;
      context.beginPath();
      context.moveTo(half + 168 * x, half + 168 * y);
      context.lineTo(half + (major ? 147 : 157) * x, half + (major ? 147 : 157) * y);
      context.stroke();
      if (major) {
        context.fillStyle = '#e1e5dd';
        context.font = 'bold 24px sans-serif';
        context.textAlign = 'center';
        context.textBaseline = 'middle';
        const reading = max * t / 40;
        context.fillText(reading, half + 119 * x, half + 119 * y);
      }
    }
    context.fillStyle = '#acbbbc';
    context.font = '18px sans-serif';
    context.textAlign = 'center';
    context.fillText(caption, half, half + 88);
  });
  const angle = PI * (0.73 + 1.54 * position);
  const dx = -Math.cos(angle);
  const dy = -Math.sin(angle);
  straightRod(group, m.needle, [x - 0.11 * radius * dx, y - 0.11 * radius * dy, z - 0.019],
    [x + 0.77 * radius * dx, y + 0.77 * radius * dy, z - 0.019], 0.0063, 0.0018);
  straightRod(group, m.satin, [x, y, z - 0.021], [x, y, z - 0.027], radius * 0.087);
}

function installDashboard(group, m) {
  const lower = [
    ['M', -1.102, 1.90], ['Q', -1.095, 2.14, -1.075, 2.25], ['Q', -1.028, 2.39, -0.867, 2.38],
    ['L', -0.254, 2.36], ['Q', 0.030, 2.30, 0.225, 2.36], ['L', 1.010, 2.385],
    ['Q', 1.093, 2.343, 1.094, 2.252], ['L', 1.081, 1.958], ['Q', 0.954, 1.90, 0.831, 1.88],
    ['L', -0.794, 1.875]
  ];
  extrude(group, m.dash, lower, 0.298, 0.045, 0, 0, 1.476);
  const upper = [
    ['M', -1.092, 2.246], ['Q', -1.084, 2.353, -0.983, 2.382], ['L', -0.32, 2.377],
    ['Q', -0.1, 2.318, 0.16, 2.362], ['L', 0.997, 2.386],
    ['Q', 1.115, 2.364, 1.093, 2.267], ['L', 0.683, 2.217], ['L', -0.682, 2.215]
  ];
  extrude(group, m.dashTop, upper, 0.30, 0.039, 0, 0, 1.468);
  trim(group, m.satin, [[-1.055, 2.158, 1.424], [-0.643, 2.154, 1.431], [-0.209, 2.142, 1.431],
    [0.184, 2.135, 1.431], [0.645, 2.16, 1.431], [1.052, 2.160, 1.426]], 0.0055);
  const pod = [
    ['M', -0.392, -0.122], ['L', -0.368, 0.111], ['Q', -0.345, 0.177, -0.260, 0.186],
    ['Q', 0.036, 0.224, 0.287, 0.178], ['Q', 0.344, 0.163, 0.365, 0.106],
    ['L', 0.371, -0.119], ['Q', 0.354, -0.156, 0.295, -0.155], ['L', -0.339, -0.156]
  ];
  const gauges = new THREE.Group();
  group.add(gauges);
  gauges.scale.setScalar(0.925);
  gauges.position.set(0.045, 0.185, 0.142);
  extrude(gauges, m.dashTop, pod, 0.18, 0.026, 0.602, 2.39, 1.415);
  extrude(gauges, m.gasket, pod, 0.024, 0.017, 0.602, 2.398, 1.392).scale.set(0.90, 0.85, 1);
  driverDial(gauges, m, 0.713, 2.419, 1.365, 0.125, 120, 'km/h', 0.02);
  driverDial(gauges, m, 0.461, 2.419, 1.365, 0.105, 4, 'RPM × 1000', 0.19);
  driverDial(gauges, m, 0.884, 2.424, 1.365, 0.043, 8, 'bar', 0.64);
  driverDial(gauges, m, 0.882, 2.315, 1.365, 0.038, 100, '°C', 0.48);
  for (let i = 0; i < 4; i += 1) {
    const x = 0.446 + i * 0.039;
    straightRod(gauges, i === 2 ? m.amber : m.instrument, [x, 2.288, 1.376], [x, 2.288, 1.364], 0.009);
  }
  const stack = new THREE.Group();
  group.add(stack);
  stack.position.set(-0.132, 2.18, 1.44);
  stack.rotation.y = -0.15;
  extrude(stack, m.dash, rectangle(0.486, 0.46, 0.045), 0.113, 0.028, 0, -0.033, 0);
  extrude(stack, m.satin, rectangle(0.374, 0.204, 0.021), 0.015, 0.008, 0, 0.041, -0.038);
  extrude(stack, m.gasket, rectangle(0.356, 0.183, 0.016), 0.016, 0.007, 0, 0.039, -0.054);
  printedFace(stack, 0, 0.038, -0.066, 0.317, 0.143, (context, size) => {
    context.fillStyle = '#142528';
    context.fillRect(0, 0, size, size);
    context.fillStyle = '#9ebbb7';
    context.font = '22px sans-serif';
    context.fillText('VEHICLE', 20, 56);
    context.font = 'bold 76px sans-serif';
    context.fillText('23°', 24, 186);
    context.fillText('P', 284, 185);
    context.strokeStyle = '#66837a';
    context.lineWidth = 3;
    context.beginPath();
    context.moveTo(20, 223);
    context.lineTo(364, 223);
    context.stroke();
    context.font = '25px sans-serif';
    context.fillText('CAB CLIMATE', 23, 299);
  });
  for (const x of [-0.153, 0.142]) {
    straightRod(stack, m.satin, [x, -0.132, -0.017], [x, -0.132, -0.068], 0.037);
    straightRod(stack, m.gasket, [x, -0.132, -0.067], [x, -0.132, -0.083], 0.028);
    straightRod(stack, m.led, [x, -0.114, -0.085], [x, -0.114, -0.089], 0.004);
  }
  for (let i = 0; i < 3; i += 1) {
    extrude(stack, i === 1 ? m.needle : m.gasket, rectangle(0.042, 0.027, 0.006),
      0.02, 0.004, (i - 1) * 0.055, -0.13, -0.053);
  }
  for (const x of [-0.916, -0.560, 0.106, 1.006]) {
    extrude(group, m.gasket, rectangle(0.162, 0.106, 0.025), 0.024, 0.014, x, 2.246, 1.401);
    for (let row = 0; row < 5; row += 1) {
      const y = 2.213 + row * 0.016;
      straightRod(group, m.satin, [x - 0.063, y, 1.392], [x + 0.063, y, 1.392], 0.003);
    }
    extrude(group, m.dash, rectangle(0.025, 0.012, 0.002), 0.006, 0.003, x, 2.248, 1.378);
  }
  extrude(group, m.gasket, rectangle(0.39, 0.028, 0.013), 0.018, 0.005, -0.663, 2.073, 1.418);
  extrude(group, m.dash, rectangle(0.356, 0.15, 0.041), 0.421, 0.038, -0.048, 1.798, 0.71);
  for (const x of [-0.139, 0.048]) {
    straightRod(group, m.satin, [x, 1.895, 0.919], [x, 1.906, 0.919], 0.075);
    straightRod(group, m.gasket, [x, 1.904, 0.919], [x, 1.911, 0.919], 0.064);
  }
  straightRod(group, m.satin, [-0.248, 1.855, 1.337], [-0.277, 2.013, 1.307], 0.014);
  extrude(group, m.gasket, rectangle(0.081, 0.066, 0.02), 0.044, 0.012, -0.277, 2.026, 1.279);
}

function installSteering(group, m) {
  straightRod(group, m.gasket, [0.646, 2.301, 1.345], [0.639, 2.237, 1.569], 0.061, 0.084);
  const wheel = new THREE.Group();
  group.add(wheel);
  wheel.position.set(0.646, 2.304, 1.344);
  wheel.rotation.x = 0.47;
  place(wheel, new THREE.TorusGeometry(0.224, 0.029, 15, 72), m.leather);
  place(wheel, new THREE.TorusGeometry(0.207, 0.002, 7, 68), m.stitching, 0, 0, -0.025);
  for (const s of [-1, 1]) {
    const spoke = [
      ['M', 0.027, -0.009], ['L', 0.070, 0.050], ['L', 0.207, 0.065], ['L', 0.222, -0.009],
      ['Q', 0.167, -0.030, 0.101, -0.042]
    ];
    extrude(wheel, m.dash, mirroredFront(spoke, s), 0.028, 0.013, 0, 0, -0.018);
    extrude(wheel, m.satin, rectangle(0.085, 0.034, 0.009), 0.008, 0.004, s * 0.128, 0.016, -0.030);
    for (let i = 0; i < 3; i += 1) {
      extrude(wheel, m.gasket, rectangle(0.021, 0.019, 0.005), 0.006, 0.003, s * (0.102 + i * 0.025), 0.016, -0.039);
    }
    straightRod(group, m.gasket, [0.646 + s * 0.074, 2.29, 1.423], [0.646 + s * 0.205, 2.326, 1.403], 0.013, 0.017);
    straightRod(group, m.dash, [0.646 + s * 0.189, 2.322, 1.407], [0.646 + s * 0.238, 2.337, 1.398], 0.016, 0.020);
  }
  extrude(wheel, m.satin, [
    ['M', -0.064, -0.038], ['L', 0.064, -0.038], ['L', 0.046, -0.124],
    ['L', 0.020, -0.216], ['L', -0.020, -0.216], ['L', -0.046, -0.124]
  ], 0.026, 0.011, 0, 0, -0.019);
  extrude(wheel, m.dash, rectangle(0.188, 0.160, 0.055), 0.041, 0.016, 0, 0, -0.035);
  extrude(wheel, m.satin, rectangle(0.057, 0.035, 0.010), 0.008, 0.004, 0, 0.013, -0.056);
  for (const [x, y, w, h] of [[0.755, 1.647, 0.077, 0.185], [0.548, 1.675, 0.140, 0.082]]) {
    straightRod(group, m.satin, [x, y, 1.62], [x, y + 0.126, 1.765], 0.015);
    extrude(group, m.grip, rectangle(w, h, 0.019), 0.025, 0.008, x, y, 1.589).rotation.x = -0.15;
    for (let i = 0; i < 4; i += 1) {
      const ridgeY = y + h * (i / 5 - 0.3);
      straightRod(group, m.gasket, [x - w * 0.38, ridgeY, 1.577], [x + w * 0.38, ridgeY, 1.577], 0.0047);
    }
  }
}

function installCockpit(group, m) {
  extrude(group, m.grip, rectangle(2.19, 0.24, 0.08), 2.32, 0.034, 0, 1.43, -0.55);
  extrude(group, m.leather, rectangle(2.20, 0.56, 0.066), 0.065, 0.022, 0, 1.715, 1.76);
  extrude(group, m.leather, [
    ['M', -0.323, 1.555], ['Q', -0.304, 1.625, -0.272, 1.674],
    ['L', -0.241, 1.769], ['Q', -0.202, 1.842, -0.122, 1.842], ['L', 0.12, 1.842],
    ['Q', 0.199, 1.841, 0.242, 1.769], ['L', 0.273, 1.674], ['Q', 0.311, 1.618, 0.323, 1.555]
  ], 0.82, 0.013, 0, 0, 0.973);
  extrude(group, m.leather, rectangle(2.16, 1.49, 0.089), 0.035, 0.030, 0, 2.49, -0.43);
  extrude(group, m.dash, rectangle(2.14, 0.078, 0.039), 1.59, 0.021, 0, 3.315, -0.41);
  for (let i = 0; i < 12; i += 1) {
    const x = -1.005 + i * 0.182;
    trim(group, m.stitching, [[x, 1.79, -0.381], [x + 0.027, 2.26, -0.374], [x, 2.79, -0.381], [x + 0.009, 3.17, -0.375]], 0.008);
  }
  for (const sign of [-1, 1]) {
    const mat = extrude(group, m.gasket, rectangle(0.532, 0.018, 0.008), 0.56, 0.013, sign * 0.65, 1.582, 1.119);
    mat.rotation.x = -0.061;
    const seat = new THREE.Group();
    seat.position.set(sign * 0.65, 1.78, 0.70);
    group.add(seat);
    extrude(seat, m.satin, rectangle(0.46, 0.13, 0.036), 0.40, 0.025, 0, -0.215, -0.14);
    extrude(seat, m.leather, rectangle(0.51, 0.16, 0.055), 0.50, 0.052, 0, -0.05, -0.14);
    const backrest = extrude(seat, m.leather, rectangle(0.51, 0.56, 0.095), 0.135, 0.063, 0, 0.32, -0.20);
    backrest.rotation.x = -0.12;
    extrude(seat, m.stitching, rectangle(0.32, 0.44, 0.078), 0.02, 0.024, 0, 0.32, -0.025);
    extrude(seat, m.leather, rectangle(0.31, 0.20, 0.055), 0.145, 0.044, 0, 0.69, -0.23);
    for (const arm of [-1, 1]) {
      extrude(seat, m.dash, rectangle(0.07, 0.056, 0.021), 0.27, 0.012, arm * 0.30, 0.165, -0.045);
      trim(seat, m.stitching, [[arm * 0.251, 0.088, 0.34], [arm * 0.248, 0.099, 0.15],
        [arm * 0.233, 0.099, -0.054], [arm * 0.226, 0.12, -0.098]], 0.007);
    }
  }
  installDashboard(group, m);
  installSteering(group, m);
}

function installSleeper(group, m) {
  grid(group, m.paint, 18, 32, (v, u) => {
    const x = (u * 2 - 1) * (1.18 + Math.sin(v * PI) * 0.055);
    const y = 1.45 + 1.9 * v;
    const z = -0.67 + 0.23 * Math.pow(Math.abs(x / 1.25), 8) + 0.035 * (v * v);
    return [x, y, z];
  });
  for (const s of [-1, 1]) {
    extrude(group, m.paint, [
      ['M', -0.53, 1.47], ['Q', -0.65, 1.54, -0.66, 1.66], ['L', -0.66, 3.20],
      ['Q', -0.61, 3.34, -0.45, 3.38], ['L', 0.64, 3.37], ['Q', 0.81, 3.35, 0.82, 3.20],
      ['L', 0.78, 1.52], ['Q', 0.74, 1.44, 0.64, 1.43]
    ], 0.10, 0.046, s * 1.113, 0, 0, s);
    const sleeperWindow = [
      ['M', -0.327, 2.49], ['Q', -0.370, 2.50, -0.370, 2.545], ['L', -0.344, 2.88],
      ['Q', -0.334, 2.93, -0.287, 2.93], ['L', 0.38, 2.93], ['Q', 0.45, 2.92, 0.45, 2.86],
      ['L', 0.43, 2.535], ['Q', 0.42, 2.49, 0.365, 2.49]
    ];
    extrude(group, m.gasket, sleeperWindow, 0.018, 0.018, s * 1.248, 0, 0, s);
    const rearGlass = extrude(group, m.shell, sleeperWindow, 0.020, 0.006, s * 1.272, 0, 0, s);
    rearGlass.scale.x = 0.964;
    rearGlass.scale.y = 0.977;
    rearGlass.position.y = 0.061;
    trim(group, m.darkPaint, [[s * 1.257, 1.84, -0.46], [s * 1.262, 1.81, 0.04], [s * 1.259, 1.81, 0.56]], 0.012);
    trim(group, m.gasket, [[s * 1.254, 3.20, 0.745], [s * 1.255, 2.70, 0.744], [s * 1.256, 2.12, 0.702], [s * 1.253, 1.57, 0.657]], 0.010);
    const vent = extrude(group, m.shell, rectangle(0.45, 0.103, 0.037), 0.015, 0.010, s * 1.258, 1.64, 0.18, s);
    vent.rotation.x = -s * 0.02;
    for (let i = 0; i < 9; i += 1) {
      straightRod(group, m.satin, [s * 1.285, 1.665, -0.003 + i * 0.044], [s * 1.286, 1.615, 0.009 + i * 0.044], 0.006);
    }
  }
  extrude(group, m.shell, rectangle(0.76, 0.28, 0.05), 0.014, 0.03, 0, 2.65, -0.712);
  for (let i = 0; i < 6; i += 1) {
    straightRod(group, m.satin, [-0.35, 2.55 + i * 0.041, -0.733], [0.35, 2.55 + i * 0.041, -0.733], 0.007);
  }
}

function installRoof(group, m) {
  const section = smoothSection([
    [1.18, 3.33, -0.67], [1.25, 3.42, -0.52], [1.24, 3.46, -0.15],
    [1.23, 3.47, 0.48], [1.22, 3.45, 1.04], [1.18, 3.36, 1.42], [1.125, 3.25, 1.65]
  ]);
  grid(group, m.paint, 22, 32, (v, u) => {
    const edge = section.getPoint(v);
    const a = 2 * u - 1;
    const x = a * edge.x;
    const dome = (0.251 - 0.075 * v * v) * (1 - a * a);
    const z = edge.z + 0.061 * (1 - a * a) * Math.pow(v, 4);
    return [x, edge.y + dome - 0.028 * Math.pow(Math.abs(a), 8), z];
  });
  for (const s of [-1, 1]) {
    const lip = [];
    for (let i = 0; i <= 12; i += 1) {
      const p = section.getPoint(i / 12);
      lip.push([s * p.x, p.y - 0.018, p.z]);
    }
    trim(group, m.paint, lip, 0.029);
    trim(group, m.darkPaint, lip.map(([x, y, z]) => [x * 0.995, y - 0.036, z]), 0.009);
  }
  trim(group, m.paint, [[-1.17, 3.30, -0.67], [-0.70, 3.51, -0.69], [0, 3.55, -0.69], [0.70, 3.51, -0.69], [1.17, 3.30, -0.67]], 0.035);
  for (const x of [-0.76, -0.37, 0, 0.37, 0.76]) {
    const y = 3.446 - 0.133 * x * x;
    const z = 1.584 - 0.038 * x * x;
    extrude(group, m.shell, rectangle(0.123, 0.058, 0.027), 0.038, 0.013, x, y, z);
    extrude(group, m.amber, rectangle(0.094, 0.027, 0.013), 0.014, 0.006, x, y, z + 0.044);
  }
}

function installFrontFrame(group, m) {
  for (const s of [-1, 1]) {
    const pillar = [[s * 1.12, 2.31, 1.96], [s * 1.118, 2.51, 1.846],
      [s * 1.107, 2.85, 1.665], [s * 1.106, 3.12, 1.505], [s * 1.121, 3.267, 1.45]];
    trim(group, m.paint, pillar, 0.064);
    trim(group, m.gasket, pillar.map(([x, y, z]) => [x * 0.959, y, z + 0.019]), 0.017);
    trim(group, m.dashTop, pillar.map(([x, y, z]) => [x * 0.966, y, z - 0.047]), 0.056);
    const corner = [[s * 1.114, 2.31, 1.964], [s * 1.175, 2.29, 1.82], [s * 1.209, 2.27, 1.65]];
    trim(group, m.paint, corner, 0.051);
  }
  for (const y of [2.335, 3.284]) {
    const points = [];
    for (let i = 0; i <= 10; i += 1) {
      const x = -1.12 + i * 0.224;
      points.push([x, y + 0.038 * (1 - x * x), visorZ(y, x)]);
    }
    trim(group, m.gasket, points, 0.035);
    trim(group, m.paint, points.map(([x, h, z]) => [x, h + (y < 3 ? -0.061 : 0.056), z - 0.002]), 0.056);
  }
  grid(group, m.paint, 8, 30, (v, u) => {
    const x = 2.26 * u - 1.13;
    return [x, 2.235 + v * 0.105 + 0.10 * (1 - x * x), 2.052 - 0.08 * x * x - 0.048 * v];
  });
}

function installWindshield(group, m) {
  grid(group, m.windshield, 16, 36, (v, u) => {
    const x = (u * 2 - 1) * (1.11 - 0.014 * Math.sin(v * PI));
    const y = 2.325 + 0.949 * v + 0.028 * (1 - x * x);
    return [x, y, visorZ(y, x) + 0.014];
  }, true);
  for (const s of [-1, 1]) {
    const points = [];
    for (let i = 0; i <= 9; i += 1) {
      const y = 2.346 + 0.104 * i;
      const x = s * (1.097 - Math.sin(i / 9 * PI) * 0.016);
      points.push([x, y, visorZ(y, x) + 0.019]);
    }
    trim(group, m.gasket, points, 0.014);
  }
}

function installWipers(group, m) {
  for (const s of [-1, 1]) {
    const a = [s * 0.82, 2.373, visorZ(2.373, s * 0.82) + 0.038];
    const b = [s * 0.44, 2.556, visorZ(2.556, s * 0.44) + 0.036];
    const c = [s * 0.16, 2.474, visorZ(2.474, s * 0.16) + 0.025];
    const d = [s * 0.81, 2.617, visorZ(2.617, s * 0.81) + 0.025];
    straightRod(group, m.gasket, a, b, 0.018, 0.012);
    trim(group, m.gasket, [c, b, d], 0.0135);
    straightRod(group, m.satin, [a[0], a[1], a[2] - 0.020], [a[0], a[1], a[2] + 0.016], 0.034);
  }
}

function installDoor(group, m, s) {
  const outline = [
    ['M', 0.69, 1.50], ['Q', 0.60, 1.56, 0.62, 1.68], ['L', 0.63, 2.26],
    ['Q', 0.68, 2.34, 0.78, 2.34], ['L', 1.970, 2.31], ['Q', 2.065, 2.29, 2.08, 2.205],
    ['L', 2.04, 1.74], ['Q', 1.98, 1.61, 1.78, 1.57], ['L', 1.56, 1.49], ['Q', 1.49, 1.46, 1.34, 1.47]
  ];
  extrude(group, m.gasket, outline, 0.046, 0.040, s * 1.154, 0, 0, s);
  extrude(group, m.paint, outline, 0.044, 0.035, s * 1.188, 0, 0, s);
  const lining = [
    ['M', 0.715, 1.546], ['Q', 0.67, 1.62, 0.67, 1.72], ['L', 0.686, 2.244],
    ['Q', 0.717, 2.302, 0.799, 2.298], ['L', 1.941, 2.293], ['Q', 2.02, 2.262, 2.029, 2.208],
    ['L', 1.983, 1.747], ['Q', 1.885, 1.642, 1.693, 1.610], ['L', 1.388, 1.525]
  ];
  extrude(group, m.dash, lining, 0.073, 0.032, s * 1.077, 0, 0, s);
  const armrest = extrude(group, m.leather, rectangle(0.785, 0.111, 0.041), 0.115, 0.025,
    s * 1.017, 2.056, 1.24, s);
  armrest.rotation.x = s * -0.11;
  const pull = [[s * 1.037, 2.139, 0.977], [s * 0.994, 2.170, 1.077],
    [s * 0.994, 2.164, 1.252], [s * 1.043, 2.148, 1.359]];
  trim(group, m.satin, pull, 0.012);
  for (let i = 0; i < 3; i += 1) {
    extrude(group, m.gasket, rectangle(0.039, 0.024, 0.006), 0.012, 0.004,
      s * 0.992, 2.053, 1.412 + i * 0.055, s);
  }
  straightRod(group, m.gasket, [s * 1.067, 1.761, 1.568], [s * 1.026, 1.761, 1.568], 0.115, 0.109, 36);
  for (let i = 0; i < 8; i += 1) {
    const z = 1.485 + 0.024 * i;
    const length = Math.sqrt(0.10 ** 2 - (z - 1.568) ** 2);
    straightRod(group, m.dashTop, [s * 1.024, 1.761 - length, z],
      [s * 1.024, 1.761 + length, z], 0.004);
  }
  extrude(group, m.darkPaint, [
    ['M', 0.64, 1.49], ['L', 1.77, 1.53], ['L', 1.74, 1.416],
    ['Q', 1.65, 1.379, 1.52, 1.383], ['L', 0.64, 1.365]
  ], 0.032, 0.018, s * 1.161, 0, 0, s);
  const seal = [[s * 1.21, 2.31, 2.0], [s * 1.204, 2.64, 1.79], [s * 1.196, 2.98, 1.54],
    [s * 1.185, 3.22, 1.42], [s * 1.196, 3.246, 0.936], [s * 1.21, 3.215, 0.717],
    [s * 1.225, 3.06, 0.661], [s * 1.238, 2.66, 0.65], [s * 1.239, 2.33, 0.675]];
  trim(group, m.paint, seal, 0.049);
  trim(group, m.gasket, seal.map(([x, y, z]) => [x + s * 0.024, y, z]), 0.023);
  trim(group, m.darkPaint, [[s * 1.261, 1.70, 0.83], [s * 1.267, 1.72, 1.37], [s * 1.260, 1.765, 1.85]], 0.009);
  extrude(group, m.gasket, rectangle(0.229, 0.058, 0.023), 0.008, 0.009, s * 1.267, 2.192, 0.885, s);
  extrude(group, m.satin, rectangle(0.178, 0.025, 0.01), 0.012, 0.006, s * 1.284, 2.198, 0.885, s);
  straightRod(group, m.chrome, [s * 1.28, 2.183, 0.758], [s * 1.291, 2.183, 0.758], 0.011);
  extrude(group, m.darkPaint, rectangle(0.096, 0.264, 0.027), 0.018, 0.008, s * 1.213, 1.77, 2.02, s);
}

function installSideGlass(group, m, s) {
  const shape = [
    ['M', 0.699, 2.34], ['L', 0.694, 3.029], ['Q', 0.70, 3.206, 0.82, 3.212],
    ['L', 1.350, 3.217], ['Q', 1.410, 3.202, 1.446, 3.143],
    ['L', 1.962, 2.394], ['Q', 1.994, 2.345, 1.929, 2.339]
  ];
  const pane = extrude(group, m.sideGlass, shape, 0.009, 0.003, s * 1.255, 0, 0, s);
  pane.rotation.z = s * 0.036;
  pane.renderOrder = 2;
  trim(group, m.gasket, [[s * 1.236, 2.34, 1.700], [s * 1.220, 2.70, 1.624], [s * 1.209, 3.029, 1.523]], 0.013);
}

const bonnetProfile = smoothSection([
  [1.068, 2.411, 1.866], [1.090, 2.415, 2.078], [1.075, 2.378, 2.46],
  [1.053, 2.299, 2.88], [1.021, 2.219, 3.26], [0.993, 2.138, 3.61],
  [0.953, 2.071, 3.89], [0.914, 2.044, 4.002]
]);

function bonnetSurface(a, v) {
  const section = bonnetProfile.getPoint(v);
  const edge = Math.abs(a);
  const x = a * (section.x + 0.027 + 0.024 * Math.sin(PI * v));
  const shoulderFalloff = 5 + 8 * v ** 4;
  const y = section.y + 0.012 * Math.exp(-a * a * 11) - 0.072 * a * a - 0.352 * edge ** shoulderFalloff;
  const z = section.z - 0.063 * edge ** 4 * v * v;
  return [x, y, z];
}

function fenderSurface(sign, v, u) {
  const [innerX, innerY, innerZ] = bonnetSurface(sign, v);
  const outerX = sign * 1.306;
  const outerY = innerY - 0.197 + 0.046 * v + 0.022 * Math.sin(v * PI);
  const outerZ = innerZ - 0.072 * v ** 5;
  const contour = 0.035 * Math.sin(u * PI) * Math.sin(PI * v * 0.85);
  return [THREE.MathUtils.lerp(innerX, outerX, u), THREE.MathUtils.lerp(innerY - 0.012, outerY, u) + contour,
    THREE.MathUtils.lerp(innerZ + 0.001, outerZ, u)];
}

function installBonnet(group, m) {
  grid(group, m.paint, 46, 44, (v, u) => bonnetSurface(u * 2 - 1, v));
  for (const sign of [-1, 1]) {
    const fold = [];
    for (let i = 0; i <= 20; i += 1) {
      const [x, y, z] = bonnetSurface(sign, i / 20);
      fold.push([x, y - 0.007, z]);
    }
    trim(group, m.darkPaint, fold, 0.007);
  }
}

function installFender(group, m, sign) {
  const panel = [];
  for (let i = 0; i <= 22; i += 1) {
    const [, y, z] = fenderSurface(sign, i / 22, 1);
    panel.push([i === 0 ? 'M' : 'L', z, y]);
  }
  panel.push(
    ['L', 3.949, 0.974], ['Q', 3.911, 0.902, 3.739, 0.858], ['L', 3.374, 0.718],
    ['C', 3.354, 1.026, 3.077, 1.215, 2.750, 1.215],
    ['C', 2.429, 1.215, 2.158, 1.033, 2.120, 0.724], ['L', 1.857, 0.903],
    ['Q', 1.787, 0.960, 1.820, 1.095], ['L', 1.850, 1.561]
  );
  extrude(group, m.paint, panel, 0.103, 0.021, sign * 1.193, 0, 0, sign);
  grid(group, m.paint, 44, 15, (v, u) => fenderSurface(sign, v, u), sign < 0);
  const arch = [];
  const liner = [];
  for (let i = 0; i <= 24; i += 1) {
    const theta = 0.24 + i * (PI - 0.48) / 24;
    arch.push([sign * 1.309, 0.574 + 0.643 * Math.sin(theta), 2.75 + 0.646 * Math.cos(theta)]);
    liner.push([sign * 1.277, 0.557 + 0.627 * Math.sin(theta), 2.75 + 0.634 * Math.cos(theta)]);
  }
  trim(group, m.darkPaint, arch, 0.016);
  trim(group, m.gasket, liner, 0.020);
  extrude(group, m.gasket, rectangle(0.225, 0.061, 0.021), 0.011, 0.008, sign * 1.310, 1.481, 2.208, sign);
  extrude(group, m.amber, rectangle(0.185, 0.033, 0.013), 0.006, 0.005, sign * 1.325, 1.481, 2.208, sign);
  extrude(group, m.shell, rectangle(0.166, 0.094, 0.027), 0.006, 0.008, sign * 1.309, 0.917, 3.626, sign);
  extrude(group, m.satin, rectangle(0.108, 0.015, 0.004), 0.007, 0.003, sign * 1.323, 0.917, 3.626, sign);
}

function installGrille(group, m) {
  const border = [
    ['M', -0.784, 1.975], ['Q', 0, 2.075, 0.784, 1.975], ['Q', 0.857, 1.961, 0.87, 1.875],
    ['L', 0.72, 0.803], ['Q', 0.707, 0.764, 0.635, 0.757], ['L', -0.635, 0.757],
    ['Q', -0.707, 0.767, -0.72, 0.803], ['L', -0.87, 1.875], ['Q', -0.857, 1.962, -0.784, 1.975]
  ];
  const insert = [
    ['M', -0.689, 1.898], ['Q', 0, 1.977, 0.689, 1.898],
    ['Q', 0.739, 1.890, 0.735, 1.844], ['L', 0.618, 0.866],
    ['Q', 0.608, 0.831, 0.562, 0.828], ['Q', 0, 0.805, -0.562, 0.828],
    ['Q', -0.608, 0.831, -0.618, 0.866], ['L', -0.735, 1.844],
    ['Q', -0.739, 1.890, -0.689, 1.898],
  ];
  extrude(group, m.paint, border, 0.115, 0.020, 0, 0, 3.884, 0, insert);
  extrude(group, m.shell, rectangle(1.35, 0.115, 0.033), 0.12, 0.013, 0, 0.831, 3.898);
  extrude(group, m.lensTrim, border, 0.031, 0.012, 0, 0.002, 3.999, 0, insert).scale.set(0.956, 0.987, 1);
  extrude(group, m.gasket, border, 0.070, 0.007, 0, 0, 3.955, 0, insert).scale.set(0.944, 0.986, 1);
  extrude(group, m.gasket, insert, 0.009, 0.008, 0, 0, 3.889);
  for (let j = 0; j < 22; j += 1) {
    const y = 0.877 + 0.046 * j;
    const maxX = 0.565 + 0.107 * (y - 0.88);
    trim(group, j === 8 || j === 14 ? m.grilleMesh : m.grip, [[-maxX, y, 4.012], [0, y, 4.039], [maxX, y, 4.012]],
      j === 8 || j === 14 ? 0.012 : 0.009);
  }
  const meshGeometry = new THREE.TorusGeometry(0.0227, 0.0028, 5, 6);
  meshGeometry.scale(1, 0.83, 2.3);
  const honeycomb = new THREE.InstancedMesh(meshGeometry, m.grilleMesh, 527);
  const dummy = new THREE.Object3D();
  let index = 0;
  for (let j = 0; j < 20; j += 1) {
    const y = 0.892 + j * 0.051;
    const columns = 23 + (j > 4 ? 2 : 0) + (j > 13 ? 2 : 0);
    for (let i = 0; i < columns; i += 1) {
      const x = (i - (columns - 1) / 2) * 0.047 + (j % 2 ? 0.013 : -0.013);
      dummy.position.set(x, y, 4.029 + 0.021 * (1 - x * x / 0.45));
      dummy.rotation.z = PI / 6;
      dummy.updateMatrix();
      honeycomb.setMatrixAt(index++, dummy.matrix);
    }
  }
  honeycomb.count = index;
  group.add(honeycomb);
  const crown = [['M', -0.128, 1.931], ['L', 0, 1.957], ['L', 0.128, 1.931], ['L', 0.108, 1.814], ['L', 0, 1.767], ['L', -0.108, 1.814]];
  extrude(group, m.lensTrim, crown, 0.018, 0.007, 0, 0.330, 4.087).scale.set(0.78, 0.83, 1);
  extrude(group, m.darkPaint, crown, 0.014, 0.003, 0, 0.581, 4.110).scale.set(0.62, 0.696, 1);
  extrude(group, m.lensTrim, rectangle(0.085, 0.017, 0.007), 0.007, 0.002, 0, 1.881, 4.128);
}

function mirroredFront(path, sign) {
  return path.map(([cmd, ...coordinates]) => [cmd, ...coordinates.map((n, i) => i % 2 ? n : n * sign)]);
}

function wrapFascia(group, distance) {
  for (const mesh of group.children) {
    mesh.updateMatrix();
    mesh.geometry.applyMatrix4(mesh.matrix);
    mesh.position.set(0, 0, 0);
    mesh.rotation.set(0, 0, 0);
    mesh.scale.set(1, 1, 1);
    const { position, normal } = mesh.geometry.attributes;
    for (let i = 0; i < position.count; i += 1) {
      const x = position.getX(i);
      const curve = Math.max(0, (Math.abs(x) - 0.77) / 0.57);
      position.setZ(i, position.getZ(i) - distance * curve ** 2);
      const slope = Math.sign(x) * (2 * distance * curve / 0.57);
      const transformed = V(normal.getX(i) + slope * normal.getZ(i), normal.getY(i), normal.getZ(i)).normalize();
      normal.setXYZ(i, ...transformed);
    }
    mesh.geometry.computeBoundingBox();
    mesh.geometry.computeBoundingSphere();
  }
}

function installHeadlight(group, m, s) {
  const bezel = [
    ['M', 0.759, 1.625], ['Q', 0.910, 1.589, 1.050, 1.532],
    ['L', 1.292, 1.436], ['Q', 1.326, 1.406, 1.319, 1.368], ['L', 1.267, 1.233],
    ['Q', 1.140, 1.217, 1.071, 1.220], ['L', 0.838, 1.233], ['Q', 0.794, 1.263, 0.788, 1.317]
  ];
  extrude(group, m.paint, mirroredFront(bezel, s), 0.100, 0.023, 0, 0, 3.878);
  const gasket = [
    ['M', 0.788, 1.592], ['Q', 0.935, 1.562, 1.061, 1.504],
    ['L', 1.268, 1.418], ['Q', 1.302, 1.388, 1.284, 1.343], ['L', 1.247, 1.263],
    ['Q', 1.142, 1.249, 1.068, 1.254], ['L', 0.860, 1.262], ['Q', 0.830, 1.279, 0.825, 1.319]
  ];
  extrude(group, m.gasket, mirroredFront(gasket, s), 0.033, 0.014, 0, 0, 3.984);
  const lens = [
    ['M', 0.813, 1.570], ['Q', 0.933, 1.542, 1.054, 1.487], ['L', 1.260, 1.403],
    ['Q', 1.277, 1.379, 1.268, 1.352], ['L', 1.235, 1.280],
    ['Q', 1.145, 1.265, 1.074, 1.272], ['L', 0.877, 1.280], ['Q', 0.841, 1.301, 0.840, 1.330]
  ];
  extrude(group, m.shell, mirroredFront(lens, s), 0.028, 0.009, 0, 0, 4.011);
  const signature = [[0.823, 1.546, 4.048], [0.920, 1.522, 4.053], [1.041, 1.476, 4.054], [1.164, 1.428, 4.054],
    [1.245, 1.392, 4.049], [1.248, 1.353, 4.045], [1.219, 1.298, 4.043], [1.120, 1.294, 4.044], [0.928, 1.308, 4.046]];
  trim(group, m.lensTrim, signature.map(([x, y, z]) => [s * x, y, z]), 0.013);
  trim(group, m.led, signature.map(([x, y, z]) => [s * x, y + 0.001, z + 0.009]), 0.0053);
  const x = s * 0.933;
  const y = 1.413;
  place(group, new THREE.TorusGeometry(0.062, 0.008, 11, 32), m.lensTrim, x, y, 4.053);
  straightRod(group, m.gasket, [x, y, 4.031], [x, y, 4.058], 0.058);
  const projector = place(group, new THREE.SphereGeometry(0.044, 24, 12), m.instrument, x, y, 4.058);
  projector.scale.z = 0.21;
  for (let i = 0; i < 9; i += 1) {
    const origin = s * (1.032 + i * 0.016);
    straightRod(group, m.satin, [origin, 1.330, 4.047],
      [origin + s * 0.009, 1.412 - i * 0.005, 4.046], 0.0044);
  }
  straightRod(group, m.amber, [s * 1.225, 1.316, 4.056], [s * 1.245, 1.368, 4.058], 0.006);
  const glass = extrude(group, m.headGlass, mirroredFront(lens, s), 0.009, 0.007, 0, 0, 4.061);
  glass.renderOrder = 2;
  wrapFascia(group, 0.142);
}

function installBumper(group, m) {
  const chin = [
    ['M', -1.247, 1.287], ['Q', -0.958, 1.271, -0.797, 1.043], ['Q', -0.754, 0.938, -0.694, 0.885],
    ['Q', 0, 0.871, 0.694, 0.885], ['Q', 0.754, 0.938, 0.797, 1.043], ['Q', 0.958, 1.271, 1.247, 1.287],
    ['Q', 1.301, 1.239, 1.308, 1.014], ['L', 1.286, 0.666], ['Q', 1.268, 0.576, 1.124, 0.545],
    ['Q', 0, 0.487, -1.124, 0.545], ['Q', -1.268, 0.576, -1.286, 0.666], ['L', -1.308, 0.988],
    ['Q', -1.301, 1.232, -1.247, 1.287]
  ];
  extrude(group, m.paint, chin, 0.172, 0.042, 0, 0, 3.851);
  for (const side of [-1, 1]) {
    const panel = [['M', 0.739, 0.790], ['L', 0.785, 1.445], ['L', 1.253, 1.335],
      ['Q', 1.294, 1.247, 1.274, 1.135], ['L', 1.199, 0.751]];
    extrude(group, m.shell, mirroredFront(panel, side), 0.078, 0.023, 0, 0, 3.874);
  }
  const lower = [
    ['M', -1.267, 0.640], ['Q', 0, 0.547, 1.267, 0.640], ['L', 1.225, 0.504],
    ['Q', 1.171, 0.458, 1.059, 0.453], ['Q', 0, 0.392, -1.059, 0.453], ['Q', -1.171, 0.458, -1.225, 0.504]
  ];
  extrude(group, m.shell, lower, 0.120, 0.039, 0, 0, 3.865);
  const inlet = [
    ['M', -0.746, 0.731], ['L', 0.746, 0.731], ['Q', 0.786, 0.711, 0.751, 0.668],
    ['L', 0.647, 0.575], ['Q', 0, 0.527, -0.647, 0.575], ['L', -0.751, 0.668], ['Q', -0.786, 0.711, -0.746, 0.731]
  ];
  extrude(group, m.gasket, inlet, 0.029, 0.016, 0, 0, 4.064);
  for (let i = 0; i < 3; i += 1) {
    straightRod(group, m.satin, [-0.65 - i * 0.026, 0.593 + i * 0.043, 4.104],
      [0.65 + i * 0.026, 0.593 + i * 0.043, 4.104], 0.007);
  }
  for (const s of [-1, 1]) {
    const fog = [
      ['M', 0.884, 0.840], ['Q', 1.037, 0.914, 1.198, 0.904], ['L', 1.183, 0.732],
      ['Q', 1.102, 0.658, 0.973, 0.655], ['Q', 0.914, 0.718, 0.884, 0.840]
    ];
    extrude(group, m.gasket, mirroredFront(fog, s), 0.014, 0.009, 0, 0, 4.064);
    for (let i = 0; i < 4; i += 1) {
      const x = s * (0.965 + i * 0.041);
      straightRod(group, m.grilleMesh, [x, 0.755, 4.091], [x + s * 0.021, 0.848, 4.091], 0.006);
    }
    straightRod(group, m.lensTrim, [s * 1.19, 0.844, 4.093], [s * 1.152, 0.732, 4.094], 0.008);
    straightRod(group, m.gasket, [s * 0.735, 0.818, 4.056], [s * 0.735, 0.818, 4.081], 0.041);
  }
  wrapFascia(group, 0.165);
}

function installFairing(group, m, s) {
  const side = [
    ['M', -0.648, 1.416], ['L', 1.705, 1.428], ['Q', 1.804, 1.418, 1.811, 1.279],
    ['L', 1.793, 0.947], ['Q', 1.701, 0.706, 1.559, 0.641], ['L', -0.755, 0.617],
    ['Q', -0.906, 0.649, -0.918, 0.761], ['L', -0.855, 1.292], ['Q', -0.813, 1.415, -0.648, 1.416]
  ];
  extrude(group, m.paint, side, 0.155, 0.055, s * 1.05, 0, 0, s);
  trim(group, m.darkPaint, [[s * 1.258, 0.726, -0.786], [s * 1.267, 0.722, -0.143],
    [s * 1.267, 0.727, 0.62], [s * 1.261, 0.736, 1.55]], 0.018);
  const recess = [
    ['M', 0.409, 1.261], ['L', 1.648, 1.268], ['Q', 1.704, 1.253, 1.705, 1.193],
    ['L', 1.671, 0.833], ['Q', 1.628, 0.793, 1.569, 0.789], ['L', 0.637, 0.762],
    ['Q', 0.522, 0.775, 0.492, 0.872]
  ];
  extrude(group, m.gasket, recess, 0.016, 0.025, s * 1.260, 0, 0, s);
  for (const [z, y, length] of [[1.071, 1.142, 1.08], [1.086, 0.901, 0.96]]) {
    extrude(group, m.satin, rectangle(length, 0.054, 0.021), 0.094, 0.011, s * 1.266, y, z, s);
    for (let i = 0; i < 17; i += 1) {
      const zz = z - 0.426 + i * 0.053;
      straightRod(group, m.grip, [s * 1.284, y + 0.033, zz], [s * 1.354, y + 0.033, zz], 0.007);
    }
  }
  extrude(group, m.gasket, rectangle(0.295, 0.168, 0.053), 0.013, 0.016, s * 1.262, 1.16, -0.269, s);
  extrude(group, m.paint, rectangle(0.267, 0.139, 0.045), 0.013, 0.010, s * 1.278, 1.16, -0.269, s);
  straightRod(group, m.chrome, [s * 1.303, 1.16, -0.33], [s * 1.318, 1.16, -0.33], 0.019);
  extrude(group, m.satin, rectangle(0.213, 0.063, 0.025), 0.011, 0.009, s * 1.263, 0.856, -0.586, s);
  extrude(group, m.amber, rectangle(0.167, 0.031, 0.013), 0.009, 0.007, s * 1.282, 0.856, -0.586, s);
}

function installMirror(group, m, s) {
  const mount = [
    ['M', 1.575, 2.37], ['L', 1.938, 2.344], ['Q', 1.997, 2.311, 1.982, 2.258],
    ['L', 1.672, 2.219], ['Q', 1.590, 2.245, 1.575, 2.37]
  ];
  extrude(group, m.gasket, mount, 0.051, 0.023, s * 1.225, 0, 0, s);
  const headX = s > 0 ? 1.712 : -1.79;
  const headZ = s > 0 ? 1.811 : 1.591;
  trim(group, m.shell, [[s * 1.254, 2.347, 1.821], [s * 1.387, 2.377, 1.823],
    [headX - s * 0.048, 2.535, headZ + 0.098], [headX + s * 0.006, 2.581, headZ + 0.077]], 0.038);
  trim(group, m.chrome, [[s * 1.25, 2.319, 1.699], [s * 1.503, 2.309, 1.722],
    [headX - s * 0.014, 2.447, headZ - 0.003]], 0.027);
  const shape = [
    ['M', -0.139, -0.235], ['Q', -0.192, -0.141, -0.17, 0.061], ['L', -0.133, 0.277],
    ['Q', -0.090, 0.330, 0.043, 0.315], ['Q', 0.149, 0.287, 0.159, 0.199],
    ['L', 0.181, -0.147], ['Q', 0.167, -0.251, 0.073, -0.271], ['Q', -0.041, -0.282, -0.139, -0.235]
  ];
  const head = new THREE.Group();
  group.add(head);
  head.position.set(headX, 2.55, headZ);
  head.rotation.set(s > 0 ? -0.11 : -0.17, s > 0 ? 0.45 : -0.62, 0);
  extrude(head, m.shell, shape, 0.114, 0.042);
  extrude(head, m.paint, shape, 0.044, 0.034, 0, 0, 0.075).scale.set(0.887, 0.932, 1);
  const mirrorGlass = extrude(head, m.chrome, shape, 0.009, 0.012, 0, 0, -0.049);
  mirrorGlass.scale.set(0.83, 0.90, 1);
  mirrorGlass.userData.cabMirror = s;
  mirrorGlass.userData.preserveMesh = true;
  straightRod(head, m.gasket, [-0.134, -0.098, -0.061], [0.139, -0.098, -0.061], 0.017);
  trim(head, m.amber, [[-0.098, -0.137, 0.144], [0, -0.147, 0.152], [0.108, -0.121, 0.145]], 0.012);
}

function installClearanceAndAntennas(group, m) {
  for (const s of [-1, 1]) {
    const base = [s * 1.13, 3.40, 0.018];
    straightRod(group, m.gasket, [base[0], 3.37, base[2]], [base[0], 3.48, base[2]], 0.042);
    straightRod(group, m.satin, [base[0], 3.45, base[2]], [s * 1.18, 3.91, -0.054], 0.011, 0.0045);
    extrude(group, m.gasket, rectangle(0.115, 0.054, 0.023), 0.028, 0.009, s * 1.012, 2.87, -0.70);
    extrude(group, m.markerRed, rectangle(0.090, 0.029, 0.012), 0.018, 0.007, s * 1.012, 2.872, -0.712);
  }
}

export function buildCab({ addPart, materials }) {
  const m = makeMaterials(materials);
  fitCabinMaterials(m);
  varyCabSurface(m.paint, 0.20);
  varyCabSurface(m.darkPaint, 0.22);
  varyCabSurface(m.shell, 0.13);
  shadeLaminatedGlass(m.windshield);
  shadeLaminatedGlass(m.sideGlass);
  function part(name, build, start, end, offset, rotation) {
    const piece = new THREE.Group();
    build(piece, m);
    mapCabSurfaces(piece);
    addPart(name, piece, { start, end, offset, rotation });
  }

  part('Cab floor, dashboard and seats', installCockpit, 0.47, 0.67,
    [0.08, 1.98, -1.30], [-0.15, -0.08, 0.08]);
  part('Sleeper rear shell', installSleeper, 0.55, 0.75,
    [0.48, 1.82, -3.33], [0.20, -0.18, -0.14]);
  part('Roof and clearance lamps', installRoof, 0.68, 0.87,
    [-0.60, 2.92, -1.02], [-0.28, 0.19, 0.12]);
  part('Front cowl and windshield surround', installFrontFrame, 0.60, 0.78,
    [0.24, 2.73, -0.82], [-0.35, 0.18, -0.17]);
  part('Curved laminated windshield', installWindshield, 0.74, 0.91,
    [0.68, 3.82, -1.34], [0.23, -0.19, -0.11]);
  part('Wiper linkage', installWipers, 0.83, 0.96,
    [-0.55, 4.40, -0.65], [-0.22, 0.18, 0.35]);

  for (const s of [-1, 1]) {
    const side = s > 0 ? 'Right' : 'Left';
    part(side + ' cab door', (group) => installDoor(group, m, s), 0.68, 0.85,
      [s * 2.58, s > 0 ? 1.61 : 2.59, -1.81], [0.16, s * -0.55, s * 0.14]);
    part(side + ' door window', (group) => installSideGlass(group, m, s), 0.74, 0.91,
      [s * 2.07, s > 0 ? 3.10 : 3.51, -1.47], [0.21, s * -0.37, s * 0.17]);
    part(side + ' fender and arch liner', (group) => installFender(group, m, s), 0.65, 0.82,
      [s * 2.54, s > 0 ? 1.25 : 1.95, 0.05], [0.12, s * -0.31, s * 0.22]);
    part(side + ' projector headlight', (group) => installHeadlight(group, m, s), 0.76, 0.92,
      [s > 0 ? 1.98 : -2.23, s > 0 ? 1.27 : 2.09, s > 0 ? 1.13 : 1.55], [0.14, s * 0.45, s * -0.21]);
    part(side + ' fairing and running boards', (group) => installFairing(group, m, s), 0.59, 0.82,
      [s * 2.54, s > 0 ? 0.83 : 1.14, -1.13], [0.02, s * 0.13, s * 0.28]);
    part(side + ' exterior mirror', (group) => installMirror(group, m, s), 0.82, 0.96,
      [s * 2.65, s > 0 ? 3.02 : 3.38, -0.48], [0.33, s * 0.25, s * -0.23]);
  }

  part('Sculpted hood', installBonnet, 0.66, 0.86,
    [-0.18, 3.28, 0.86], [-0.26, 0.11, 0.10]);
  part('Radiator grille, frame and mesh', installGrille, 0.73, 0.88,
    [0.18, 0.8, 2.15], [-0.25, -0.29, 0.08]);
  part('Front bumper and fog lamps', installBumper, 0.77, 0.93,
    [0.10, 0.0, 2.41], [0.16, 0.30, 0.08]);
  part('Antennae and rear clearance lamps', installClearanceAndAntennas, 0.83, 0.97,
    [-0.18, 3.10, -2.62], [0.10, -0.37, 0.25]);
}
