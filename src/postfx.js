import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

// Camera-lens finishing in display space: vignette, slight lateral
// chromatic aberration toward the frame edges, and fine film grain.
const LensShader = {
  uniforms: {
    tDiffuse: { value: null },
    resolution: { value: new THREE.Vector2(1, 1) },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform vec2 resolution;
    varying vec2 vUv;

    float hash(vec2 p) {
      vec3 q = fract(vec3(p.xyx) * 0.1031);
      q += dot(q, q.yzx + 33.33);
      return fract((q.x + q.y) * q.z);
    }

    void main() {
      vec2 centered = vUv - 0.5;
      float aspect = resolution.x / max(resolution.y, 1.0);
      vec2 lens = centered * vec2(aspect, 1.0);
      float edge = dot(lens, lens);

      vec2 shift = centered * edge * 0.0045;
      vec3 color;
      color.r = texture2D(tDiffuse, vUv - shift).r;
      color.g = texture2D(tDiffuse, vUv).g;
      color.b = texture2D(tDiffuse, vUv + shift).b;

      float vignette = 1.0 - smoothstep(0.18, 1.25, edge);
      color *= mix(0.81, 1.0, vignette);

      float luma = dot(color, vec3(0.2126, 0.7152, 0.0722));
      float grain = hash(gl_FragCoord.xy + vec2(11.0, 29.0)) - 0.5;
      color += grain * mix(0.013, 0.005, luma);

      gl_FragColor = vec4(color, 1.0);
    }
  `,
};

export function createPostFX(renderer, scene, camera, compact) {
  const target = new THREE.WebGLRenderTarget(1, 1, {
    type: THREE.HalfFloatType,
    samples: compact ? 0 : 4,
  });
  const composer = new EffectComposer(renderer, target);
  composer.addPass(new RenderPass(scene, camera));

  if (!compact) {
    const ao = new GTAOPass(scene, camera, 1, 1);
    ao.output = GTAOPass.OUTPUT.Default;
    ao.blendIntensity = 0.65;
    ao.updateGtaoMaterial({
      radius: 0.42,
      distanceExponent: 1.6,
      thickness: 1.2,
      scale: 1.15,
      samples: 12,
      distanceFallOff: 1.0,
    });
    ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 4, rings: 2, samples: 12 });
    const excluded = [];
    scene.traverse((object) => {
      if (!object.isMesh) return;
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      if (object.isReflector || materials.some((material) => material.transparent || !material.depthWrite)) {
        excluded.push(object);
      }
    });
    const renderAO = ao.render.bind(ao);
    ao.render = (...args) => {
      const visible = excluded.filter((object) => object.visible);
      visible.forEach((object) => { object.visible = false; });
      try {
        renderAO(...args);
      } finally {
        visible.forEach((object) => { object.visible = true; });
      }
    };
    const setAOSize = ao.setSize.bind(ao);
    ao.setSize = (width, height) => setAOSize(Math.ceil(width * 0.6), Math.ceil(height * 0.6));
    composer.addPass(ao);
  }

  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.22, 0.55, 0.88);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  const lens = new ShaderPass(LensShader);
  composer.addPass(lens);
  if (compact) composer.addPass(new SMAAPass());

  return {
    setSize(width, height, pixelRatio) {
      composer.setPixelRatio(pixelRatio);
      composer.setSize(width, height);
      lens.uniforms.resolution.value.set(width * pixelRatio, height * pixelRatio);
    },
    render() {
      composer.render();
    },
  };
}
