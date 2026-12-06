import * as THREE from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Reflector } from 'three/addons/objects/Reflector.js';

function surfaceGrain() {
  const size = 256;
  const data = new Uint8Array(size * size * 4);
  let state = 7907;

  for (let i = 0; i < size * size; i++) {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    const x = i % size;
    const y = Math.floor(i / size);
    const broadband = (state / 4294967296 - 0.5) * 49;
    const mottling = 11 * Math.sin(x * 0.18 + Math.sin(y * 0.16) * 2.2)
      * Math.cos(y * 0.15 - Math.sin(x * 0.14));
    const value = Math.round(127 + broadband + mottling);
    data.set([value, value, value, 255], i * 4);
  }

  const texture = new THREE.DataTexture(data, size, size);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

export function makeMaterials() {
  const grain = surfaceGrain();
  const standard = (color, metalness, roughness, bumpScale = 0) => new THREE.MeshStandardMaterial({
    color,
    metalness,
    roughness,
    ...(bumpScale && { bumpMap: grain, bumpScale }),
  });

  return {
    frame: standard(0x25272b, 0.62, 0.4, 0.007),
    brushedSteel: standard(0xa4a6a6, 0.86, 0.35, 0.004),
    brightMetal: standard(0xc2c5c5, 0.95, 0.2, 0.0025),
    blackSteel: standard(0x303336, 0.76, 0.37, 0.004),
    rubber: standard(0x222123, 0.02, 0.71, 0.009),
    castMetal: standard(0x777978, 0.71, 0.47, 0.009),
    redPaint: new THREE.MeshPhysicalMaterial({
      color: 0x9e2324,
      metalness: 0.64,
      roughness: 0.27,
      clearcoat: 0.88,
      clearcoatRoughness: 0.15,
    }),
  };
}

function backdrop() {
  const material = new THREE.ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    uniforms: {
      aspect: { value: 1.6 },
      travel: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = vec4(position.xy, 0.9999, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      uniform float aspect;
      uniform float travel;

      float noise(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }

      void main() {
        vec2 p = vUv - vec2(0.50, 0.49);
        p.x *= min(aspect, 1.9);
        float glow = exp(-dot(p * vec2(1.29, 1.93), p * vec2(1.29, 1.93)) * 2.1);
        vec2 q = p - vec2(mix(-0.14, -0.23, travel), 0.15);
        float warm = exp(-dot(q * vec2(1.4, 3.2), q * vec2(1.4, 3.2)) * 3.0);
        float low = exp(-pow((vUv.y - 0.32) * 6.0, 2.0)) * (1.0 - smoothstep(0.0, 0.9, abs(p.x)));
        vec3 color = vec3(0.011, 0.010, 0.012);
        color += glow * vec3(0.039, 0.030, 0.026);
        color += warm * vec3(0.028, 0.016, 0.011);
        color += low * vec3(0.022, 0.019, 0.016);
        color += (noise(gl_FragCoord.xy) - 0.5) * 0.0024;
        gl_FragColor = vec4(color, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });

  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  return mesh;
}

function ground() {
  const grain = surfaceGrain();
  grain.repeat.set(44, 44);
  const material = new THREE.MeshStandardMaterial({
    color: 0x3c3432,
    roughness: 0.73,
    metalness: 0.18,
    bumpMap: grain,
    bumpScale: 0.021,
    transparent: true,
    depthWrite: false,
  });

  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 studioPosition;')
      .replace('#include <project_vertex>', `
        studioPosition = (modelMatrix * vec4(transformed, 1.0)).xyz;
        #include <project_vertex>
      `);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 studioPosition;')
      .replace('#include <color_fragment>', `
        #include <color_fragment>
        vec2 sweep = studioPosition.xz;
        float centerLight = exp(-0.025 * dot(sweep, sweep));
        float polishedTrack = exp(-0.075 * pow(sweep.x + 0.25 * sweep.y, 2.0));
        float grain = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
        diffuseColor.rgb *= 0.56 + centerLight * 0.45 + polishedTrack * 0.14 + grain * 0.045;
      `)
      .replace('#include <opaque_fragment>', `
        diffuseColor.a *= 1.0 - smoothstep(8.5, 31.0, length(studioPosition.xz));
        #include <opaque_fragment>
      `);
  };

  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(85, 85), material);
  mesh.rotation.x = -Math.PI * 0.5;
  mesh.receiveShadow = true;
  mesh.renderOrder = -9;
  return mesh;
}

function hangar(panorama, floorDetail) {
  const room = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), new THREE.ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    side: THREE.BackSide,
    toneMapped: false,
    uniforms: {
      panorama: { value: panorama },
      floorDetail: { value: floorDetail ?? panorama },
      floorWeight: { value: floorDetail ? 0.40 : 0 },
      focusDistance: { value: 15 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDirection;
      void main() {
        vDirection = position;
        vec4 clip = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
        gl_Position = clip.xyww;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D panorama;
      uniform sampler2D floorDetail;
      uniform float floorWeight;
      uniform float focusDistance;
      varying vec3 vDirection;

      void main() {
        vec3 ray = normalize(vDirection);
        vec3 inv = sign(ray + vec3(0.000001)) / max(abs(ray), vec3(0.000001));
        vec3 front = (vec3(-47.0, -0.018, -52.0) - cameraPosition) * inv;
        vec3 back = (vec3(47.0, 28.0, 52.0) - cameraPosition) * inv;
        vec3 inBox = min(front, back);
        vec3 outBox = max(front, back);
        float first = max(max(inBox.x, inBox.y), inBox.z);
        float last = min(min(outBox.x, outBox.y), outBox.z);
        bool found = last > max(0.0, first);
        vec3 projected = cameraPosition + ray * last;
        vec3 direction = found ? normalize(projected - vec3(0.0, 6.95, 0.0)) : ray;
        vec2 uv = vec2(fract(0.25 + atan(direction.z, direction.x) * 0.15915494),
          0.5 + asin(clamp(direction.y, -1.0, 1.0)) * 0.31830989);

        float onFloor = found ? 1.0 - smoothstep(0.0, 0.3, abs(projected.y + 0.018)) : 0.0;
        vec2 dx = dFdx(uv);
        vec2 dy = dFdy(uv);
        dx.x -= round(dx.x);
        dy.x -= round(dy.x);
        float depth = found ? last : 66.0;
        float defocus = clamp(abs(depth - focusDistance) / max(depth, 1.0), 0.0, 1.0);
        float softness = mix(1.4, 1.0, onFloor) + defocus * 2.15;
        vec3 color = textureGrad(panorama, uv, dx * softness, dy * softness).rgb;
        vec2 groundUV = projected.xz / 1.9;
        vec2 alternateUV = vec2(groundUV.x * 0.81 - groundUV.y * 0.62, groundUV.y * 0.81 + groundUV.x * 0.62);
        vec3 concrete = mix(texture2D(floorDetail, groundUV).rgb,
          texture2D(floorDetail, alternateUV * 0.57 + 0.35).rgb, 0.56);
        float textureLight = dot(concrete, vec3(0.24, 0.70, 0.06));
        float detail = clamp(textureLight * 2.4 + 0.47, 0.59, 1.45);
        color *= mix(1.0, detail, onFloor * floorWeight * (1.0 - smoothstep(16.0, 39.0, depth)));
        float luma = dot(color, vec3(0.2126, 0.7152, 0.0722));
        color = mix(color, vec3(luma), 0.28);
        color *= mix(vec3(0.434, 0.455, 0.478), vec3(0.54, 0.55, 0.565), onFloor);
        float grain = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
        color += (grain - 0.5) * 0.004;
        gl_FragColor = vec4(color, 1.0);
        #include <colorspace_fragment>
      }
    `,
  }));
  room.renderOrder = -10;
  room.frustumCulled = false;
  return room;
}

function shadowFloor() {
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(56, 56), new THREE.ShadowMaterial({
    color: 0x1c2024,
    opacity: 0.6,
    depthWrite: false,
  }));
  floor.rotation.x = -Math.PI * 0.5;
  floor.receiveShadow = true;
  floor.renderOrder = -9;
  return floor;
}

function polishedReflection(scene, backdropMesh) {
  const reflection = new Reflector(new THREE.PlaneGeometry(38, 38), {
    textureWidth: 640,
    textureHeight: 400,
    clipBias: 0.0006,
    multisample: 0,
    shader: {
      name: 'StudioFloorReflection',
      uniforms: {
        color: { value: null },
        tDiffuse: { value: null },
        textureMatrix: { value: null },
        strength: { value: 0 },
      },
      vertexShader: /* glsl */ `
        uniform mat4 textureMatrix;
        varying vec4 vMirror;
        varying vec3 vGround;
        void main() {
          vMirror = textureMatrix * vec4(position, 1.0);
          vGround = (modelMatrix * vec4(position, 1.0)).xyz;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D tDiffuse;
        uniform float strength;
        varying vec4 vMirror;
        varying vec3 vGround;

        void main() {
          vec2 mirrorUv = vMirror.xy / vMirror.w;
          float fromCenter = length(vGround.xz);
          float radial = 1.0 - smoothstep(2.8, 8.7, fromCenter);
          float blur = 2.1 + smoothstep(1.0, 7.0, fromCenter) * 1.7;
          vec3 reflected = textureLod(tDiffuse, mirrorUv, blur).rgb * 0.50;
          reflected += textureLod(tDiffuse, mirrorUv + vec2(0.0, 0.012), blur).rgb * 0.25;
          reflected += textureLod(tDiffuse, mirrorUv - vec2(0.0, 0.012), blur).rgb * 0.25;
          float amount = radial * strength * smoothstep(0.0, 0.17, max(max(reflected.r, reflected.g), reflected.b));
          gl_FragColor = vec4(reflected * vec3(0.28, 0.24, 0.24), amount);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    },
  });
  const reflectionMap = reflection.getRenderTarget().texture;
  reflectionMap.generateMipmaps = true;
  reflectionMap.minFilter = THREE.LinearMipmapLinearFilter;
  reflection.material.transparent = true;
  reflection.material.depthWrite = false;
  reflection.material.blending = THREE.AdditiveBlending;
  reflection.rotation.x = -Math.PI * 0.5;
  reflection.position.y = 0.002;
  reflection.renderOrder = -8.5;
  reflection.visible = false;

  const reflectScene = reflection.onBeforeRender;
  reflection.onBeforeRender = function (...args) {
    backdropMesh.visible = false;
    reflectScene.apply(this, args);
    backdropMesh.visible = true;
  };
  scene.add(reflection);
  return (progress) => {
    const strength = THREE.MathUtils.smootherstep(progress, 0.81, 0.99) * 0.14;
    reflection.visible = strength > 0.001;
    reflection.material.uniforms.strength.value = strength;
  };
}

function contactShadows(scene, parts) {
  const emitters = parts.filter(({ size }) => Math.max(size.x, size.z) >= 0.40 && size.length() > 0.65);
  const geometry = new THREE.PlaneGeometry(2, 2);
  geometry.rotateX(-Math.PI * 0.5);
  const weights = new THREE.InstancedBufferAttribute(new Float32Array(emitters.length), 1);
  geometry.setAttribute('weight', weights);

  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { ink: { value: new THREE.Color(0x171315) } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying float strength;
      attribute float weight;
      void main() {
        vUv = uv;
        strength = weight;
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      varying float strength;
      uniform vec3 ink;
      void main() {
        vec2 p = 2.0 * vUv - 1.0;
        float d = dot(p, p);
        float softness = exp(-d * 4.8) * (1.0 - smoothstep(0.63, 1.0, d));
        gl_FragColor = vec4(ink, softness * strength);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });

  const mesh = new THREE.InstancedMesh(geometry, material, emitters.length);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  weights.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.renderOrder = -8;
  scene.add(mesh);

  const transform = new THREE.Object3D();
  return () => {
    emitters.forEach(({ size, pivot }, i) => {
      const { x, y, z } = pivot.position;
      const clearance = Math.max(0, y - size.y * 0.48);
      const spread = 0.27 + clearance * 0.24;
      transform.position.set(x - clearance * 0.12, 0.007, z + clearance * 0.13);
      transform.scale.set(size.x * 0.65 + spread, 1, size.z * 0.65 + spread);
      transform.updateMatrix();
      mesh.setMatrixAt(i, transform.matrix);
      weights.setX(i, 0.44 / (1.0 + clearance * 1.12));
    });

    mesh.instanceMatrix.needsUpdate = true;
    weights.needsUpdate = true;
  };
}

function directional(scene, color, power, position, target) {
  const light = new THREE.DirectionalLight(color, power);
  light.position.set(...position);
  light.target.position.set(...target);
  scene.add(light, light.target);
  return light;
}

export async function loadStudioEnvironment(renderer) {
  const loader = new HDRLoader();
  for (const file of ['hangar-lighting.hdr', 'studio-small-09.hdr']) {
    try {
      const hdr = await loader.loadAsync(`${import.meta.env.BASE_URL}assets/${file}`);
      hdr.mapping = THREE.EquirectangularReflectionMapping;
      return hdr;
    } catch {
      // Keep the scene lit if the primary environment could not load.
    }
  }
  const room = new RoomEnvironment();
  const generator = new THREE.PMREMGenerator(renderer);
  const environment = generator.fromScene(room, 0.11).texture;
  generator.dispose();
  room.dispose();
  return environment;
}

export async function loadHangar(renderer, compact) {
  const file = compact ? 'hangar-compact.jpg' : 'hangar.jpg';
  const loader = new THREE.TextureLoader();
  const [backdrop, concrete] = await Promise.allSettled([
    loader.loadAsync(`${import.meta.env.BASE_URL}assets/${file}`),
    loader.loadAsync(`${import.meta.env.BASE_URL}assets/garage-floor.jpg`),
  ]);
  if (backdrop.status !== 'fulfilled') {
    concrete.value?.dispose();
    return {};
  }
  const panorama = backdrop.value;
  panorama.colorSpace = THREE.SRGBColorSpace;
  panorama.wrapS = THREE.RepeatWrapping;
  const anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  panorama.anisotropy = anisotropy;
  const floorDetail = concrete.value;
  if (floorDetail) {
    floorDetail.colorSpace = THREE.SRGBColorSpace;
    floorDetail.wrapS = floorDetail.wrapT = THREE.RepeatWrapping;
    floorDetail.anisotropy = anisotropy;
  }
  return { panorama, floorDetail };
}

export function createStudio(scene, parts, compact, environment, { panorama, floorDetail }) {
  scene.environment = environment;
  scene.environmentIntensity = 1.16;
  scene.environmentRotation.y = -Math.PI * 0.5;

  const key = directional(scene, 0xffefe0, 2.22, [-2.8, 8.7, 10.5], [0, 1.3, 0]);
  key.castShadow = true;
  key.shadow.mapSize.setScalar(compact ? 1536 : 3072);
  Object.assign(key.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8, near: 0.5, far: 30 });
  key.shadow.camera.updateProjectionMatrix();
  key.shadow.normalBias = 0.024;
  key.shadow.bias = -0.00016;
  key.shadow.intensity = 0.73;
  key.shadow.radius = 7;

  directional(scene, 0xffe5cb, 0.97, [-9.4, 4.2, -4.1], [0, 1.8, 0.8]);
  directional(scene, 0xcddce8, 0.62, [5.8, 4.3, -4.3], [0, 1.7, -0.4]);
  scene.add(new THREE.HemisphereLight(0xe8e9e9, 0x544339, 0.66));

  const background = panorama ? hangar(panorama, floorDetail) : backdrop();
  scene.add(background, panorama ? shadowFloor() : ground());
  const paintReflection = compact || panorama ? null : polishedReflection(scene, background);
  const paintShadows = contactShadows(scene, parts);
  let previousProgress = -1;

  return (camera, progress, driving) => {
    if (panorama) {
      background.material.uniforms.focusDistance.value = camera.userData.focusDistance;
    } else {
      background.material.uniforms.aspect.value = camera.aspect;
      background.material.uniforms.travel.value = progress;
    }
    paintReflection?.(driving ? 0 : progress);
    if (previousProgress !== progress) {
      paintShadows();
      previousProgress = progress;
    }
  };
}
