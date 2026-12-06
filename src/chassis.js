import * as THREE from 'three';

const axleHeight = 0.56;
const axleStations = [2.75, -1.65, -3.08];
const tau = Math.PI * 2;

function finish(group) {
  const batches = new Map();
  const normalMatrix = new THREE.Matrix3();
  const position = new THREE.Vector3();
  const normal = new THREE.Vector3();
  group.updateMatrixWorld(true);
  group.traverse((mesh) => {
    if (!mesh.isMesh) return;
    const attribute = mesh.geometry.attributes;
    const index = mesh.geometry.index;
    const batch = batches.get(mesh.material) ?? { position: [], normal: [], uv: [], index: [] };
    batches.set(mesh.material, batch);
    normalMatrix.getNormalMatrix(mesh.matrixWorld);
    const first = batch.position.length / 3;
    for (let i = 0; i < attribute.position.count; i += 1) {
      position.fromBufferAttribute(attribute.position, i).applyMatrix4(mesh.matrixWorld);
      normal.fromBufferAttribute(attribute.normal, i).applyNormalMatrix(normalMatrix);
      batch.position.push(position.x, position.y, position.z);
      batch.normal.push(normal.x, normal.y, normal.z);
      batch.uv.push(attribute.uv?.getX(i) ?? 0, attribute.uv?.getY(i) ?? 0);
      if (!index) batch.index.push(first + i);
    }
    if (index) {
      for (let i = 0; i < index.count; i += 1) batch.index.push(first + index.getX(i));
    }
  });

  const result = new THREE.Group();
  for (const [material, batch] of batches) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(batch.position, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(batch.normal, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(batch.uv, 2));
    geometry.setIndex(batch.index);
    geometry.computeBoundingSphere();
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    result.add(mesh);
  }
  return result;
}

function mesh(group, material, geometry, x = 0, y = 0, z = 0) {
  const item = new THREE.Mesh(geometry, material);
  item.position.set(x, y, z);
  group.add(item);
  return item;
}

function box(group, material, size, center) {
  return mesh(group, material, new THREE.BoxGeometry(...size), ...center);
}

function cylinder(group, material, radius, endRadius, start, end, segments = 20) {
  const first = new THREE.Vector3(...start);
  const last = new THREE.Vector3(...end);
  const axis = last.clone().sub(first);
  const center = first.addScaledVector(axis, 0.5);
  const item = mesh(group, material, new THREE.CylinderGeometry(endRadius, radius, axis.length(), segments), ...center);
  item.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), axis.normalize());
  return item;
}

function loftX(group, material, points, segments = 64) {
  const geometry = new THREE.LatheGeometry(points.map(([x, radius]) => new THREE.Vector2(radius, x)), segments);
  geometry.rotateZ(-Math.PI / 2);
  return mesh(group, material, geometry);
}

function pipe(group, material, points, radius, segments = 24, sides = 8) {
  const path = new THREE.CatmullRomCurve3(points.map((point) => new THREE.Vector3(...point)));
  return mesh(group, material, new THREE.TubeGeometry(path, segments, radius, sides));
}

function bolt(group, material, x, y, z, direction, radius = 0.021, length = 0.02) {
  const end = [x + direction[0] * length, y + direction[1] * length, z + direction[2] * length];
  cylinder(group, material, radius, radius, [x, y, z], end, 6);
}

function revolvedRing(group, material, x, radius, width, segments = 48) {
  return loftX(group, material, [
    [x - width, radius - width], [x - width, radius], [x, radius + width * 0.45],
    [x + width, radius], [x + width, radius - width], [x - width, radius - width],
  ], segments);
}

function chamferOutline(points) {
  const shape = new THREE.Shape();
  shape.moveTo(...points[0]);
  points.slice(1).forEach((point) => shape.lineTo(...point));
  shape.closePath();
  return shape;
}

function body(group, shape, material, depth, bevel, center, curveSegments = 8, bevelSegments = 2) {
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel * 0.8,
    bevelSegments,
    curveSegments,
  });
  return mesh(group, material, geometry, ...center);
}

function rail(materials, side) {
  const group = new THREE.Group();
  const web = chamferOutline([
    [-4.13, -0.13], [-4.13, 0.12], [0.63, 0.12], [1.31, 0.102], [2.11, 0.125],
    [3.49, 0.123], [3.78, 0.065], [3.78, -0.056], [3.53, -0.108], [2.1, -0.114],
    [1.34, -0.155], [0.57, -0.144], [-3.96, -0.144],
  ]);
  for (const z of [-3.98, -3.71, -3.53, -3.18, -2.67, -2.16, -1.94, -1.32, -1.07, -0.58, -0.21, 0.25, 0.59, 1.01, 1.56, 1.92, 2.19, 3.08, 3.42, 3.59]) {
    const hole = new THREE.Path();
    hole.absarc(z, 0.029, z === -2.16 || z === 1.56 ? 0.036 : 0.018, 0, tau, true);
    web.holes.push(hole);
  }
  body(group, web, materials.frame, 0.035, 0.007, [side * 0.51 + 0.018, 0, 0]).rotation.y = -Math.PI / 2;
  for (const [start, end, y] of [[-4.1, .6, .125], [.6, 2.05, .11], [2.05, 3.57, .127], [-4.09, .62, -.14], [.62, 1.92, -.151], [1.92, 3.55, -.116]]) {
    const flange = chamferOutline([[start, 0], [end, 0], [end, .095], [end - .06, .13], [start + .06, .13], [start, .10]]);
    const flangeMesh = body(group, flange, materials.frame, .023, .006, [side * .508, y + side * .0115, 0]);
    // The shared Z axis keeps both lips continuous along the rail.
    const matrix = new THREE.Matrix4().makeBasis(
      new THREE.Vector3(0, 0, 1),
      new THREE.Vector3(-side, 0, 0),
      new THREE.Vector3(0, -side, 0),
    );
    flangeMesh.quaternion.setFromRotationMatrix(matrix);
  }

  for (const z of [-3.76, -3.04, -2.95, -2.11, -1.95, -1.25, -.66, -.58, .13, .32, .71, 1.05, 1.65, 1.78, 2.35, 2.46, 2.98, 3.39]) {
    for (const y of [-.073, .067]) bolt(group, materials.blackSteel, side * .535, y, z, [side, 0, 0], .016, .013);
  }
  return finish(group);
}

const crossmemberStations = [
  [-3.97, .23], [-3.46, .11], [-2.25, .115], [-1.1, .13], [-.38, .13],
  [.51, .15], [1.48, .16], [2.35, .135], [3.44, .16],
];

