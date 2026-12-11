import * as THREE from 'three';

const COUNT = 3000;
const _direction = new THREE.Vector3();

// A cloud of points that bursts outward on heavy hits and springs back.
class ParticlesLook {
  constructor({ group, palette }) {
    this.group = group;
    this.palette = palette;

    const positions = new Float32Array(COUNT * 3);
    this.home = new Float32Array(COUNT * 3);
    this.velocity = new Float32Array(COUNT * 3);
    for (let i = 0; i < COUNT; i++) {
      // Spread through a thick spherical shell
      const radius = 2 + Math.random() * 8;
      const theta = Math.random() * 2 * Math.PI;
      const phi = Math.acos(Math.random() * 2 - 1);
      positions[i * 3] = radius * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = radius * Math.sin(phi) * Math.sin(theta);
      positions[i * 3 + 2] = radius * Math.cos(phi);
    }
    this.home.set(positions);

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const material = new THREE.PointsMaterial({
      color: 0x00ffff,
      size: 0.05,
      transparent: true,
      opacity: 0.8,
      blending: THREE.AdditiveBlending,
    });
    this.points = new THREE.Points(geometry, material);
    group.add(this.points);
  }

  update({ now, rotationSpeed, baseScale, scale, rotation, hue, audio, view }) {
    this.points.material.size = 0.05 * view.dots;
    this.group.scale.setScalar(baseScale);
    this.group.rotation.y += rotationSpeed * 0.5 * (1 + rotation);
    this.group.rotation.z += rotationSpeed * 0.2;

    const color = this.points.material.color;
    if (this.palette?.isPalette()) {
      const t = 0.5 + 0.5 * Math.sin(now * 0.0005);
      this.palette.mix(Math.min(1, t + hue), color);
    } else {
      color.setHSL((now * 0.0001 + hue) % 1, 0.8, 0.6);
    }

    const sparkle = (audio ? audio.high : 0) * 0.1;
    const burst = scale > 0.4 ? scale * 0.05 : 0;
    const attribute = this.points.geometry.attributes.position;
    const position = attribute.array;
    const { home, velocity } = this;

    for (let i = 0; i < position.length; i += 3) {
      // On heavy hits in the routed scale band, push outward from the centre
      if (burst) {
        _direction.set(position[i], position[i + 1], position[i + 2]).normalize();
        velocity[i] += _direction.x * burst;
        velocity[i + 1] += _direction.y * burst;
        velocity[i + 2] += _direction.z * burst;
      }

      for (let axis = 0; axis < 3; axis++) {
        const k = i + axis;
        let value = position[k] + velocity[k];
        velocity[k] *= 0.9;
        value += (home[k] - value) * 0.02; // spring back home
        value += (Math.random() - 0.5) * sparkle; // jitter with the highs
        position[k] = value;
      }
    }
    attribute.needsUpdate = true;
  }

  dispose() {
    this.points.geometry.dispose();
    this.points.material.dispose();
  }
}

export default {
  id: 'Particles',
  name: 'Particle Swarm',
  params: [],
  colors: (p, palette) => ({ primary: palette.isPalette(), secondary: palette.isPalette() }),
  create: (context) => new ParticlesLook(context),
};
