import * as THREE from 'three';
import { lookColor, blendColors } from './color.js';

const STEP = 1 / 60; // the scene is stepped at a fixed rate

// A soft body that the music pushes around from inside: bass makes slow
// swells, mids ripple it, highs prickle its surface, and kicks puff it out.
// The surface is worked out on the graphics chip, so it stays smooth however
// much it moves.
const VERTEX = `
uniform float uTime;
uniform float uBass;
uniform float uMid;
uniform float uHigh;
uniform float uKick;
uniform float uSpike;
varying vec3 vNormal;
varying vec3 vView;
varying float vLift;

float push(vec3 p) {
  return uBass * 0.26 * sin(p.x * 2.7 + uTime) * sin(p.y * 3.1 + uTime * 1.1) * sin(p.z * 2.4 - uTime * 0.9)
       + uMid * 0.2 * sin(p.x * 4.3 - uTime * 1.3) * sin(p.y * 4.9 + uTime * 0.7) * sin(p.z * 4.1 + uTime)
       + uHigh * 0.09 * sin(p.x * 9.1 + uTime * 2.0) * sin(p.y * 8.3 - uTime * 1.7) * sin(p.z * 9.7 + uTime * 1.4);
}
vec3 surface(vec3 direction) {
  return direction * (1.0 + uSpike * push(direction) + uKick * 0.07);
}

void main() {
  vec3 direction = normalize(position);
  vec3 p = surface(direction);

  // The surface's slope, from two points a short step away on it
  vec3 aside = normalize(cross(direction, abs(direction.y) < 0.99 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0)));
  vec3 along = cross(direction, aside);
  vec3 normal = normalize(cross(surface(normalize(direction + aside * 0.01)) - p, surface(normalize(direction + along * 0.01)) - p));
  if (dot(normal, direction) < 0.0) normal = -normal;

  vec4 seen = modelViewMatrix * vec4(p, 1.0);
  vNormal = normalMatrix * normal;
  vView = seen.xyz;
  vLift = length(p) - 1.0;
  gl_Position = projectionMatrix * seen;
}
`;
const FRAGMENT = `
uniform vec3 uCore;
uniform vec3 uRim;
varying vec3 vNormal;
varying vec3 vView;
varying float vLift;

void main() {
  // Bright where the surface turns away from the eye, like a soap bubble
  float rim = pow(1.0 - abs(dot(normalize(vNormal), normalize(-vView))), 1.5);
  vec3 color = mix(uCore, uRim, clamp(rim + vLift * 1.6, 0.0, 1.0));
  gl_FragColor = vec4(color * (0.16 + 1.15 * rim + max(vLift, 0.0) * 1.2), 1.0);
}
`;

class BlobLook {
  constructor({ group, params, palette }) {
    this.group = group;
    this.params = params;
    this.palette = palette;
    this.time = 0;
    this.levels = { bass: 0, mid: 0, high: 0 };
    const material = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 }, uBass: { value: 0 }, uMid: { value: 0 }, uHigh: { value: 0 }, uKick: { value: 0 },
        uSpike: { value: params.spike },
        uCore: { value: new THREE.Color() },
        uRim: { value: new THREE.Color() },
      },
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      wireframe: params.style === 'Wire',
    });
    this.mesh = new THREE.Mesh(new THREE.IcosahedronGeometry(1, params.style === 'Wire' ? 14 : 40), material);
    this.mesh.frustumCulled = false;
    group.add(this.mesh);
  }

  update({ now, audio, view, baseScale, scale, rotation, hue, rotationSpeed }) {
    const radius = Math.min(view.width, view.height) * 0.2;
    this.group.scale.setScalar(baseScale * radius * (1 + scale * 0.15));
    this.mesh.rotation.y += rotationSpeed * (1 + rotation);
    this.mesh.rotation.x += rotationSpeed * 0.4;

    // Eased, so the body moves like something with weight. It keeps a
    // little life with no sound at all.
    const levels = this.levels;
    for (const band of ['bass', 'mid', 'high']) levels[band] += ((audio ? audio[band] : 0) - levels[band]) * 0.25;
    this.time += STEP * (0.5 + 1.5 * (audio ? audio.avg : 0));

    const uniforms = this.mesh.material.uniforms;
    uniforms.uTime.value = this.time;
    uniforms.uBass.value = 0.18 + levels.bass;
    uniforms.uMid.value = 0.1 + levels.mid;
    uniforms.uHigh.value = 0.05 + levels.high;
    uniforms.uKick.value = audio ? audio.kick : 0;
    lookColor(this.palette, 0, hue, now, uniforms.uCore.value);
    lookColor(this.palette, 1, hue, now, uniforms.uRim.value);
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}

export default {
  id: 'Blob',
  name: 'Soft Body',
  params: [
    {
      id: 'style', label: 'Surface', type: 'select', default: 'Solid',
      options: [{ value: 'Solid', label: 'Solid' }, { value: 'Wire', label: 'Wireframe' }],
    },
    { id: 'spike', label: 'Movement', type: 'range', min: 0.3, max: 2.5, step: 0.1, default: 1 },
  ],
  colors: blendColors,
  randomize: ({ pick }) => ({ style: pick(['Solid', 'Solid', 'Wire']), spike: pick([0.7, 1, 1.5, 2]) }),
  create: (context) => new BlobLook(context),
};