function crossmember(materials, depth, rear) {
  const group = new THREE.Group();
  const profile = chamferOutline([[-.51, -.078], [-.51, .075], [-.37, .075], [-.28, .037], [.28, .037], [.37, .075], [.51, .075], [.51, -.078], [.37, -.078], [.30, -.039], [-.30, -.039], [-.38, -.078]]);
  body(group, profile, materials.frame, depth, .008, [0, 0, -depth / 2]);
  box(group, materials.blackSteel, [1.014, .027, depth + .03], [0, .047, 0]);
  for (const side of [-1, 1]) {
    box(group, materials.blackSteel, [.064, .17, .24], [side * .471, -.002, 0]);
    for (const dz of [-.074, .074]) {
      bolt(group, materials.brightMetal, side * .452, .068, dz, [0, 1, 0], .015, .017);
    }
    if (rear) {
      const z = -.129;
      const center = side * .359;
      const bezel = chamferOutline([[-.146, -.029], [-.125, -.053], [.125, -.053], [.146, -.029],
        [.146, .03], [.122, .051], [-.122, .051], [-.146, .03]]);
      body(group, bezel, materials.blackSteel, .042, .007, [center, -.024, z - .041], 4, 1);
      for (const [offset, reverse] of [[-.087, false], [0, true], [.087, false]]) {
        const x = center + side * offset;
        cylinder(group, materials.brushedSteel, .034, .036, [x, -.025, z - .047], [x, -.025, z - .034], 32);
        cylinder(group, reverse ? materials.reverseLens : materials.darkRed, .028, .027,
          [x, -.025, z - .0558], [x, -.025, z - .0467], 32);
        for (let index = 0; index < 7; index += 1) {
          const angle = index * tau / 7;
          const opticX = x + Math.cos(angle) * .016;
          const opticY = -.025 + Math.sin(angle) * .016;
          cylinder(group, reverse ? materials.reverseLens : materials.tailOptic, .0038, .0028,
            [opticX, opticY, z - .0571], [opticX, opticY, z - .0551], 8);
        }
      }
      for (const offset of [-.127, .127]) {
        bolt(group, materials.brightMetal, center + offset, .011, z - .041, [0, 0, -1], .008, .007);
      }
    }
  }
  return finish(group);
}

function rearAirLoom(materials) {
  const group = new THREE.Group();
  for (const [index, color] of [materials.hoseRed, materials.hoseBlue, materials.rubber].entries()) {
    const shift = index * .023;
    pipe(group, color, [
      [.055 + shift, .057, .405], [.122 + shift, .073, .092], [.368 + shift, .033, -.239],
      [.388 + shift, -.01, -.887], [.364 + shift, -.033, -1.789], [.392 + shift, -.053, -2.75],
      [.370 + shift, -.061, -3.22],
    ], .0075, 60);
    cylinder(group, materials.brass, .012, .012, [.055 + shift, .057, .407], [.055 + shift, .057, .459], 10);
    bolt(group, materials.brushedSteel, .370 + shift, -.061, -3.22, [0, 0, -1], .013, .021);
  }

  for (const z of [-.23, -.72, -1.07, -1.77, -2.46, -2.92]) {
    box(group, materials.blackSteel, [.073, .034, .057], [.407, -.025, z]);
    bolt(group, materials.brightMetal, .425, .007, z, [0, 1, 0], .009, .013);
  }
  pipe(group, materials.rubber, [[.379, -.031, -2.2], [.249, -.17, -2.431], [.014, -.163, -2.405],
    [-.302, -.143, -2.407], [-.371, -.195, -2.606], [-.452, -.312, -2.689]], .010, 28);
  pipe(group, materials.rubber, [[.383, -.02, -1.107], [.259, -.151, -1.226], [-.296, -.125, -1.247],
    [-.399, -.163, -1.274], [-.47, -.298, -1.28]], .010, 28);
  for (const z of [-2.689, -1.28]) {
    cylinder(group, materials.brass, .019, .017, [-.452, -.305, z], [-.482, -.32, z], 10);
  }
  return finish(group);
}

function cabMounts(materials) {
  const group = new THREE.Group();
  for (const x of [-.51, .51]) {
    for (const z of [-.36, 1.39]) {
      box(group, materials.frame, [.192, .038, .28], [x, 1.074, z]);
      cylinder(group, materials.brushedSteel, .105, .095, [x, 1.083, z], [x, 1.123, z], 32);
      cylinder(group, materials.rubber, .094, .086, [x, 1.122, z], [x, 1.233, z], 32);
      cylinder(group, materials.blackSteel, .086, .106, [x, 1.231, z], [x, 1.272, z], 32);
      box(group, materials.frame, [.210, .024, .247], [x, 1.271, z]);
      for (const dz of [-.097, .097]) {
        bolt(group, materials.brightMetal, x, 1.096, z + dz, [0, 1, 0], .014);
      }
    }
    const towArm = chamferOutline([[3.56, .819], [3.56, 1.04], [3.7, 1.024], [3.985, .972], [3.978, .831], [3.88, .822]]);
    body(group, towArm, materials.frame, .111, .012, [x + .055, 0, 0]).rotation.y = -Math.PI / 2;
    for (const z of [3.64, 3.75, 3.894]) {
      bolt(group, materials.blackSteel, x + .056, .924, z, [1, 0, 0], .018);
      bolt(group, materials.blackSteel, x - .056, .924, z, [-1, 0, 0], .018);
    }
  }
  return finish(group);
}

