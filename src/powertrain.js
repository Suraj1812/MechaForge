export async function loadPowertrainFinish(THREE) {
  const loader = new THREE.TextureLoader();
  const load = async (file, colorSpace) => {
    const map = await loader.loadAsync(`${import.meta.env.BASE_URL}assets/${file}`);
    map.colorSpace = colorSpace;
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    return map;
  };
  const [color, channels] = await Promise.allSettled([
    load('cast-metal-color.jpg', THREE.SRGBColorSpace),
    load('cast-metal-arm.jpg', THREE.NoColorSpace),
  ]);
  if (color.status === 'fulfilled' && channels.status === 'fulfilled') {
    return { color: color.value, channels: channels.value };
  }
  color.value?.dispose();
  channels.value?.dispose();
  return null;
}

function finishMetal(material, style, scan, amount) {
  const cast = style === 'cast';
  const photographed = cast && scan;

  material.customProgramCacheKey = () => `${style}-${Boolean(photographed)}`;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.surfaceAmount = { value: amount };
    if (photographed) {
      shader.uniforms.ironColor = { value: scan.color };
      shader.uniforms.ironChannels = { value: scan.channels };
    }
    shader.vertexShader = shader.vertexShader.replace('#include <common>', `
      #include <common>
      varying vec3 vMetalPoint;
      varying vec3 vMetalNormal;
    `).replace('#include <begin_vertex>', `
      #include <begin_vertex>
      vMetalPoint = position;
      vMetalNormal = normal;
    `);
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `
      #include <common>
      varying vec3 vMetalPoint;
      varying vec3 vMetalNormal;
      uniform float surfaceAmount;
      ${photographed ? `
        uniform sampler2D ironColor;
        uniform sampler2D ironChannels;

        vec3 castSample(sampler2D map, vec3 p, vec3 weights) {
          return texture2D(map, p.zy).rgb * weights.x + texture2D(map, p.xz).rgb * weights.y
            + texture2D(map, p.xy).rgb * weights.z;
        }
      ` : ''}

      float metalHash(vec3 p) {
        p = fract(p * 0.1031);
        p += dot(p, p.yxz + 33.33);
        return fract((p.x + p.y) * p.z);
      }

      float metalGrain(vec3 p) {
        vec3 i = floor(p);
        vec3 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        vec2 low = mix(vec2(metalHash(i), metalHash(i + vec3(0, 1, 0))),
          vec2(metalHash(i + vec3(1, 0, 0)), metalHash(i + vec3(1, 1, 0))), f.x);
        vec2 high = mix(vec2(metalHash(i + vec3(0, 0, 1)), metalHash(i + vec3(0, 1, 1))),
          vec2(metalHash(i + vec3(1, 0, 1)), metalHash(i + vec3(1, 1, 1))), f.x);
        return mix(mix(low.x, low.y, f.y), mix(high.x, high.y, f.y), f.z);
      }
    `).replace('#include <color_fragment>', `
      #include <color_fragment>
      float surfaceMicro = metalGrain(vMetalPoint * ${cast ? '274.0' : 'vec3(21.0, 421.0, 313.0)'});
      float surfaceLarge = metalGrain(vMetalPoint * 9.8 + vec3(3.4, 19.1, 7.2));
      ${photographed ? `
        vec3 weights = pow(abs(normalize(vMetalNormal)), vec3(5.0));
        weights /= dot(weights, vec3(1.0));
        vec3 photo = castSample(ironColor, vMetalPoint * 1.15, weights);
        vec3 arm = castSample(ironChannels, vMetalPoint * 1.15, weights);
        float corrosion = smoothstep(0.24, 0.76, surfaceLarge) * surfaceAmount;
        vec3 oxide = mix(vec3(0.28, 0.13, 0.064), photo * vec3(1.21, 1.03, 0.84), 0.43);
        diffuseColor.rgb = mix(diffuseColor.rgb, oxide, corrosion * 0.68);
      ` : ''}
      diffuseColor.rgb *= ${cast ? '0.79 + surfaceMicro * 0.32 + surfaceLarge * 0.13' : '0.93 + surfaceMicro * 0.09 + surfaceLarge * 0.045'};
    `).replace('#include <roughnessmap_fragment>', `
      #include <roughnessmap_fragment>
      roughnessFactor = clamp(roughnessFactor + (surfaceMicro - 0.45) * ${cast ? '0.14' : '0.18'}, 0.1, 0.98);
      ${photographed ? 'roughnessFactor = mix(roughnessFactor, max(0.44, arm.g), corrosion * 0.76);' : ''}
    `).replace('#include <metalnessmap_fragment>', `
      #include <metalnessmap_fragment>
      ${photographed ? 'metalnessFactor = mix(metalnessFactor, arm.b * 0.27, corrosion * 0.76);' : ''}
    `).replace('#include <normal_fragment_maps>', `
      #include <normal_fragment_maps>
      float toolHeight = surfaceMicro * surfaceAmount * ${cast ? '0.00125' : '0.00031'};
      vec3 dx = dFdx(-vViewPosition);
      vec3 dy = dFdy(-vViewPosition);
      vec3 riseX = cross(dy, normal);
      vec3 riseY = cross(normal, dx);
      float determinant = dot(dx, riseX) * faceDirection;
      vec3 slope = sign(determinant) * (dFdx(toolHeight) * riseX + dFdy(toolHeight) * riseY);
      normal = normalize(max(abs(determinant), 0.00000001) * normal - slope);
    `);
  };
  return material;
}

