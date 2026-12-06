import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';

const reflectionDetailLayer = 6;

const mirrorShader = {
  name: 'CabMirrorGlass',
  uniforms: Reflector.ReflectorShader.uniforms,
  vertexShader: Reflector.ReflectorShader.vertexShader,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    varying vec4 vUv;
    #include <logdepthbuf_pars_fragment>

    void main() {
      #include <logdepthbuf_fragment>
      vec3 image = texture2DProj(tDiffuse, vUv).rgb;
      vec3 silver = image * vec3(0.86, 0.90, 0.94) + vec3(0.008, 0.011, 0.015);
      gl_FragColor = vec4(silver, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }
  `,
};

function glassOutline(glass) {
  const geometry = new THREE.ShapeGeometry(glass.geometry.parameters.shapes, 24);
  geometry.scale(-1, 1, 1);
  const indices = geometry.index.array;
  for (let i = 0; i < indices.length; i += 3) {
    [indices[i + 1], indices[i + 2]] = [indices[i + 2], indices[i + 1]];
  }
  geometry.computeBoundingBox();
  return geometry;
}

function mirrorProjection(reflector) {
  const { min, max } = reflector.geometry.boundingBox;
  const corners = [
    new THREE.Vector3(min.x, min.y, 0), new THREE.Vector3(max.x, min.y, 0),
    new THREE.Vector3(min.x, max.y, 0), new THREE.Vector3(max.x, max.y, 0),
  ];
  const point = new THREE.Vector3();
  const crop = new THREE.Matrix4();
  const cameraProxy = new THREE.PerspectiveCamera();

  return (camera) => {
    let left = Infinity;
    let right = -Infinity;
    let bottom = Infinity;
    let top = -Infinity;
    for (const corner of corners) {
      point.copy(corner).applyMatrix4(reflector.matrixWorld).applyMatrix4(camera.matrixWorldInverse);
      if (point.z >= -camera.near) return camera;
      point.applyMatrix4(camera.projectionMatrix);
      // Reflection reverses the horizontal camera basis. Fit the sampled image
      // around the glass so the texture is spent on pixels the driver can see.
      left = Math.min(left, -point.x);
      right = Math.max(right, -point.x);
      bottom = Math.min(bottom, point.y);
      top = Math.max(top, point.y);
    }
    const width = Math.max(right - left, 0.015) * 1.12;
    const height = Math.max(top - bottom, 0.015) * 1.12;
    crop.set(
      2 / width, 0, 0, -(right + left) / width,
      0, 2 / height, 0, -(top + bottom) / height,
      0, 0, 1, 0,
      0, 0, 0, 1,
    );
    cameraProxy.matrixWorld.copy(camera.matrixWorld);
    cameraProxy.projectionMatrix.multiplyMatrices(crop, camera.projectionMatrix);
    cameraProxy.far = camera.far;
    cameraProxy.viewport = camera.viewport;
    return cameraProxy;
  };
}

function addStudioMarkings(scene) {
  const marking = new THREE.MeshStandardMaterial({
    color: 0x57514f,
    metalness: 0.10,
    roughness: 0.86,
  });
  const strip = new THREE.PlaneGeometry(0.038, 6.0);
  const endCap = new THREE.PlaneGeometry(0.40, 0.038);
  for (const side of [-1, 1]) {
    const edge = new THREE.Mesh(strip, marking);
    edge.position.set(side * 2.15, 0.010, -6.30);
    edge.rotation.x = -Math.PI / 2;
    edge.layers.set(reflectionDetailLayer);
    edge.receiveShadow = true;
    scene.add(edge);

    const limit = new THREE.Mesh(endCap, marking);
    limit.position.set(side * 2.15, 0.010, -9.30);
    limit.rotation.x = -Math.PI / 2;
    limit.layers.set(reflectionDetailLayer);
    limit.receiveShadow = true;
    scene.add(limit);
  }
}

export function createCabMirrors(scene, mainCamera) {
  const glasses = [];
  const reflectors = [];
  const studioReflectors = [];
  scene.traverse((object) => {
    if (object.isMesh && Math.abs(object.userData.cabMirror) === 1) glasses.push(object);
    if (object.isReflector) studioReflectors.push(object);
  });

  for (const glass of glasses) {
    const reflection = new Reflector(glassOutline(glass), {
      clipBias: 0.0006,
      textureWidth: 320,
      textureHeight: 448,
      multisample: 0,
      shader: mirrorShader,
    });
    reflection.name = glass.userData.cabMirror > 0 ? 'Driver-side virtual mirror' : 'Passenger-side virtual mirror';
    glass.updateMatrix();
    const back = glass.geometry.parameters.options.bevelThickness || 0;
    reflection.position.set(0, 0, -back - 0.001).applyMatrix4(glass.matrix);
    reflection.quaternion.copy(glass.quaternion);
    reflection.rotateY(Math.PI);
    reflection.scale.copy(glass.scale);
    reflection.camera.layers.enable(reflectionDetailLayer);
    reflection.visible = false;
    reflection.castShadow = false;

    const drawReflection = reflection.onBeforeRender;
    const fitGlass = mirrorProjection(reflection);
    reflection.onBeforeRender = function (renderer, currentScene, camera, ...parameters) {
      if (camera !== mainCamera || currentScene.overrideMaterial) return;
      const nested = [...reflectors, ...studioReflectors].filter((object) => object !== reflection && object.visible);
      nested.forEach((object) => { object.visible = false; });
      try {
        drawReflection.call(this, renderer, currentScene, fitGlass(camera), ...parameters);
      } finally {
        nested.forEach((object) => { object.visible = true; });
      }
    };
    glass.parent.add(reflection);
    reflectors.push(reflection);
  }

  if (reflectors.length) addStudioMarkings(scene);

  let enabled = false;
  return {
    setActive(active) {
      if (enabled === active) return;
      enabled = active;
      for (let i = 0; i < reflectors.length; i++) {
        glasses[i].visible = !active;
        reflectors[i].visible = active;
      }
    },
  };
}