function tireTread(radius, width, traction) {
  const geometry = new THREE.BufferGeometry();
  const positions = [];
  const uvs = [];
  const indices = [];
  const channels = [-.5, -.322, -.116, .116, .322, .5];
  const pitches = [.89, 1.13, .96, 1.04, .93, 1.09, .87, 1.02, 1.11, .94, 1.08];
  const count = 52;
  const crown = (x) => radius - .0137 * (Math.abs(x / (width * .5)) ** 2.6);
  const grooveWave = (edge, angle) => {
    const wavelength = traction ? 26 : 21;
    return Math.sin(angle * wavelength + edge * .64) * (traction ? .0028 : .0011)
      + Math.sin(angle * wavelength * 2 - edge * .57) * (traction ? .0008 : .00035);
  };

  function ribPatch(lane, start, end, count, capped) {
    const left = lane;
    const right = lane + 1;
    const first = positions.length / 3;
    const steps = 7;
    for (let step = 0; step <= count; step += 1) {
      const theta = THREE.MathUtils.lerp(start, end, step / count);
      const wall = (traction ? .0059 : .0049) * (lane === 2 ? .88 : 1);
      const a = channels[left] * width + (left === 0 ? 0 : wall * .5 + grooveWave(left, theta));
      const b = channels[right] * width - (right === 5 ? 0 : wall * .5 - grooveWave(right, theta));
      const bevel = traction ? .0024 : .0018;
      const depth = traction ? -.0155 : -.012;
      const fillet = traction ? -.0014 : -.0010;
      const shape = [[a - .0013, depth], [a, fillet - .0021], [a + bevel, fillet],
        [(a + b) * .5, 0], [b - bevel, fillet], [b, fillet - .0021], [b + .0013, depth]];
      const handed = lane === 2 ? 0 : lane < 2 ? -1 : 1;
      const lateralGap = traction ? handed * .023 : handed * .0095;
      const endBevel = capped ? Math.min(.0034, (end - start) * .08) : 0;
      for (let column = 0; column < steps; column += 1) {
        const [x, offset] = shape[column];
        const across = (x - a) / (b - a) - .5;
        const xAngle = theta + lateralGap * across + Math.sin(Math.PI * (across + .5)) * lateralGap * .17;
        const blockSlope = step === 0 || step === count ? endBevel : 0;
        const rho = crown(x) + offset - blockSlope;
        positions.push(x, Math.cos(xAngle) * rho, Math.sin(xAngle) * rho);
        uvs.push(x / width + .5, xAngle / tau);
        if (step === count || column === steps - 1) continue;
        const startIndex = first + step * steps + column;
        indices.push(startIndex, startIndex + steps, startIndex + 1,
          startIndex + 1, startIndex + steps, startIndex + steps + 1);
      }
    }
    if (capped) {
      const last = first + count * steps;
      for (let i = 1; i < steps - 1; i += 1) {
        indices.push(first, first + i, first + i + 1, last, last + i + 1, last + i);
      }
    }
  }

  for (let lane = 0; lane < channels.length - 1; lane += 1) {
    if (!traction) {
      ribPatch(lane, 0, tau, 138, false);
      continue;
    }
    let start = (lane % 2 ? .54 : .04) * tau / count;
    const shiftedTotal = Array.from({ length: count }, (_, i) => pitches[(i + lane * 3) % pitches.length])
      .reduce((sum, length) => sum + length, 0);
    for (let index = 0; index < count; index += 1) {
      const pitch = pitches[(index + lane * 3) % pitches.length];
      const span = pitch * tau / shiftedTotal;
      const gap = .015 + (lane === 0 || lane === 4 ? .006 : 0);
      ribPatch(lane, start + gap * .5, start + span - gap * .5, 3, true);
      start += span;
    }
  }

  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function sidewallMaterial(rubber, traction) {
  const material = rubber.clone();
  if (typeof document === 'undefined') return material;
  const canvas = document.createElement('canvas');
  const size = 1024;
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext('2d');
  if (!context) return material;
  const center = size * .5;

  function stamp(text, radius, angle, fontSize, weight, height) {
    context.font = `${weight} ${fontSize}px Arial, sans-serif`;
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillStyle = `rgb(${height}, ${height}, ${height})`;
    const advances = [...text].map(character => context.measureText(character).width + fontSize * .095);
    const width = advances.reduce((sum, advance) => sum + advance, 0);
    let cursor = angle - width / radius * .5;
    [...text].forEach((character, index) => {
      const advance = advances[index] / radius;
      const azimuth = cursor + advance * .5;
      context.save();
      context.translate(center + Math.cos(azimuth) * radius, center + Math.sin(azimuth) * radius);
      context.rotate(azimuth + Math.PI / 2);
      context.fillText(character, 0, 0);
      context.restore();
      cursor += advance;
    });
  }

  context.fillStyle = 'rgb(116,116,116)';
  context.fillRect(0, 0, size, size);
  stamp('TUBELESS RADIAL', 390, -Math.PI / 2, 31, 700, 171);
  stamp('STEEL BELTED', 364, -Math.PI / 2, 14, 700, 151);
  stamp('REGROOVABLE', 393, Math.PI * .50, 26, 700, 163);
  stamp(traction ? 'DRIVE  ·  M+S  ·  22.5' : 'STEER  ·  22.5', 391, -.17, 19, 700, 163);
  stamp('MOUNT ON 22.5 IN RIM', 361, Math.PI * .84, 13, 600, 151);
  stamp('TREAD WEAR INDICATOR', 408, Math.PI * 1.14, 12, 700, 151);

  for (let index = 0; index < 6; index += 1) {
    const angle = index * tau / 6 + .30;
    context.save();
    context.translate(center + Math.cos(angle) * 424, center + Math.sin(angle) * 424);
    context.rotate(angle);
    context.fillStyle = 'rgb(153,153,153)';
    context.beginPath();
    context.moveTo(8, 0);
    context.lineTo(-4, -4);
    context.lineTo(-4, 4);
    context.closePath();
    context.fill();
    context.restore();
  }

  const pixels = context.getImageData(0, 0, size, size);
  let seed = traction ? 132587 : 750034;
  for (let index = 0; index < pixels.data.length; index += 4) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const height = pixels.data[index];
    const grain = ((seed >>> 24) - 128) / 128;
    const x = index / 4 % size - center;
    const y = Math.floor(index / 4 / size) - center;
    const radius = Math.hypot(x, y);
    const angle = Math.atan2(y, x);
    const clouds = Math.cos(x * .028 - Math.sin(y * .035)) * Math.sin(y * .040 + Math.sin(x * .025));
    const roadFilm = Math.max(0, (.30 + .31 * Math.sin(angle * 3.0 + 3.4) + .21 * clouds)
      * THREE.MathUtils.smoothstep(radius, 335, 492));
    pixels.data[index] = height + grain * 3 + clouds * 2.2;
    pixels.data[index + 1] = 224 + grain * 6 - (height - 116) * .22 + roadFilm * 17;
    pixels.data[index + 2] = 12 + 215 * roadFilm;
  }
  context.putImageData(pixels, 0, 0);
  const surface = new THREE.CanvasTexture(canvas);
  surface.anisotropy = 4;
  material.bumpMap = surface;
  material.bumpScale = .013;
  material.roughnessMap = surface;
  material.roughness = .84;
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `
      #include <map_fragment>
      vec3 sidewallSurface = texture2D(bumpMap, vBumpMapUv).rgb;
      float sidewallRelief = smoothstep(0.49, 0.67, sidewallSurface.r);
      float sidewallDust = max(0.0, sidewallSurface.b - 0.047);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.077, .068, .056), sidewallDust * .45);
      diffuseColor.rgb *= 1.0 + 0.21 * sidewallRelief;
    `);
  };
  return material;
}

function tire(materials, width, traction) {
  const group = new THREE.Group();
  const h = width / 2;
  const crest = .559;
  const carcass = loftX(group, traction ? materials.driveSidewall : materials.steerSidewall, [
    [-h * .72, .287], [-h * .94, .301], [-h, .316], [-h * 1.04, .375],
    [-h * 1.035, .453], [-h * 1.02, .487], [-h * .94, .516], [-h * .78, .539],
    [-h * .69, .541], [-h * .48, .544], [0, .545], [h * .48, .544], [h * .69, .541],
    [h * .78, .539], [h * .94, .516], [h * 1.02, .487], [h * 1.035, .453],
    [h * 1.04, .375], [h, .316], [h * .94, .301], [h * .72, .287],
    [-h * .72, .287],
  ], 80);
  const { position, uv } = carcass.geometry.attributes;
  for (let i = 0; i < position.count; i += 1) {
    const face = Math.sign(position.getX(i));
    uv.setXY(i, .5 - face * position.getZ(i) / 1.12, .5 + position.getY(i) / 1.12);
  }
  mesh(group, traction ? materials.driveTread : materials.steerTread, tireTread(crest, width * .79, traction));
  for (const side of [-1, 1]) {
    for (const [radius, axial, thickness] of [[.314, 1.001, .0018], [.332, 1.016, .0012],
      [.351, 1.029, .0015], [.452, 1.038, .0013], [.479, 1.025, .0018]]) {
      revolvedRing(group, materials.rubberEdge, side * h * axial, radius, thickness);
    }
  }
  return finish(group);
}

function rim(materials, rear, inner = false) {
  const group = new THREE.Group();
  const h = rear ? .127 : .153;
  const face = inner ? .073 : rear ? -.025 : .073;
  const lipRadius = .316;
  const bowl = inner ? materials.blackSteel : materials.wheelAlloy;
  const plate = inner ? materials.frame : materials.wheelFace;
  loftX(group, bowl, [
    [-h - .011, .281], [-h - .011, .300], [-h - .004, .313], [-h + .009, lipRadius],
    [-h + .028, .308], [-h + .037, .285], [-h + .057, .277], [h - .071, .277],
    [h - .036, .289], [h - .017, .307], [h - .004, .315], [h + .009, .313],
    [h + .013, .303], [h + .007, .294], [h - .015, .291], [h - .039, .265],
    [face - .020, .258], [face - .021, .24], [-h + .035, .248], [-h + .026, .277],
    [-h - .011, .281],
  ], 80);
  revolvedRing(group, plate, h + .010, .305, .0026);
  revolvedRing(group, plate, -h - .008, .294, .0024);
  const disk = new THREE.Shape();
  disk.absarc(0, 0, .266, 0, tau);
  for (let i = 0; i < 10; i += 1) {
    const angle = i * tau / 10 + .12;
    const hole = new THREE.Path();
    hole.absellipse(Math.cos(angle) * .210, Math.sin(angle) * .210, .026, .040, 0, tau, true, angle);
    disk.holes.push(hole);
  }
  const discMesh = body(group, disk, plate, .022, .0055, [face + .003, 0, 0], 10, 2);
  discMesh.rotation.y = Math.PI / 2;
  loftX(group, materials.wheelAlloy, [
    [face + .01, .0001], [face + .005, .153], [face + .034, .143], [face + .047, .127],
    [face + .065, .112], [face + .069, .094], [face + .084, .085], [face + .086, .006],
    [face + .01, .0001],
  ], 64);
  revolvedRing(group, materials.blackSteel, face + .061, .089, .005);
  revolvedRing(group, materials.wheelAlloy, face + .078, .074, .004);
  if (!rear) {
    cylinder(group, materials.wheelFace, .045, .047, [face + .082, 0, 0], [face + .093, 0, 0], 36);
    cylinder(group, materials.blackSteel, .024, .026, [face + .094, 0, 0], [face + .096, 0, 0], 32);
    bolt(group, materials.wheelAlloy, face + .097, 0, 0, [1, 0, 0], .013, .008);
  }
  for (let i = 0; i < 10; i += 1) {
    const angle = i * tau / 10;
    const y = Math.cos(angle) * .132;
    const z = Math.sin(angle) * .132;
    cylinder(group, materials.blackSteel, .019, .019, [face + .026, y, z], [face + .029, y, z], 18);
    bolt(group, materials.brightMetal, face + .029, y, z, [1, 0, 0], .015, .023);
  }
  cylinder(group, materials.blackSteel, .009, .008, [h - .033, -.278, .024], [h + .005, -.270, .024], 12);
  cylinder(group, materials.brightMetal, .008, .008, [h + .005, -.270, .024], [h + .017, -.268, .024], 12);
  return finish(group);
}