export function buildPowertrain({ THREE, addPart, materials }, scan = null) {
  const { Vector3, Group, Mesh, Shape, Path } = THREE;
  const tau = Math.PI * 2;
  const cylinderCache = new Map();
  const boxCache = new Map();
  const local = (color, metalness, roughness, extra = {}) => new THREE.MeshStandardMaterial({
    color, metalness, roughness, ...extra,
  });
  const cast = finishMetal(local(0x626567, 0.67, 0.53), 'cast', scan, 0.39);
  const blockPaint = finishMetal(local(0x464a44, 0.42, 0.58), 'cast', scan, 0.47);
  const darkCast = finishMetal(local(0x333639, 0.72, 0.52), 'cast', scan, 0.27);
  const aluminum = finishMetal(local(0x9da3a5, 0.88, 0.36), 'machined', scan, 0.69);
  const polished = finishMetal(local(0xc2c7c9, 0.95, 0.25), 'machined', scan, 0.47);
  const gasket = local(0x3b3938, 0.12, 0.7);
  const rubber = materials.rubber || local(0x17191c, 0.05, 0.74);
  const ribRubber = local(0x28282a, 0.1, 0.58);
  const copper = local(0x90624b, 0.79, 0.35);
  const heat = finishMetal(local(0x5d4132, 0.53, 0.56), 'cast', scan, 0.81);
  const brass = local(0x937046, 0.85, 0.38);
  const meshBlack = local(0x161b1d, 0.65, 0.55);
  const harness = local(0x2a2926, 0.08, 0.51);
  const redWire = local(0x713227, 0.04, 0.53);
  const cylinderStations = Array.from({ length: 6 }, (_, i) => (i - 2.5) * 0.257);
  const crankAngles = [0, 2, 4, 4, 2, 0].map(i => i * tau / 6 + 0.2);
  const shaftY = 1.266;
  const engineZ = 2.487;

  const vector = p => new Vector3(...p);

  function place(parent, geometry, material, x = 0, y = 0, z = 0) {
    const mesh = new Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }

  function box(parent, material, w, h, d, x = 0, y = 0, z = 0) {
    const key = [w, h, d].join('/');
    if (!boxCache.has(key)) boxCache.set(key, new THREE.BoxGeometry(w, h, d));
    return place(parent, boxCache.get(key), material, x, y, z);
  }

  function cylinder(parent, material, r1, r2, length, x = 0, y = 0, z = 0, axis = 'y', segments = 24) {
    const key = [r1, r2, length, segments].join('/');
    if (!cylinderCache.has(key)) cylinderCache.set(key, new THREE.CylinderGeometry(r1, r2, length, segments));
    const mesh = place(parent, cylinderCache.get(key), material, x, y, z);
    if (axis === 'x') mesh.rotation.z = Math.PI / 2;
    if (axis === 'z') mesh.rotation.x = Math.PI / 2;
    return mesh;
  }

  function link(parent, material, r1, r2, a, b, segments = 18) {
    const from = vector(a);
    const direction = vector(b).sub(from);
    const mid = from.addScaledVector(direction, 0.5);
    const mesh = cylinder(parent, material, r1, r2, direction.length(), ...mid, 'y', segments);
    mesh.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), direction.normalize());
    return mesh;
  }

  function pipe(parent, material, radius, points, segments = 24, sections = 10) {
    const curve = new THREE.CatmullRomCurve3(points.map(vector), false, 'centripetal');
    return place(parent, new THREE.TubeGeometry(curve, segments, radius, sections, false), material);
  }

  function ring(parent, material, radius, tube, x, y, z, axis = 'z', segments = 32) {
    const mesh = place(parent, new THREE.TorusGeometry(radius, tube, 8, segments), material, x, y, z);
    if (axis === 'x') mesh.rotation.y = Math.PI / 2;
    if (axis === 'y') mesh.rotation.x = Math.PI / 2;
    return mesh;
  }

  function bolt(parent, x, y, z, axis = 'y', radius = 0.025, shaft = 0, material = polished) {
    if (shaft > 0) {
      cylinder(parent, material, radius * 0.55, radius * 0.55, shaft, x, y - shaft * 0.5, z, axis, 10);
      for (let i = 0; i < 5; i++) {
        ring(parent, darkCast, radius * 0.55, radius * 0.06, x, y - shaft * (0.24 + i * 0.12), z, axis, 10);
      }
    }
    cylinder(parent, material, radius * 1.16, radius * 1.16, radius * 0.20, x, y, z, axis, 16);
    cylinder(parent, material, radius * 0.88, radius, radius * 0.67, x, y, z, axis, 6);
  }

  function contour(points) {
    const profile = new Shape();
    points.forEach(([x, y], i) => i ? profile.lineTo(x, y) : profile.moveTo(x, y));
    profile.closePath();
    return profile;
  }

  function hole(shape, x, y, radius) {
    const path = new Path();
    path.absarc(x, y, radius, 0, tau, true);
    shape.holes.push(path);
  }

  function extrusion(parent, material, shape, d, bevel, x = 0, y = 0, z = 0) {
    return place(parent, new THREE.ExtrudeGeometry(shape, {
      depth: d, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel,
      bevelSegments: 2, curveSegments: 14,
    }), material, x, y, z);
  }

  function boredPlate(parent, material, outline, bores, radius, height, depth) {
    const profile = contour(outline);
    for (const z of bores) hole(profile, 0, z, radius);
    const lowerFace = new THREE.ShapeGeometry(profile, 20);
    const upperFace = lowerFace.clone();
    const indices = upperFace.index.array;
    for (let i = 0; i < indices.length; i += 3) {
      [indices[i + 1], indices[i + 2]] = [indices[i + 2], indices[i + 1]];
    }
    upperFace.computeVertexNormals();
    place(parent, upperFace, material, 0, height).rotation.x = Math.PI / 2;
    place(parent, lowerFace, material, 0, height - depth).rotation.x = Math.PI / 2;

    const sides = [];
    outline.forEach(([ax, az], i) => {
      const [bx, bz] = outline[(i + 1) % outline.length];
      sides.push(ax, height, az, bx, height - depth, bz, ax, height - depth, az,
        ax, height, az, bx, height, bz, bx, height - depth, bz);
    });
    const sideFaces = new THREE.BufferGeometry();
    sideFaces.setAttribute('position', new THREE.Float32BufferAttribute(sides, 3));
    sideFaces.computeVertexNormals();
    place(parent, sideFaces, material);
  }

  function shell(parent, material, profile, x, y, z, axis = 'z', segments = 36) {
    const mesh = place(parent, new THREE.LatheGeometry(profile.map(([r, h]) => new THREE.Vector2(r, h)), segments), material, x, y, z);
    if (axis === 'z') mesh.rotation.x = Math.PI / 2;
    if (axis === 'x') mesh.rotation.z = -Math.PI / 2;
    return mesh;
  }

  function rounded(w, h, r) {
    const x = w / -2;
    const y = h / -2;
    const shape = new Shape();
    shape.moveTo(x + r, y);
    shape.lineTo(-x - r, y);
    shape.quadraticCurveTo(-x, y, -x, y + r);
    shape.lineTo(-x, -y - r);
    shape.quadraticCurveTo(-x, -y, -x - r, -y);
    shape.lineTo(x + r, -y);
    shape.quadraticCurveTo(x, -y, x, -y - r);
    shape.lineTo(x, y + r);
    shape.quadraticCurveTo(x, y, x + r, y);
    return shape;
  }

  function part(name, at, start, end, offset, rotation, draw) {
    const group = new Group();
    group.position.set(...at);
    draw(group);
    addPart(name, group, { start, end, offset, rotation });
  }

  const engineOutline = [
    [-0.31, -0.79], [0.31, -0.79], [0.366, -0.71], [0.366, 0.55],
    [0.31, 0.71], [0.23, 0.78], [-0.29, 0.78], [-0.35, 0.71], [-0.36, -0.69],
  ];

  part('Cast inline-six cylinder block', [0, 1.744, engineZ], 0.23, 0.42, [-1.20, 2.28, 2.47], [-0.18, 0.24, -0.40], group => {
    boredPlate(group, blockPaint, engineOutline, cylinderStations, 0.115, -0.018, 0.315);
    boredPlate(group, aluminum, engineOutline, cylinderStations, 0.115, 0, 0.018);
    for (const [index, z] of cylinderStations.entries()) {
      shell(group, polished, [[0.098, -0.335], [0.115, -0.335], [0.115, 0.005], [0.104, 0.005],
        [0.098, -0.003], [0.098, -0.335]], 0, 0, z, 'y');
      ring(group, darkCast, 0.108, 0.0014, 0, 0.006, z, 'y');
      for (const side of [-1, 1]) {
        const bossX = side * 0.246;
        cylinder(group, darkCast, 0.017, 0.017, 0.002, bossX, 0.001, z, 'y', 16);
        ring(group, polished, 0.019, 0.0023, bossX, 0.003, z, 'y', 18);
        cylinder(group, darkCast, 0.011, 0.011, 0.002, side * 0.172, 0.001, z + 0.071, 'y', 14);
        cylinder(group, blockPaint, 0.071, 0.065, 0.069, side * 0.355, -0.132, z, 'x', 20);
        cylinder(group, cast, 0.045, 0.048, 0.015, side * 0.390, -0.131, z, 'x', 20);
        ring(group, darkCast, 0.033, 0.005, side * 0.399, -0.131, z, 'x', 22);
        cylinder(group, index % 2 ? darkCast : aluminum, 0.027, 0.031, 0.010,
          side * 0.396, -0.131, z, 'x', 18);
        const web = contour([[-0.034, -0.06], [0.030, -0.085], [0.008, -0.21],
          [-0.024, -0.35], [-0.096, -0.343], [-0.056, -0.259]]);
        const flange = extrusion(group, blockPaint, web, 0.030, 0.007, side * 0.353, 0, z - 0.086);
        flange.rotation.y = side * Math.PI / 2;
      }
    }
    for (const side of [-1, 1]) {
      box(group, cast, 0.055, 0.087, 1.51, side * 0.327, -0.314, 0);
      box(group, blockPaint, 0.049, 0.059, 1.38, side * 0.342, -0.085, -0.04);
      box(group, blockPaint, 0.074, 0.189, 1.48, side * 0.303, -0.462, 0);
      box(group, darkCast, 0.071, 0.030, 1.54, side * 0.306, -0.565, 0);
      for (const z of [-0.67, -0.50, -0.22, 0.08, 0.32, 0.58, 0.70]) {
        link(group, cast, 0.026, 0.021, [side * 0.318, -0.36, z], [side * 0.332, -0.556, z + 0.033], 8);
        bolt(group, side * 0.331, -0.572, z, 'y', 0.016);
      }
      box(group, darkCast, 0.187, 0.071, 0.241, side * 0.393, -0.457, 0.20);
      box(group, gasket, 0.164, 0.043, 0.215, side * 0.394, -0.511, 0.20);
    }
    for (const end of [-1, 1]) {
      cylinder(group, darkCast, 0.145, 0.15, 0.025, 0, -0.248, end * 0.77, 'z', 32);
      for (const x of [-0.22, 0.22]) bolt(group, x, -0.249, end * 0.792, 'z', 0.02);
    }
  });

  part('Stamped sump and windage tray', [0, 1.16, engineZ], 0.25, 0.42, [0.52, 0.49, 1.50], [0.14, -0.14, 0.17], group => {
    const pan = extrusion(group, darkCast, contour([
      [-0.335, -0.76], [0.335, -0.76], [0.322, 0.71], [0.23, 0.78], [-0.23, 0.78], [-0.326, 0.71],
    ]), 0.035, 0.012, 0, 0.02);
    pan.rotation.x = Math.PI / 2;
    const deep = extrusion(group, cast, rounded(0.53, 1.18, 0.125), 0.112, 0.021);
    deep.rotation.x = Math.PI / 2;
    const well = extrusion(group, darkCast, rounded(0.49, 0.54, 0.105), 0.108, 0.027, 0, -0.11, -0.30);
    well.rotation.x = Math.PI / 2;
    for (const x of [-0.17, -0.084, 0, 0.084, 0.17]) box(group, cast, 0.025, 0.022, 0.44, x, -0.225, -0.30);
    for (const x of [-0.30, 0.30]) {
      for (let i = 0; i < 8; i++) bolt(group, x, 0.024, i * 0.19 - 0.675, 'y', 0.015);
    }
    bolt(group, 0.172, -0.194, -0.57, 'z', 0.028);
  });

  part('Forged six-throw crankshaft', [0, shaftY, engineZ], 0.20, 0.37, [0.49, 1.66, 2.3], [-0.15, -0.31, -0.3], group => {
    cylinder(group, cast, 0.052, 0.052, 1.60, 0, 0, 0, 'z', 32);
    for (let i = 0; i < 7; i++) {
      const z = (i - 3) * 0.257;
      cylinder(group, polished, 0.068, 0.068, 0.064, 0, 0, z, 'z', 36);
      ring(group, darkCast, 0.068, 0.004, 0, 0, z - 0.030);
      ring(group, darkCast, 0.068, 0.004, 0, 0, z + 0.030);
    }
    cylinderStations.forEach((z, i) => {
      const angle = crankAngles[i];
      const x = Math.cos(angle) * 0.069;
      const y = Math.sin(angle) * 0.069;
      cylinder(group, polished, 0.044, 0.044, 0.105, x, y, z, 'z', 32);
      const profile = contour([[-0.112, -0.070], [-0.144, -0.017], [-0.135, 0.039], [-0.100, 0.062],
        [0.068, 0.044], [0.109, 0.023], [0.111, -0.024], [0.064, -0.046]]);
      for (const side of [-1, 1]) {
        const web = extrusion(group, darkCast, profile, 0.039, 0.006, 0, 0, z + side * 0.074 - 0.019);
        web.rotation.z = angle;
      }
    });
    for (const z of [-0.798, 0.809]) {
      cylinder(group, aluminum, 0.094, 0.094, 0.044, 0, 0, z, 'z', 30);
      for (let i = 0; i < 6; i++) {
        const angle = i * tau / 6;
        bolt(group, Math.cos(angle) * 0.065, Math.sin(angle) * 0.065, z + 0.024, 'z', 0.011);
      }
    }
  });

  const rodOutline = contour([
    [-0.033, -0.061], [-0.059, -0.038], [-0.063, 0.018], [-0.041, 0.047],
    [-0.023, 0.075], [-0.021, 0.205], [-0.034, 0.237], [-0.019, 0.263], [0.019, 0.263],
    [0.034, 0.237], [0.021, 0.205], [0.023, 0.075], [0.041, 0.047], [0.063, 0.018],
    [0.059, -0.038], [0.033, -0.061],
  ]);
  hole(rodOutline, 0, 0, 0.044);
  hole(rodOutline, 0, 0.235, 0.018);

  cylinderStations.forEach((z, i) => {
    const angle = crankAngles[i];
    const dx = Math.cos(angle) * 0.069;
    const dy = Math.sin(angle) * 0.069;
    const rodLength = 0.235;
    const rise = Math.sqrt(rodLength ** 2 - dx ** 2);
    const bottom = shaftY + dy;
    const lifts = [2.77, 2.65, 2.53, 2.41, 2.29, 2.17];
    const travel = 0.024 * i;
    part(`Forged piston ${i + 1} with compression rings`, [0, bottom + rise + 0.055, engineZ + z],
      0.31 + travel, 0.47 + travel * 0.48, [-0.86, lifts[i] + 0.24, 0.98 + i * 0.096], [0.24, 0.30, 0.13], group => {
        shell(group, aluminum, [
          [0, -0.06], [0.082, -0.06], [0.089, -0.050], [0.091, 0.002],
          [0.091, 0.040], [0.094, 0.044], [0.094, 0.079], [0.09, 0.083],
          [0.055, 0.083], [0.048, 0.079], [0.043, 0.063], [0.028, 0.059], [0, 0.061],
        ], 0, 0, 0, 'y', 36);
        for (const y of [0.044, 0.056, 0.068]) ring(group, darkCast, 0.093, 0.0035, 0, y, 0, 'y');
        for (const side of [-1, 1]) {
          cylinder(group, darkCast, 0.023, 0.023, 0.005, 0, -0.055, side * 0.089, 'z', 24);
          cylinder(group, polished, 0.014, 0.014, 0.006, 0, -0.055, side * 0.092, 'z', 24);
        }
        for (let j = 0; j < 7; j++) {
          const a = tau * j / 7;
          cylinder(group, darkCast, 0.0052, 0.0052, 0.0015, Math.cos(a) * 0.067, 0.084, Math.sin(a) * 0.067, 'y', 8);
        }
      });
    part(`Sinter-forged connecting rod ${i + 1}`, [dx, bottom, engineZ + z], 0.26 + travel, 0.44 + travel * 0.51,
      [0.25, lifts[i] - 0.33, 1.24 + i * 0.075], [-0.25, -0.39, -0.38], group => {
        const rod = new Group();
        rod.rotation.z = Math.atan2(dx, rise);
        group.add(rod);
        extrusion(rod, cast, rodOutline, 0.027, 0.003, 0, 0, -0.0135);
        for (const side of [-1, 1]) {
          box(rod, darkCast, 0.022, 0.135, 0.004, 0, 0.127, side * 0.018);
          ring(rod, aluminum, 0.044, 0.003, 0, 0, side * 0.016);
          ring(rod, brass, 0.017, 0.003, 0, 0.235, side * 0.016);
          bolt(rod, side * 0.054, -0.025, 0, 'y', 0.011);
        }
      });
  });

  part('Cylinder head and valve train', [0, 1.751, engineZ], 0.42, 0.56, [-2.30, 3.92, 1.82], [-0.27, 0.12, 0.17], group => {
    const base = extrusion(group, gasket, contour(engineOutline), 0.018, 0.003);
    base.rotation.x = -Math.PI / 2;
    const head = extrusion(group, cast, rounded(0.684, 1.54, 0.13), 0.133, 0.013, 0, 0.026);
    head.rotation.x = -Math.PI / 2;
    const rail = extrusion(group, aluminum, rounded(0.64, 1.47, 0.105), 0.024, 0.008, 0, 0.169);
    rail.rotation.x = -Math.PI / 2;
    for (const z of cylinderStations) {
      for (const x of [-0.155, 0.155]) {
        cylinder(group, darkCast, 0.040, 0.043, 0.048, x, 0.207, z - 0.036);
        cylinder(group, aluminum, 0.028, 0.027, 0.006, x, 0.231, z - 0.036);
        ring(group, darkCast, 0.027, 0.007, x, 0.218, z - 0.036, 'y', 20);
        box(group, cast, 0.13, 0.026, 0.057, x * 0.81, 0.246, z - 0.031).rotation.y = 0.15;
        bolt(group, x * 1.64, 0.187, z + 0.081, 'y', 0.024);
      }
      cylinder(group, brass, 0.019, 0.022, 0.047, 0, 0.224, z + 0.015, 'y', 12);
      cylinder(group, darkCast, 0.047, 0.050, 0.026, 0.345, 0.096, z, 'x', 20);
    }
    for (const x of [-0.112, 0.112]) cylinder(group, polished, 0.015, 0.015, 1.40, x, 0.268, 0, 'z', 18);
  });

  part('Cast valve cover and oil filler', [0, 1.955, engineZ], 0.48, 0.60, [-2.05, 4.39, 1.94], [-0.27, -0.16, -0.28], group => {
    const cover = extrusion(group, blockPaint, rounded(0.61, 1.50, 0.12), 0.071, 0.022);
    cover.rotation.x = -Math.PI / 2;
    const crown = extrusion(group, darkCast, rounded(0.46, 1.26, 0.10), 0.021, 0.008, 0, 0.083, -0.015);
    crown.rotation.x = -Math.PI / 2;
    for (const x of [-0.15, -0.075, 0, 0.075, 0.15]) box(group, cast, 0.022, 0.011, 0.92, x, 0.111, -0.10);
    for (const z of [-0.54, -0.27, 0.025, 0.29, 0.53]) {
      for (const x of [-0.267, 0.267]) bolt(group, x, 0.051, z, 'y', 0.017);
    }
    cylinder(group, rubber, 0.047, 0.044, 0.024, 0, 0.117, 0.524, 'y', 20);
    box(group, darkCast, 0.067, 0.009, 0.015, 0, 0.132, 0.524);
  });

  part('Cylinder-head studs and washers', [0, 1.808, engineZ], 0.44, 0.57, [1.08, 2.55, 0.81], [0.47, -0.17, -0.15], group => {
    for (let i = 0; i < 7; i++) {
      const z = (i - 3) * 0.218;
      for (const side of [-1, 1]) bolt(group, side * 0.246, (i % 2) * 0.018, z, 'y', 0.026, 0.121);
    }
  });

  part('Flywheel, clutch, and starter ring', [0, shaftY, 1.669], 0.27, 0.42, [-2.02, 1.36, -0.50], [0.33, -0.51, 0.25], group => {
    cylinder(group, darkCast, 0.284, 0.279, 0.069, 0, 0, -0.011, 'z', 48);
    cylinder(group, polished, 0.239, 0.235, 0.072, 0, 0, -0.018, 'z', 48);
    cylinder(group, copper, 0.213, 0.212, 0.033, 0, 0, -0.070, 'z', 48);
    cylinder(group, darkCast, 0.097, 0.097, 0.025, 0, 0, -0.105, 'z', 36);
    ring(group, cast, 0.282, 0.010, 0, 0, -0.009);
    ring(group, polished, 0.247, 0.004, 0, 0, -0.053);
    for (let i = 0; i < 58; i++) {
      const a = i * tau / 58;
      box(group, polished, 0.014, 0.014, 0.055, Math.cos(a) * 0.286, Math.sin(a) * 0.286, -0.01).rotation.z = a;
    }
    for (let i = 0; i < 8; i++) {
      const a = i * tau / 8;
      bolt(group, Math.cos(a) * 0.069, Math.sin(a) * 0.069, -0.119, 'z', 0.015);
      cylinder(group, darkCast, 0.024, 0.024, 0.006, Math.cos(a) * 0.18, Math.sin(a) * 0.18, -0.087, 'z', 18);
    }
  });

  part('Ribbed transmission and bellhousing', [0, shaftY, 1.652], 0.28, 0.46, [-2.18, 1.12, -1.73], [-0.27, -0.43, -0.38], group => {
    const housing = [
      [0, -1.255], [0.122, -1.255], [0.140, -1.235], [0.144, -1.137], [0.179, -1.10],
      [0.194, -1.011], [0.222, -0.963], [0.230, -0.940], [0.227, -0.769], [0.224, -0.739],
      [0.247, -0.713], [0.252, -0.679], [0.253, -0.365], [0.274, -0.318],
      [0.275, -0.277], [0.286, -0.256], [0.294, -0.167], [0.343, -0.074], [0.350, -0.028],
      [0.349, 0.005], [0.318, 0.021], [0.311, -0.104], [0.24, -0.19], [0.0, -0.218],
    ];
    shell(group, cast, housing, 0, 0, 0, 'z', 48);
    cylinder(group, polished, 0.071, 0.071, 0.181, 0, 0, -0.065, 'z', 22);
    cylinder(group, darkCast, 0.046, 0.048, 0.049, 0, 0, 0.042, 'z', 20);
    for (let i = 0; i < 12; i++) {
      const a = i * tau / 12;
      const c = Math.cos(a);
      const s = Math.sin(a);
      const rib = contour([[0.246, -0.312], [0.255, -0.224], [0.323, -0.049], [0.354, -0.036],
        [0.349, -0.106], [0.301, -0.247], [0.268, -0.316]]);
      const web = extrusion(group, cast, rib, 0.019, 0.004, 0, 0, 0);
      const pivot = new Group();
      group.add(pivot);
      pivot.add(web);
      web.rotation.x = Math.PI / 2;
      pivot.rotation.z = a;
      bolt(group, c * 0.335, s * 0.335, 0.014, 'z', 0.018);
      bolt(group, c * 0.236, s * 0.236, -0.720, 'z', 0.018);
      if (i % 2 === 0) {
        const fin = box(group, darkCast, 0.028, 0.035, 0.28, c * 0.244, s * 0.244, -0.54);
        fin.rotation.z = a - Math.PI / 2;
      }
    }
    for (const [z, r] of [[-0.955, 0.228], [-0.727, 0.25], [-0.323, 0.263], [-0.043, 0.353]]) {
      ring(group, darkCast, r, 0.008, 0, 0, z);
    }
    for (const side of [-1, 1]) {
      box(group, darkCast, 0.037, 0.18, 0.26, side * 0.252, -0.025, -0.58);
      for (const z of [-0.675, -0.489]) {
        for (const y of [-0.088, 0.057]) bolt(group, side * 0.274, y, z, 'x', 0.013);
      }
    }
    box(group, darkCast, 0.21, 0.09, 0.31, 0, 0.229, -0.57);
    box(group, aluminum, 0.143, 0.047, 0.16, 0.024, 0.286, -0.58);
    box(group, meshBlack, 0.073, 0.031, 0.055, 0.032, 0.315, -0.505);
    cylinder(group, polished, 0.077, 0.077, 0.10, 0, 0, -1.285, 'z', 26);
    cylinder(group, darkCast, 0.116, 0.116, 0.051, 0, 0, -1.321, 'z', 26);
  });

  part('Two-section prop shaft and universal joints', [0, 0, 0], 0.34, 0.47, [1.04, 0.93, -1.28], [0.10, -0.24, -0.2], group => {
    const points = [[0, shaftY, 0.33], [0, 0.92, -0.485], [0, 0.559, -1.44]];
    for (let i = 0; i < points.length - 1; i++) {
      const a = vector(points[i]);
      const delta = vector(points[i + 1]).sub(a);
      const join = t => a.clone().addScaledVector(delta, t).toArray();
      link(group, darkCast, 0.066, 0.066, join(0.08), join(0.92), 24);
      link(group, aluminum, 0.091, 0.066, join(0.06), join(0.21), 24);
      link(group, cast, 0.066, 0.092, join(0.77), join(0.94), 24);
      link(group, darkCast, 0.093, 0.093, join(0.77), join(0.81), 24);
      link(group, polished, 0.053, 0.053, join(0), join(0.18), 28);
      link(group, polished, 0.053, 0.053, join(0.88), join(1), 28);
    }
    for (const [x, y, z] of points) {
      shell(group, darkCast, [[0.06, -0.045], [0.096, -0.038], [0.094, 0.037], [0.061, 0.045]], x, y, z, 'z', 22);
      cylinder(group, aluminum, 0.031, 0.031, 0.20, x, y, z, 'x', 14);
      for (const side of [-1, 1]) bolt(group, x + side * 0.098, y, z, 'x', 0.019);
    }
    box(group, darkCast, 0.21, 0.041, 0.16, 0, 0.802, -0.485);
  });

  part('Belt-driven cooling and alternator accessories', [0, 1.515, 3.244], 0.42, 0.58, [1.29, 1.35, 0.97], [-0.18, -0.34, -0.32], group => {
    const pulleys = [[0, -0.14, 0.141], [-0.248, 0.05, 0.092], [-0.166, 0.279, 0.071], [0.072, 0.226, 0.105], [0.253, -0.011, 0.082]];
    box(group, darkCast, 0.53, 0.42, 0.053, 0, 0.068, -0.041);
    for (const [i, [x, y, r]] of pulleys.entries()) {
      cylinder(group, cast, r * 0.83, r * 0.87, 0.093, x, y, 0.013, 'z', 30);
      cylinder(group, darkCast, r, r, 0.054, x, y, 0.076, 'z', 32);
      cylinder(group, polished, r * 0.64, r * 0.64, 0.014, x, y, 0.109, 'z', 30);
      for (let j = 0; j < 5; j++) ring(group, cast, r, 0.0045, x, y, 0.054 + j * 0.0105);
      bolt(group, x, y, 0.127, 'z', r * 0.23);
      for (let j = 0; j < 5; j++) {
        const a = j * tau / 5 + 0.28;
        cylinder(group, darkCast, r * 0.093, r * 0.093, 0.004, x + Math.cos(a) * r * 0.42,
          y + Math.sin(a) * r * 0.42, 0.117, 'z', 12);
      }
      if (i === 1 || i === 4) {
        cylinder(group, aluminum, r * 1.04, r, 0.106, x, y, -0.099, 'z', 26);
        for (let j = 0; j < 11; j++) {
          const a = j * tau / 11;
          box(group, darkCast, 0.021, 0.016, 0.056, x + Math.cos(a) * r, y + Math.sin(a) * r, -0.099).rotation.z = a;
        }
      }
    }
    const drivePath = [
      [-0.105, -0.239], [-0.004, -0.286], [0.105, -0.224], [0.302, -0.076], [0.333, -0.015],
      [0.321, 0.044], [0.17, 0.26], [0.103, 0.323], [0.013, 0.325], [-0.14, 0.352],
      [-0.20, 0.343], [-0.228, 0.313], [-0.336, 0.091], [-0.34, 0.052], [-0.317, -0.014],
    ];
    const loop = new THREE.CatmullRomCurve3(drivePath.map(([x, y]) => new Vector3(x, y, 0.079)), true, 'centripetal');
    const positions = [];
    const indices = [];
    const samples = 100;
    for (let i = 0; i <= samples; i++) {
      const t = i / samples;
      const p = loop.getPoint(t);
      const g = loop.getTangent(t);
      for (const [width, thickness] of [[-0.023, -0.007], [0.023, -0.007], [0.023, 0.007], [-0.023, 0.007]]) {
        positions.push(p.x - g.y * thickness, p.y + g.x * thickness, p.z + width);
      }
      if (i < samples) for (let j = 0; j < 4; j++) {
        const left = i * 4 + j;
        const right = i * 4 + (j + 1) % 4;
        indices.push(left, left + 4, right, right, left + 4, right + 4);
      }
    }
    const beltGeometry = new THREE.BufferGeometry();
    beltGeometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    beltGeometry.setIndex(indices);
    beltGeometry.computeVertexNormals();
    place(group, beltGeometry, ribRubber);
  });

  part('Swept fan and radiator shroud', [0, 1.495, 3.453], 0.48, 0.64, [1.43, 1.07, 1.03], [-0.28, -0.40, -0.35], group => {
    const shield = rounded(1.28, 1.00, 0.11);
    hole(shield, 0, 0, 0.461);
    extrusion(group, darkCast, shield, 0.022, 0.009, 0, 0, 0.055);
    shell(group, darkCast, [[0.457, -0.05], [0.481, -0.05], [0.481, 0.076], [0.457, 0.076], [0.457, -0.05]], 0, 0, 0);
    cylinder(group, cast, 0.110, 0.110, 0.102, 0, 0, -0.005, 'z', 30);
    cylinder(group, aluminum, 0.072, 0.072, 0.109, 0, 0, 0.005, 'z', 32);
    const blade = new Shape();
    blade.moveTo(0.075, -0.034);
    blade.bezierCurveTo(0.178, -0.06, 0.204, -0.133, 0.386, -0.152);
    blade.quadraticCurveTo(0.42, -0.131, 0.433, -0.099);
    blade.quadraticCurveTo(0.389, -0.009, 0.294, 0.034);
    blade.quadraticCurveTo(0.173, 0.076, 0.083, 0.036);
    blade.closePath();
    for (let i = 0; i < 9; i++) {
      const a = tau * i / 9;
      const panel = extrusion(group, cast, blade, 0.015, 0.007, 0, 0, 0.010);
      panel.rotation.set(0.05 * Math.cos(a), 0.1 * Math.sin(a), a);
      bolt(group, Math.cos(a) * 0.089, Math.sin(a) * 0.089, 0.055, 'z', 0.012);
    }
    for (const x of [-0.592, 0.592]) for (const y of [-0.437, 0.437]) bolt(group, x, y, 0.079, 'z', 0.018);
  });

  part('Charge-air cooler and finned radiator', [0, 1.466, 3.625], 0.52, 0.67, [1.88, 0.29, 1.12], [0.12, 0.47, -0.22], group => {
    extrusion(group, aluminum, rounded(1.427, 1.092, 0.071), 0.079, 0.013, 0, 0, -0.027);
    extrusion(group, meshBlack, rounded(1.244, 0.925, 0.043), 0.069, 0.003, 0, 0, 0.031);
    for (let i = 0; i < 56; i++) {
      const y = (i - 27.5) * 0.0155;
      box(group, cast, 1.225, 0.0038, 0.014, 0, y, 0.106);
    }
    for (let i = 0; i < 28; i++) {
      const x = (i - 13.5) * 0.0443;
      box(group, darkCast, 0.0075, 0.875, 0.008, x, 0, 0.115);
    }
    for (const x of [-0.665, 0.665]) {
      box(group, darkCast, 0.058, 0.96, 0.046, x, 0, 0.075);
      for (const y of [-0.437, -0.26, 0, 0.26, 0.437]) bolt(group, x, y, 0.104, 'z', 0.016);
    }
    for (const y of [-0.493, 0.493]) {
      box(group, cast, 1.26, 0.045, 0.091, 0, y, 0.039);
      for (const x of [-0.595, -0.315, 0, 0.315, 0.595]) bolt(group, x, y, 0.092, 'z', 0.013);
    }
    cylinder(group, aluminum, 0.046, 0.043, 0.06, 0.483, 0.43, -0.055, 'z', 24);
    cylinder(group, darkCast, 0.047, 0.047, 0.026, 0.483, 0.43, -0.084, 'z', 24);
    cylinder(group, aluminum, 0.046, 0.043, 0.06, -0.482, -0.42, -0.055, 'z', 24);
    cylinder(group, darkCast, 0.047, 0.047, 0.026, -0.482, -0.42, -0.084, 'z', 24);
  });

  part('Twin-scroll turbocharger and intake manifold', [0.40, 1.60, 2.48], 0.43, 0.61, [2.46, 1.99, 0.12], [0.38, -0.42, -0.32], group => {
    const cylinderTaps = [-0.61, -0.37, -0.13, 0.13, 0.37, 0.61];
    for (const z of cylinderTaps) {
      pipe(group, heat, 0.031, [[-0.072, 0.246, z], [0.055, 0.211, z], [0.114, 0.124, z]], 13, 10);
      cylinder(group, cast, 0.046, 0.046, 0.027, -0.064, 0.243, z, 'x', 16);
      bolt(group, -0.054, 0.271, z + 0.031, 'x', 0.01);
    }
    pipe(group, heat, 0.045, [[0.122, 0.114, -0.64], [0.137, 0.103, -0.42], [0.13, 0.094, 0],
      [0.145, 0.078, 0.38], [0.135, 0.105, 0.62]], 20, 12);
    pipe(group, heat, 0.048, [[0.121, 0.109, -0.25], [0.17, 0.030, -0.17], [0.18, -0.028, -0.025]], 17, 14);
    const turboZ = 0.045;
    const turboY = -0.037;
    const turboX = 0.165;
    cylinder(group, heat, 0.104, 0.088, 0.087, turboX - 0.022, turboY, turboZ, 'x', 36);
    cylinder(group, polished, 0.069, 0.067, 0.068, turboX + 0.02, turboY, turboZ, 'x', 30);
    for (const [side, material] of [[1, aluminum], [-1, heat]]) {
      const points = new Array(39).fill(0).map((_, i) => {
        const t = i / 38;
        const a = t * tau * 0.90 - 0.52;
        const radius = 0.068 + 0.069 * t;
        return [turboX + side * 0.068, turboY + Math.cos(a) * radius, turboZ + Math.sin(a) * radius];
      });
      const curve = new THREE.CatmullRomCurve3(points.map(vector), false, 'centripetal');
      const frames = curve.computeFrenetFrames(48, false);
      const positions = [];
      const indices = [];
      for (let i = 0; i <= 48; i++) {
        const t = i / 48;
        const p = curve.getPointAt(t);
        const radius = 0.019 + t * 0.035;
        for (let j = 0; j <= 12; j++) {
          const a = tau * j / 12;
          const q = p.clone().addScaledVector(frames.normals[i], Math.cos(a) * radius)
            .addScaledVector(frames.binormals[i], Math.sin(a) * radius);
          positions.push(q.x, q.y, q.z);
          if (i < 48 && j < 12) {
            const a = i * 13 + j;
            indices.push(a, a + 1, a + 13, a + 13, a + 1, a + 14);
          }
        }
      }
      const volute = new THREE.BufferGeometry();
      volute.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      volute.setIndex(indices);
      volute.computeVertexNormals();
      place(group, volute, material);
    }
    shell(group, aluminum, [[0.035, -0.014], [0.088, -0.014], [0.061, 0.009], [0.063, 0.052], [0.054, 0.072], [0.035, 0.072], [0.035, -0.014]],
      turboX + 0.099, turboY, turboZ, 'x');
    cylinder(group, darkCast, 0.033, 0.033, 0.016, turboX + 0.105, turboY, turboZ, 'x', 28);
    for (let i = 0; i < 8; i++) {
      const a = i * tau / 8;
      const vane = box(group, polished, 0.013, 0.024, 0.004, turboX + 0.127,
        turboY + Math.cos(a) * 0.024, turboZ + Math.sin(a) * 0.024);
      vane.rotation.x = a - 0.48;
    }
    pipe(group, copper, 0.008, [[0.175, 0.018, -0.01], [0.221, 0.095, -0.023], [0.17, 0.176, -0.13],
      [0.082, 0.182, -0.239], [-0.025, 0.214, -0.248]], 21, 8);
    pipe(group, aluminum, 0.051, [[-0.01, 0.274, -0.64], [0.079, 0.283, -0.30],
      [0.086, 0.272, 0.25], [0.080, 0.266, 0.64], [0.132, 0.21, 0.75]], 22, 11);
  });

  part('Coolant hoses, charge piping, and clamps', [0, 1.50, 3.30], 0.51, 0.66, [2.63, 0.32, 0.58], [0.37, -0.42, -0.45], group => {
    pipe(group, rubber, 0.041, [[0.483, 0.402, 0.29], [0.485, 0.407, 0.129],
      [0.36, 0.406, -0.005], [0.313, 0.361, -0.252], [0.227, 0.327, -0.46]], 20, 14);
    pipe(group, rubber, 0.042, [[-0.482, -0.454, 0.29], [-0.47, -0.451, 0.11],
      [-0.362, -0.391, -0.009], [-0.318, -0.284, -0.17], [-0.265, -0.162, -0.29]], 20, 14);
    pipe(group, aluminum, 0.047, [[0.571, 0.260, -0.266], [0.59, 0.244, -0.039], [0.581, 0.198, 0.085],
      [0.601, 0.127, 0.216], [0.62, 0.051, 0.263]], 21, 16);
    pipe(group, aluminum, 0.051, [[0.614, 0.036, 0.24], [0.683, 0.007, 0.081], [0.716, -0.039, -0.199],
      [0.713, -0.009, -0.478], [0.69, 0.013, -0.634], [0.66, 0.042, -0.769]], 24, 16);
    const couplers = [[0.483, 0.405, 0.238], [-0.48, -0.454, 0.224], [0.715, -0.027, -0.369]];
    for (const [i, [x, y, z]] of couplers.entries()) {
      const r = i === 2 ? 0.055 : 0.044;
      cylinder(group, ribRubber, r, r, 0.084, x, y, z, 'z', 20);
      for (const s of [-1, 1]) {
        ring(group, polished, r + 0.001, 0.004, x, y, z + s * 0.032, 'z', 24);
        box(group, polished, 0.019, 0.014, 0.013, x, y + r + 0.007, z + s * 0.032);
      }
    }
  });

  part('Fuel rail, injector lines, and wiring loom', [-0.353, 1.676, engineZ], 0.44, 0.61, [-2.40, 2.59, 0.79], [-0.30, 0.28, 0.44], group => {
    cylinder(group, polished, 0.027, 0.027, 1.40, -0.029, -0.035, 0, 'z', 22);
    for (const z of cylinderStations) {
      cylinder(group, brass, 0.032, 0.032, 0.037, -0.029, -0.035, z + 0.019, 'z', 6);
      pipe(group, copper, 0.010, [[-0.029, -0.036, z], [-0.079, 0.038, z - 0.015],
        [-0.067, 0.133, z - 0.014], [0.052, 0.163, z + 0.009], [0.131, 0.171, z + 0.015]], 11, 7);
      cylinder(group, brass, 0.018, 0.018, 0.026, 0.126, 0.169, z + 0.014, 'x', 6);
      pipe(group, harness, 0.007, [[-0.128, -0.168, z + 0.009], [-0.101, -0.115, z - 0.013],
        [-0.082, -0.056, z - 0.025], [-0.010, -0.038, z - 0.027]], 9, 7);
      box(group, darkCast, 0.037, 0.033, 0.033, 0.006, -0.035, z - 0.026);
    }
    const trunk = [[-0.104, -0.185, -0.72], [-0.13, -0.17, -0.51], [-0.139, -0.159, -0.15],
      [-0.126, -0.164, 0.20], [-0.128, -0.175, 0.53], [-0.152, -0.16, 0.69], [-0.18, -0.123, 0.775]];
    pipe(group, harness, 0.019, trunk, 29, 10);
    pipe(group, redWire, 0.0054, trunk.map(([x, y, z]) => [x - 0.006, y + 0.020, z + 0.003]), 29, 8);
    pipe(group, copper, 0.0042, trunk.map(([x, y, z]) => [x - 0.018, y + 0.008, z]), 29, 7);
    for (const [x, y, z] of trunk.slice(1, -1)) ring(group, ribRubber, 0.020, 0.003, x, y, z, 'z', 14);
    box(group, darkCast, 0.075, 0.098, 0.139, -0.07, -0.128, -0.675);
    for (let i = 0; i < 6; i++) box(group, cast, 0.009, 0.098, 0.010, -0.109, -0.127, -0.72 + i * 0.016);
    bolt(group, -0.116, -0.122, -0.637, 'x', 0.011);
    for (const z of [-0.535, 0.560]) {
      cylinder(group, darkCast, 0.069, 0.060, 0.195, -0.076, -0.211, z, 'y', 28);
      cylinder(group, aluminum, 0.070, 0.070, 0.028, -0.076, -0.107, z, 'y', 22);
      ring(group, brass, 0.061, 0.005, -0.076, -0.297, z, 'y', 20);
    }
  });

  part('Mandrel-bent exhaust crossover', [0, 1.24, 0.40], 0.49, 0.65, [1.83, 1.01, -0.65], [-0.12, 0.24, -0.32], group => {
    pipe(group, heat, 0.053, [[0.56, 0.257, 1.651], [0.55, 0.197, 1.442], [0.49, 0.040, 1.25],
      [0.461, -0.219, 1.046], [0.479, -0.326, 0.799], [0.548, -0.379, 0.361],
      [0.565, -0.366, -0.186], [0.581, -0.345, -0.584], [0.657, -0.264, -0.80]], 32, 12);
    for (const side of [-1, 1]) {
      pipe(group, cast, 0.054, [[0.657, -0.264, -0.80], [side * 0.41, -0.245, -0.909],
        [side * 0.851, -0.152, -1.126], [side * 1.033, -0.042, -1.322],
        [side * 1.073, 0.076, -1.449]], 28, 13);
      cylinder(group, polished, 0.070, 0.071, 0.039, side * 1.073, 0.071, -1.447, 'y', 26);
    }
    for (let i = 0; i < 10; i++) ring(group, darkCast, 0.055, 0.007, 0.535 + i * 0.003, -0.376, 0.409 - i * 0.019, 'z', 20);
    ring(group, polished, 0.057, 0.004, 0.529, -0.374, 0.425, 'z', 22);
    ring(group, polished, 0.057, 0.004, 0.564, -0.365, 0.214, 'z', 22);
  });

  for (const side of [-1, 1]) {
    part(`Exhaust riser and perforated heat shield ${side > 0 ? 'right' : 'left'}`, [side * 1.073, 1.30, -1.045],
      0.55, 0.72, [side * 1.67, side < 0 ? 1.72 : 0.47, -0.79], [0.04, side * 0.19, side * -0.24], group => {
        pipe(group, polished, 0.066, [[0, 0, 0], [0, 0.42, 0], [0, 1.29, 0],
          [0, 1.74, 0], [0, 2.02, -0.016], [0, 2.17, -0.144]], 31, 18);
        const end = [0, 2.171, -0.146];
        const tip = ring(group, polished, 0.061, 0.0073, ...end, 'y', 32);
        tip.rotation.x = 0.70;
        const open = cylinder(group, meshBlack, 0.052, 0.052, 0.001, 0, end[1] - 0.005, end[2] + 0.004, 'y', 24);
        open.rotation.x = -0.87;
        shell(group, aluminum, [[0.094, 0.335], [0.102, 0.36], [0.104, 0.43], [0.104, 1.29],
          [0.101, 1.40], [0.091, 1.429], [0.084, 1.429], [0.084, 0.335], [0.094, 0.335]], 0, 0, 0, 'y');
        for (const y of [0.39, 1.37]) {
          cylinder(group, polished, 0.111, 0.111, 0.043, 0, y, 0, 'y', 30);
          box(group, cast, 0.123, 0.042, 0.41, 0, y, 0.185);
          bolt(group, 0, y + 0.033, 0.358, 'y', 0.016);
        }
        for (let row = 0; row < 21; row++) {
          for (let i = 0; i < 12; i++) {
            const a = tau * (i + (row % 2) * 0.5) / 12;
            const mesh = cylinder(group, meshBlack, 0.012, 0.012, 0.0022,
              Math.cos(a) * 0.1044, 0.465 + row * 0.044, Math.sin(a) * 0.1044, 'y', 8);
            mesh.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), new Vector3(Math.cos(a), 0, Math.sin(a)));
          }
        }
      });
  }
}