function frontAxle(materials) {
  const group = new THREE.Group();
  const shape = chamferOutline([
    [-.855, -.079], [-.855, .09], [-.69, .115], [-.51, .038], [-.38, -.041], [.38, -.041],
    [.51, .038], [.69, .115], [.855, .09], [.855, -.079], [.684, -.049], [.526, -.108],
    [.383, -.123], [-.383, -.123], [-.526, -.108], [-.684, -.049],
  ]);
  body(group, shape, materials.frame, .105, .016, [0, 0, -.052]);
  for (const side of [-1, 1]) {
    cylinder(group, materials.frame, .112, .087, [side * .777, -.11, 0], [side * .777, .112, 0], 24);
    cylinder(group, materials.brushedSteel, .052, .052, [side * .779, -.138, 0], [side * .779, .14, 0]);
    cylinder(group, materials.frame, .092, .074, [side * .80, 0, 0], [side * 1.135, 0, 0]);
    bolt(group, materials.brightMetal, side * .78, .109, 0, [0, 1, 0], .036, .039);
    cylinder(group, materials.frame, .033, .034, [side * .759, -.016, -.213], [side * .78, -.008, -.025]);
    cylinder(group, materials.blackSteel, .044, .042, [side * .759, -.052, -.212], [side * .759, .033, -.212]);
    bolt(group, materials.brightMetal, side * .76, .034, -.212, [0, 1, 0], .023, .021);
  }
  cylinder(group, materials.blackSteel, .026, .026, [-.759, -.007, -.21], [.759, -.007, -.21]);
  return finish(group);
}

function driveAxle(materials, forward) {
  const group = new THREE.Group();
  loftX(group, materials.axleIron, [
    [-1.14, .001], [-1.14, .076], [-.84, .089], [-.66, .073], [-.42, .067], [-.29, .075],
    [-.23, .146], [-.16, .20], [-.04, .213], [.13, .195], [.215, .156],
    [.28, .091], [.39, .073], [.68, .074], [.84, .087], [1.14, .068], [1.14, .001],
  ], 48);
  cylinder(group, materials.frame, .147, .158, [0, 0, -.134], [0, 0, .105], 32);
  cylinder(group, materials.blackSteel, .095, .129, [0, 0, .22], [0, 0, .098], 32);
  cylinder(group, materials.brushedSteel, .084, .084, [0, 0, .202], [0, 0, .239], 32);
  if (forward) {
    cylinder(group, materials.axleIron, .109, .067, [0, .015, -.16], [0, .015, -.22]);
    cylinder(group, materials.brushedSteel, .064, .064, [0, .015, -.215], [0, .015, -.245]);
  } else {
    const cover = loftX(group, materials.axleIron, [
      [-.166, 0], [-.167, .041], [-.164, .073], [-.155, .112], [-.140, .139],
      [-.128, .154], [-.105, .156], [-.095, .142], [-.102, 0],
    ], 56);
    cover.rotation.y = -Math.PI / 2;
    bolt(group, materials.blackSteel, .008, -.041, -.167, [0, 0, -1], .022, .009);
    bolt(group, materials.axleIron, .008, -.041, -.176, [0, 0, -1], .014, .015);
    for (let i = 0; i < 10; i += 1) {
      const angle = i * tau / 10;
      bolt(group, materials.brushedSteel, Math.cos(angle) * .146, Math.sin(angle) * .146,
        -.125, [0, 0, -1], .012, .012);
    }
  }
  for (const side of [-1, 1]) {
    for (const z of [-.052, .041]) {
      const fin = chamferOutline([[side * .19, .115], [side * .29, .081], [side * .50, .055],
        [side * .47, .074], [side * .30, .103], [side * .21, .152]]);
      body(group, fin, materials.axleIron, .020, .004, [0, 0, z], 4, 1);
    }
    for (const x of [.31, .57, .771]) {
      cylinder(group, materials.blackSteel, .093, .093, [side * x, 0, 0], [side * (x + .046), 0, 0]);
    }
    for (const z of [-.068, .068]) {
      bolt(group, materials.brightMetal, side * .498, .075, z, [0, 1, 0], .021, .022);
    }
  }
  for (let i = 0; i < 12; i += 1) {
    const angle = i * tau / 12;
    bolt(group, materials.brushedSteel, Math.cos(angle) * .134, Math.sin(angle) * .134, .113, [0, 0, 1], .014, .019);
  }
  return finish(group);
}

function rotor(materials) {
  const group = new THREE.Group();
  const ring = new THREE.Shape();
  ring.absarc(0, 0, .259, 0, tau);
  const hollow = new THREE.Path();
  hollow.absarc(0, 0, .119, 0, tau, true);
  ring.holes.push(hollow);
  for (let i = 0; i < 18; i += 1) {
    const a = i * tau / 18;
    const vent = new THREE.Path();
    vent.absellipse(Math.cos(a) * .230, Math.sin(a) * .230, .0058, .0085, 0, tau, true, a);
    ring.holes.push(vent);
  }
  for (const x of [-.043, .016]) {
    const plane = body(group, ring, materials.brushedSteel, .017, .002, [x, 0, 0], 5, 1);
    plane.rotation.y = Math.PI / 2;
  }
  for (let i = 0; i < 31; i += 1) {
    const theta = i * tau / 31;
    const vane = box(group, materials.blackSteel, [.04, .101, .007], [0, Math.cos(theta) * .187, Math.sin(theta) * .187]);
    vane.rotation.x = theta + .22;
  }
  loftX(group, materials.blackSteel, [
    [-.051, .064], [-.052, .126], [-.041, .137], [.039, .137], [.056, .106], [.052, .062], [-.051, .064],
  ]);
  for (let i = 0; i < 10; i += 1) {
    const a = i * tau / 10;
    bolt(group, materials.brushedSteel, .043, Math.cos(a) * .104, Math.sin(a) * .104, [1, 0, 0], .0115, .018);
  }
  return finish(group);
}

function caliper(materials) {
  const group = new THREE.Group();
  const shoe = chamferOutline([[-.081, -.052], [-.086, .014], [-.068, .063], [-.022, .089], [.051, .068], [.078, .024], [.076, -.038], [.057, -.058], [.012, -.025], [-.047, -.032]]);
  body(group, shoe, materials.caliper, .085, .012, [-.039, .14, -.17]).rotation.y = Math.PI / 2;
  cylinder(group, materials.frame, .040, .033, [-.074, .19, -.18], [-.145, .19, -.18], 24);
  cylinder(group, materials.brushedSteel, .023, .017, [-.145, .19, -.18], [-.173, .19, -.18], 20);
  for (const z of [-.208, -.136]) {
    bolt(group, materials.brightMetal, .053, .17, z, [1, 0, 0], .014, .018);
  }
  return finish(group);
}

function leafPack(materials) {
  const group = new THREE.Group();
  for (let layer = 0; layer < 6; layer += 1) {
    const length = 1.36 - layer * .137;
    const points = [];
    for (let i = 0; i <= 16; i += 1) {
      const z = (i / 16 - .5) * length;
      const y = .29 * (z / .68) ** 2 - layer * .017;
      points.push([z, y]);
    }
    const shape = chamferOutline([...points, ...points.slice().reverse().map(([z, y]) => [z, y - .013])]);
    body(group, shape, materials.frame, .101, .004, [.05, 0, 0]).rotation.y = -Math.PI / 2;
  }
  for (const [z, y] of [[-.68, .284], [.68, .284]]) {
    cylinder(group, materials.blackSteel, .056, .056, [-.058, y, z], [.058, y, z]);
    cylinder(group, materials.brushedSteel, .021, .021, [-.071, y, z], [.071, y, z]);
    bolt(group, materials.brightMetal, .071, y, z, [1, 0, 0], .021, .016);
    const bracket = chamferOutline([[-.084, -.019], [-.081, .097], [.098, .094], [.097, .057], [.053, -.036], [-.053, -.036]]);
    body(group, bracket, materials.frame, .022, .005, [.076, y, z]).rotation.y = -Math.PI / 2;
  }
  for (const z of [-.101, .101]) {
    const points = [[-.066, -.105, z], [-.073, -.02, z], [-.06, .028, z], [.061, .028, z], [.073, -.02, z], [.068, -.105, z]];
    pipe(group, materials.brightMetal, points, .011, 16);
    bolt(group, materials.brushedSteel, .068, -.088, z, [0, -1, 0], .018, .022);
    bolt(group, materials.brushedSteel, -.068, -.088, z, [0, -1, 0], .018, .022);
  }
  cylinder(group, materials.caliper, .036, .034, [.094, .003, -.11], [.117, .209, -.188]);
  cylinder(group, materials.brightMetal, .020, .020, [.114, .191, -.182], [.131, .367, -.252]);
  return finish(group);
}

function driveSuspension(materials) {
  const group = new THREE.Group();
  const arm = chamferOutline([[-.44, -.032], [-.49, .070], [-.43, .104], [-.13, .082], [.1, .080], [.49, .174], [.579, .138], [.54, .06], [.13, -.021]]);
  body(group, arm, materials.frame, .108, .018, [.054, 0, 0]).rotation.y = -Math.PI / 2;
  const bellowsGeometry = new THREE.LatheGeometry([
    [0, .032], [.121, .031], [.134, .043], [.149, .061], [.151, .081], [.145, .105],
    [.136, .122], [.135, .138], [.146, .151], [.149, .171], [.146, .188], [.129, .202],
    [.116, .209], [0, .209],
  ].map(([x, y]) => new THREE.Vector2(x, y)), 48);
  mesh(group, materials.rubber, bellowsGeometry, 0, 0, -.329);
  cylinder(group, materials.frame, .133, .133, [0, .209, -.329], [0, .236, -.329], 36);
  cylinder(group, materials.brushedSteel, .131, .131, [0, .018, -.329], [0, .032, -.329], 36);
  cylinder(group, materials.blackSteel, .063, .067, [-.088, .128, .501], [.085, .128, .501]);
  bolt(group, materials.brightMetal, .075, .128, .50, [1, 0, 0], .038, .025);
  const collar = chamferOutline([[-.122, -.037], [-.132, .078], [-.08, .113], [.095, .113], [.141, .077], [.128, -.046]]);
  body(group, collar, materials.frame, .066, .009, [.131, .104, .49]).rotation.y = -Math.PI / 2;
  cylinder(group, materials.caliper, .035, .037, [.12, -.019, -.152], [.133, .145, -.055]);
  cylinder(group, materials.brightMetal, .018, .018, [.132, .13, -.065], [.144, .281, .02]);
  pipe(group, materials.rubber, [[0, .218, -.328], [.075, .258, -.373], [.17, .298, -.395], [.11, .304, -.518]], .012);
  return finish(group);
}

function tank(materials) {
  const group = new THREE.Group();
  const tankProfile = [
    [0, -.71], [.105, -.707], [.176, -.689], [.229, -.655], [.268, -.607], [.284, -.55],
    [.284, .55], [.275, .592], [.255, .626], [.226, .653], [.176, .675], [.102, .688], [0, .692],
  ];
  const geom = new THREE.LatheGeometry(tankProfile.map(([r, z]) => new THREE.Vector2(r, z)), 80);
  geom.rotateX(Math.PI / 2);
  mesh(group, materials.tank, geom);
  for (const z of [-.443, .429]) {
    cylinder(group, materials.rubber, .289, .289, [0, 0, z - .040], [0, 0, z + .04], 72);
    const belt = new THREE.LatheGeometry([
      [.289, z - .033], [.295, z - .032], [.300, z - .024], [.300, z + .024],
      [.295, z + .032], [.289, z + .033], [.289, z - .033],
    ].map(([r, axial]) => new THREE.Vector2(r, axial)), 72);
    belt.rotateX(Math.PI / 2);
    mesh(group, materials.brushedSteel, belt);
    const saddle = chamferOutline([[-.456, .448], [-.36, .422], [-.078, .278], [-.072, .232],
      [-.183, .153], [-.229, .198], [-.375, .342], [-.456, .348]]);
    body(group, saddle, materials.frame, .057, .009, [0, 0, z - .026]);
    box(group, materials.blackSteel, [.015, .131, .178], [-.426, .382, z]);
    for (const dz of [-.063, .063]) bolt(group, materials.brightMetal, -.451, .381, z + dz, [-1, 0, 0], .015);
    bolt(group, materials.brushedSteel, .267, -.081, z, [1, 0, 0], .013);
  }
  cylinder(group, materials.frame, .043, .041, [.115, .242, .44], [.132, .295, .44]);
  cylinder(group, materials.brightMetal, .058, .055, [.132, .294, .44], [.14, .324, .44], 24);
  for (let i = 0; i < 20; i += 1) {
    const a = i * tau / 20;
    cylinder(group, materials.blackSteel, .0048, .0048, [.139 + Math.cos(a) * .055, .307, .44 + Math.sin(a) * .055], [.139 + Math.cos(a) * .055, .317, .44 + Math.sin(a) * .055], 8);
  }
  pipe(group, materials.rubber, [[-.19, .155, -.50], [-.22, .221, -.493], [-.19, .245, -.448], [-.115, .27, -.401]], .012);
  cylinder(group, materials.blackSteel, .034, .028, [0, -.277, -.46], [0, -.306, -.46]);
  bolt(group, materials.brass, 0, -.305, -.46, [0, -1, 0], .024, .020);
  return finish(group);
}

function treadPlate(materials, length, width) {
  const group = new THREE.Group();
  const plate = chamferOutline([
    [-width / 2, -length / 2 + .045], [-width / 2 + .037, -length / 2], [width / 2 - .037, -length / 2],
    [width / 2, -length / 2 + .045], [width / 2, length / 2 - .045], [width / 2 - .037, length / 2],
    [-width / 2 + .037, length / 2], [-width / 2, length / 2 - .045],
  ]);
  const rows = Math.floor(length / .05);
  const columns = Math.floor(width / .043);
  for (let j = 0; j < rows; j += 1) {
    for (let i = 0; i < columns - 1; i += 1) {
      const recess = new THREE.Path();
      const u = (i - (columns - 2) / 2 + (j % 2 === 0 ? .215 : -.215)) * .041;
      const v = (j - (rows - 1) / 2) * .048;
      recess.absellipse(u, v, .010, .017, 0, tau, true, .34);
      plate.holes.push(recess);
    }
  }
  body(group, plate, materials.brushedSteel, .018, .0025, [0, -.011, 0], 4, 1).rotation.x = -Math.PI / 2;
  for (const side of [-1, 1]) {
    box(group, materials.frame, [.026, .038, length - .078], [side * (width / 2 - .015), -.035, 0]);
    for (const end of [-1, 1]) bolt(group, materials.brightMetal, side * (width / 2 - .025), .01, end * (length / 2 - .105), [0, 1, 0], .014, .012);
  }
  return finish(group);
}

function coupling(materials) {
  const group = new THREE.Group();
  const top = new THREE.Shape();
  top.moveTo(-.073, -.15);
  top.lineTo(-.235, -.52);
  top.quadraticCurveTo(-.434, -.53, -.514, -.39);
  top.quadraticCurveTo(-.591, -.21, -.562, .013);
  top.quadraticCurveTo(-.518, .353, -.294, .474);
  top.quadraticCurveTo(0, .573, .294, .474);
  top.quadraticCurveTo(.518, .353, .562, .013);
  top.quadraticCurveTo(.591, -.21, .514, -.39);
  top.quadraticCurveTo(.434, -.53, .235, -.52);
  top.lineTo(.073, -.15);
  top.quadraticCurveTo(.124, .024, .058, .098);
  top.quadraticCurveTo(0, .148, -.058, .098);
  top.quadraticCurveTo(-.124, .024, -.073, -.15);
  const plate = body(group, top, materials.coupling, .044, .017, [0, .146, 0]);
  plate.rotation.x = Math.PI / 2;
  for (const side of [-1, 1]) {
    const brace = chamferOutline([[-.29, -.07], [-.24, .019], [-.07, .126], [.085, .126], [.259, .036], [.29, -.07]]);
    body(group, brace, materials.frame, .108, .013, [side * .29 + .054, -.024, .022]).rotation.y = -Math.PI / 2;
    box(group, materials.frame, [.167, .051, 1.033], [side * .408, -.074, .018]);
    cylinder(group, materials.brushedSteel, .053, .053, [side * .324, .076, 0], [side * .449, .076, 0]);
    for (const z of [-.412, -.29, .308, .432]) {
      bolt(group, materials.brightMetal, side * .436, -.051, z, [0, 1, 0], .018, .019);
    }
  }
  pipe(group, materials.brushedSteel, [[.185, .033, -.098], [.344, .047, -.09], [.511, .02, -.123], [.655, .038, -.134]], .015);
  cylinder(group, materials.blackSteel, .026, .024, [.60, .035, -.134], [.682, .035, -.134]);
  return finish(group);
}

function utility(materials) {
  const group = new THREE.Group();
  for (const x of [-.249, .249]) {
    cylinder(group, materials.frame, .128, .128, [x, -.06, -.31], [x, -.06, .29], 40);
    for (const z of [-.20, .183]) {
      cylinder(group, materials.brushedSteel, .132, .132, [x, -.06, z - .019], [x, -.06, z + .019], 40);
    }
    for (const z of [-.319, .3]) {
      cylinder(group, materials.blackSteel, .072, .115, [x, -.06, z + Math.sign(z) * .022], [x, -.06, z], 26);
    }
    pipe(group, materials.rubber, [[x, -.075, .323], [x + .02, -.049, .378], [x + .14, .026, .385], [x + .17, .072, .48]], .011);
  }
  const housing = chamferOutline([[-.30, -.18], [-.32, .10], [-.258, .147], [.258, .147], [.32, .10], [.30, -.18]]);
  body(group, housing, materials.frame, .24, .012, [0, 0, -.56]);
  return finish(group);
}

function quarterFender(materials) {
  const group = new THREE.Group();
  const vertices = [];
  const coords = [];
  const indices = [];
  const segments = 22;
  const columns = 8;
  for (let side = 0; side < 2; side += 1) {
    const base = vertices.length / 3;
    for (let i = 0; i <= segments; i += 1) {
      const u = i / segments;
      const angle = THREE.MathUtils.lerp(.28, 1.49, u);
      for (let j = 0; j <= columns; j += 1) {
        const v = j / columns;
        const radius = .627 + side * .015 - Math.pow(Math.abs(v * 2 - 1), 9) * .014;
        const x = THREE.MathUtils.lerp(-.293, .332, v) - (1 - Math.sin(Math.PI * u)) * v * .033;
        vertices.push(x, radius * Math.sin(angle), radius * Math.cos(angle));
        coords.push(v, u);
        if (i < segments && j < columns) {
          const a = base + i * (columns + 1) + j;
          const b = a + 1;
          const c = a + columns + 1;
          const d = c + 1;
          indices.push(...(side ? [a, b, c, b, d, c] : [a, c, b, b, c, d]));
        }
      }
    }
  }
  const shell = new THREE.BufferGeometry();
  shell.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  shell.setAttribute('uv', new THREE.Float32BufferAttribute(coords, 2));
  shell.setIndex(indices);
  shell.computeVertexNormals();
  mesh(group, materials.splashGuard, shell);
  for (const x of [-.276, .305]) {
    const edge = [];
    for (let i = 0; i <= 14; i += 1) {
      const u = i / 14;
      const angle = THREE.MathUtils.lerp(.29, 1.49, u);
      edge.push([x - (x > 0 ? .022 * (1 - Math.sin(Math.PI * u)) : 0), .634 * Math.sin(angle), .634 * Math.cos(angle)]);
    }
    pipe(group, materials.splashGuard, edge, .009, 26);
  }
  for (const u of [.14, .41, .68, .89]) {
    const angle = THREE.MathUtils.lerp(.28, 1.49, u);
    const y = .647 * Math.sin(angle);
    const z = .647 * Math.cos(angle);
    pipe(group, materials.splashGuard, [[-.246, y, z], [0, y + .0015, z], [.278, y, z]], .006, 8);
  }
  pipe(group, materials.frame, [[-.453, .407, .462], [-.382, .435, .483], [-.200, .397, .527],
    [.073, .363, .551], [.278, .371, .533]], .026, 25);
  box(group, materials.frame, [.038, .135, .174], [-.435, .414, .452]);
  for (const z of [.411, .49]) {
    bolt(group, materials.brightMetal, -.407, .414, z, [1, 0, 0], .014, .012);
  }
  return finish(group);
}

function mudflap(materials) {
  const group = new THREE.Group();
  const flap = chamferOutline([[-.333, -.19], [-.333, .20], [.319, .20], [.319, -.191], [.275, -.23], [-.295, -.23]]);
  body(group, flap, materials.rubber, .022, .012, [0, 0, -.011]);
  box(group, materials.blackSteel, [.67, .05, .039], [0, .194, .006]);
  box(group, materials.brushedSteel, [.59, .035, .022], [-.003, .133, -.024]);
  pipe(group, materials.frame, [[-.449, .456, .045], [-.414, .355, .049], [-.357, .248, .033],
    [-.258, .208, .019], [.028, .207, .019]], .031, 21);
  box(group, materials.blackSteel, [.046, .14, .178], [-.427, .429, .045]);
  for (const z of [-.011, .095]) {
    bolt(group, materials.brushedSteel, -.399, .429, z, [1, 0, 0], .014, .012);
  }
  for (const x of [-.263, -.126, .127, .274]) {
    bolt(group, materials.brightMetal, x, .136, -.038, [0, 0, -1], .011, .010);
  }
  for (let i = 0; i < 12; i += 1) {
    const x = -.276 + i * .049;
    pipe(group, materials.rubberEdge, [[x, -.166, -.021], [x, -.086, -.023], [x, .012, -.023],
      [x, .067, -.016]], .0043, 10, 5);
  }
  const reflector = chamferOutline([[-.14, -.016], [.14, -.016], [.153, -.010], [.153, .01],
    [.14, .016], [-.14, .016], [-.152, .009], [-.152, -.009]]);
  body(group, reflector, materials.tailOptic, .003, .004, [0, -.194, -.030], 4, 1);
  return finish(group);
}

function wornSurface(material, { dust, amount, scale, axial = 0 }) {
  const tint = new THREE.Color(dust);
  const settings = new THREE.Vector3(amount, scale, axial);
  material.onBeforeCompile = (shader) => {
    shader.uniforms.chassisDust = { value: tint };
    shader.uniforms.chassisWear = { value: settings };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vChassisSurface;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvChassisSurface = transformed;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `
      #include <common>
      varying vec3 vChassisSurface;
      uniform vec3 chassisDust;
      uniform vec3 chassisWear;
      float chassisHash(vec3 p) {
        p = fract(p * vec3(.1029, .1043, .0973));
        p += dot(p, p.zyx + 33.33);
        return fract((p.x + p.y) * p.z);
      }
      float chassisField(vec3 p) {
        vec3 i = floor(p);
        vec3 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(mix(chassisHash(i), chassisHash(i + vec3(1,0,0)), f.x),
              mix(chassisHash(i + vec3(0,1,0)), chassisHash(i + vec3(1,1,0)), f.x), f.y),
          mix(mix(chassisHash(i + vec3(0,0,1)), chassisHash(i + vec3(1,0,1)), f.x),
              mix(chassisHash(i + vec3(0,1,1)), chassisHash(i + vec3(1,1,1)), f.x), f.y), f.z);
      }
    `).replace('#include <color_fragment>', `
      #include <color_fragment>
      vec3 chassisPoint = vChassisSurface * chassisWear.y + vec3(21.3, 5.8, 4.1);
      float chassisMottle = chassisField(chassisPoint) * .66 + chassisField(chassisPoint * 3.09) * .34;
      float chassisRadius = length(vChassisSurface.yz);
      float chassisWheel = 1.0 - step(.5, abs(chassisWear.z - 1.0));
      float chassisCoupling = 1.0 - step(.5, abs(chassisWear.z - 2.0));
      float chassisSteer = step(2.5, chassisWear.z);
      float chassisWheelDust = (1.0 - smoothstep(.12, .29, chassisRadius)) * .62
        + smoothstep(.285, .33, chassisRadius) * .28;
      float chassisBottomDust = smoothstep(-.02, .42, -vChassisSurface.y) * .38;
      float chassisSpeckle = chassisField(chassisPoint * 13.7);
      float chassisDeposits = smoothstep(.34, .78, chassisMottle) * .63 + chassisSpeckle * .19;
      float chassisFilm = clamp(chassisWear.x *
        (chassisDeposits + mix(chassisBottomDust, chassisWheelDust, chassisWheel)), 0.0, .83);
      float chassisTooling = (chassisField(vec3(chassisRadius * 488.0, vChassisSurface.y * 10.3,
        vChassisSurface.z * 10.3)) - .5) * 2.0;
      float chassisAzimuth = atan(vChassisSurface.z, vChassisSurface.y) * .15915494;
      float chassisSipePhase = abs(fract(chassisAzimuth * 61.0 + abs(vChassisSurface.x) * 19.0
        + floor((vChassisSurface.x + .16) * 21.0) * .34) - .5);
      float chassisSipe = chassisSteer * (1.0 - smoothstep(.012, .046, chassisSipePhase))
        * smoothstep(.056, .121, abs(vChassisSurface.x));
      float chassisWearArc = sin(length(vChassisSurface.xz) * 111.0 + chassisMottle * 8.0) * .5 + .5;
      float chassisGrease = chassisCoupling * smoothstep(.30, .84, chassisMottle + chassisWearArc * .26);
      diffuseColor.rgb *= 0.88 + chassisMottle * .24 + chassisTooling * chassisWheel * .017 - chassisSipe * .24;
      diffuseColor.rgb = mix(diffuseColor.rgb, chassisDust * (.66 + chassisSpeckle * .64), chassisFilm);
      diffuseColor.rgb *= 1.0 - .23 * chassisGrease;
    `).replace('#include <roughnessmap_fragment>', `
      #include <roughnessmap_fragment>
      roughnessFactor = mix(roughnessFactor + chassisTooling * chassisWheel * .018, .89, chassisFilm * .78);
      roughnessFactor = mix(roughnessFactor, .28, chassisGrease * .64);
    `).replace('#include <metalnessmap_fragment>', `
      #include <metalnessmap_fragment>
      metalnessFactor *= 1.0 - chassisFilm * .64;
    `);
  };
  return material;
}

export function buildChassis({ addPart, materials }) {
  const surface = (color, metalness, roughness) => new THREE.MeshStandardMaterial({ color, metalness, roughness });
  const polish = (shared, color, metalness, roughness, bumpScale) => {
    const material = shared?.clone() ?? surface(color, metalness, roughness);
    material.bumpScale = bumpScale;
    return material;
  };
  const m = {
    frame: wornSurface(surface(0x292a28, .39, .56), { dust: 0x655b50, amount: .34, scale: 6 }),
    blackSteel: wornSurface(surface(0x292a29, .56, .44), { dust: 0x50463d, amount: .28, scale: 9 }),
    axleIron: wornSurface(polish(materials.castMetal, 0x4e4b44, .61, .49, .004),
      { dust: 0x675548, amount: .49, scale: 12 }),
    wheelAlloy: wornSurface(new THREE.MeshPhysicalMaterial({
      color: 0xa5a6a1, metalness: .84, roughness: .391, anisotropy: .31, envMapIntensity: .77,
    }), { dust: 0x635d54, amount: .37, scale: 10, axial: 1 }),
    wheelFace: wornSurface(new THREE.MeshPhysicalMaterial({
      color: 0x8b8d86, metalness: .77, roughness: .433, anisotropy: .21, envMapIntensity: .78,
    }), { dust: 0x69594b, amount: .35, scale: 9, axial: 1 }),
    brightMetal: polish(materials.brightMetal, 0xb9b9b6, .99, .20, .0009),
    brushedSteel: wornSurface(polish(materials.brushedSteel, 0x888984, .86, .35, .0016),
      { dust: 0x665c4f, amount: .14, scale: 12 }),
    rubber: polish(materials.rubber, 0x222224, .02, .81, .0022),
    rubberEdge: surface(0x252423, .025, .76),
    steerTread: wornSurface(surface(0x252320, .01, .81), { dust: 0x5c554d, amount: .25, scale: 7, axial: 3 }),
    driveTread: wornSurface(surface(0x252320, .01, .81), { dust: 0x645b4f, amount: .30, scale: 7 }),
    tank: wornSurface(surface(0x9b9890, .82, .37), { dust: 0x6b6050, amount: .29, scale: 7 }),
    coupling: wornSurface(surface(0x232322, .67, .43), { dust: 0x4c473e, amount: .34, scale: 8, axial: 2 }),
    caliper: wornSurface(surface(0x504339, .53, .55), { dust: 0x746353, amount: .49, scale: 14 }),
    hoseRed: surface(0x5f2822, .03, .58),
    hoseBlue: surface(0x213a4f, .04, .58),
    brass: surface(0x917451, .66, .35),
    splashGuard: wornSurface(surface(0x242422, .035, .61), { dust: 0x62584d, amount: .30, scale: 8 }),
    reverseLens: new THREE.MeshPhysicalMaterial({ color: 0xb9bcbb, metalness: .14, roughness: .27, clearcoat: .85 }),
    tailOptic: new THREE.MeshPhysicalMaterial({ color: 0xa8261b, roughness: .29, clearcoat: .9, emissive: 0x8a130d, emissiveIntensity: .22 }),
    darkRed: new THREE.MeshPhysicalMaterial({ color: 0x711d19, roughness: .2, clearcoat: .8, emissive: 0x7d130d, emissiveIntensity: .27 }),
  };

  function install(name, object, position, start, end, offset, rotation, mirrored = false) {
    object.position.set(...position);
    if (mirrored) object.scale.x = -1;
    addPart(name, object, { start, end, offset, rotation });
  }

  for (const side of [-1, 1]) {
    install('Chassis longitudinal rail', rail(m, side), [0, .958, 0], .055, .268,
      [side * 1.22, .72, -.30], [.10, side * .15, side * -.08]);
  }
  for (const [index, [z, depth]] of crossmemberStations.entries()) {
    const sweep = index % 2 === 0 ? 1 : -1;
    const rear = index === 0;
    const start = .104 + (1 - index / crossmemberStations.length) * .045;
    install(rear ? 'Rear crossmember and tail lamps' : 'Formed chassis crossmember',
      crossmember(m, depth, rear), [0, .958, z], start, start + .185,
      [sweep * .36, .005 + (index % 3) * .135, -.29 + .064 * index], [sweep * .16, -.27, sweep * .12]);
  }
  install('Cab isolators and tow mounts', cabMounts(m), [0, 0, 0], .252, .464,
    [.09, 1.0, .17], [.139, -.17, .16]);
  install('Air reservoirs and storage housing', utility(m), [0, .71, -.7], .35, .594,
    [0, .83, -1.71], [.16, .1, .2]);
  install('Rear pneumatic and electrical loom', rearAirLoom(m), [0, .94, -.47], .384, .624,
    [.92, 1.04, -.51], [-.13, .17, -.22]);

  m.steerSidewall = sidewallMaterial(m.rubber, false);
  m.driveSidewall = sidewallMaterial(m.rubber, true);
  const frontTire = tire(m, .294, false);
  const rearTire = tire(m, .247, true);
  const frontRim = rim(m, false);
  const rearRim = rim(m, true);
  const innerRim = rim(m, true, true);
  const disc = rotor(m);
  const brake = caliper(m);
  const leaves = leafPack(m);
  const airbags = driveSuspension(m);
  const fuelTank = tank(m);
  const flap = mudflap(m);
  const splashGuard = quarterFender(m);

  for (const [station, z] of axleStations.entries()) {
    const front = station === 0;
    install(front ? 'Steering axle and kingpins' : 'Drive axle and differential', front ? frontAxle(m) : driveAxle(m, station === 1),
      [0, axleHeight, z], .165 + station * .037, .381 + station * .042,
      [station === 1 ? -.11 : .14, .09 + station * .13, (front ? 1.15 : -.56 - (station - 1) * .64)], [.1, front ? -.12 : .14, front ? -.12 : .12]);

    for (const side of [-1, 1]) {
      const isLeft = side < 0;
      const halfTravel = front ? .84 : .57;
      install(front ? 'Leaf springs, shackles and damper' : 'Trailing arm and air suspension', (front ? leaves : airbags).clone(),
        [side * .498, front ? .636 : .602, z], .212 + station * .027, .427 + station * .028,
        [side * halfTravel, .57 + station * .33, (front ? .65 : -.24 - station * .19) * (isLeft ? 1.18 : .94)],
        [.18 + station * .062, side * .18, side * -.24], isLeft);

      const brakeX = front ? .938 : .79;
      install('Ventilated brake rotor', disc.clone(), [side * brakeX, axleHeight, z],
        .317 + station * .047, .509 + station * .035,
        [side * (1.20 + station * .15), .46 + station * .135, front ? .80 : -.31 - station * .024],
        [.22, side * .36, side * -.18], isLeft);
      install('Brake caliper', brake.clone(), [side * brakeX, axleHeight, z],
        .365 + station * .043, .535 + station * .032,
        [side * (1.32 + station * .14), .94 + station * .288, front ? .7 : -.51 - station * .05],
        [.19, side * -.34, side * .23], isLeft);

      const wheelCenters = front ? [1.106] : [.865, 1.135];
      for (const [index, center] of wheelCenters.entries()) {
        const outer = front || index === 1;
        const rimTime = .415 + station * .031 + index * .012;
        const tireTime = .473 + station * .03 + index * .011;
        const travel = front ? 1.86 : (outer ? 2.19 + station * .11 : 1.38 + station * .075);
        const spaceZ = front ? 1.15 : (outer ? -.37 - station * .10 : .23 - station * .10);
        const air = front ? .59 : outer ? .55 + station * .24 : 1.06 + station * .34;
        const skew = isLeft ? .26 : -.08;
        install('Wheel rim and hub', (front ? frontRim : outer ? rearRim : innerRim).clone(), [side * center, axleHeight, z],
          rimTime, rimTime + .197, [side * (travel - .53), air + .57, spaceZ - .15 + skew],
          [.31, side * .33, side * -.21], isLeft);
        install('Radial truck tire', (front ? frontTire : rearTire).clone(), [side * center, axleHeight, z],
          tireTime, tireTime + .217, [side * travel, air, spaceZ + skew],
          [-.24 - station * .07, side * .53, side * -.18]);
      }
    }
  }

  const interAxle = new THREE.Group();
  cylinder(interAxle, m.blackSteel, .047, .047, [0, .007, -.34], [0, .007, .35]);
  for (const side of [-1, 1]) {
    cylinder(interAxle, m.brushedSteel, .061, .061, [0, .007, side * .29], [0, .007, side * .35]);
    cylinder(interAxle, m.frame, .078, .078, [0, .007, side * .333], [0, .007, side * .487]);
    bolt(interAxle, m.brushedSteel, .063, .007, side * .413, [1, 0, 0], .025, .021);
  }
  install('Inter-axle propeller shaft', finish(interAxle), [0, axleHeight, -2.371], .343, .525,
    [.46, .89, -.33], [.33, -.30, .42]);

  for (const side of [-1, 1]) {
    const isLeft = side < 0;
    install('Diesel tank and stainless straps', fuelTank.clone(), [side * .956, .552, -.015],
      .528, .741, [side * (isLeft ? 1.58 : 1.48), 1.49, -.68], [isLeft ? .12 : -.14, side * .269, side * -.33], isLeft);
    install('Tandem splash guard and mounting arm', splashGuard.clone(), [side * .952, axleHeight, axleStations[1]],
      .568, .759, [side * 1.52, .95, -.35], [.16, side * .44, side * -.23], isLeft);
    install('Rear mud flap and support', flap.clone(), [side * .941, .464, -3.747],
      .566, .775, [side * 1.62, .43, -.78], [.12, side * .37, side * -.34], isLeft);
  }

  install('Frame access deck', treadPlate(m, .71, .926), [0, 1.116, -1.19],
    .55, .759, [-.28, 1.79, -1.41], [.18, -.17, .27]);
  install('Fifth-wheel coupling', coupling(m), [0, 1.169, -2.397],
    .563, .787, [0, 1.63, -1.81], [-.24, -.48, .16]);
}
