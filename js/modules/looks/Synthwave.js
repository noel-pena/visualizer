import * as THREE from 'three';

const SEGMENTS = 40;
const SIZE = 30;

// A wireframe landscape that scrolls towards the camera and heaves with the
// routed scale band.
class SynthwaveLook {
  constructor({ group, palette }) {
    this.group = group;
    this.palette = palette;
    this.clock = 0;

    const geometry = new THREE.PlaneGeometry(SIZE, SIZE, SEGMENTS, SEGMENTS);
    const positions = geometry.attributes.position;
    this.restHeights = new Float32Array(positions.count);
    for (let i = 0; i < positions.count; i++) {
      const height = (Math.random() - 0.5) * 1.5;
      this.restHeights[i] = height;
      positions.setZ(i, height);
    }

    const material = new THREE.MeshBasicMaterial({ color: 0xc084fc, wireframe: true, transparent: true, opacity: 0.8 });
    this.mesh = new THREE.Mesh(geometry, material);
    this.mesh.rotation.x = -Math.PI / 2; // lay flat
    this.mesh.position.y = -3;
    group.add(this.mesh);
  }

  update({ baseScale, scale, hue }) {
    this.group.scale.setScalar(baseScale);
    this.clock += 0.05 + scale * 0.1;

    const positions = this.mesh.geometry.attributes.position;
    for (let i = 0; i < positions.count; i++) {
      // Rolling hills along the direction of travel...
      const wave = Math.sin(positions.getY(i) * 0.5 + this.clock) * (scale * 4);
      // ...tall at the edges, with a valley down the middle
      const edge = Math.abs(positions.getX(i)) / 15.0;
      positions.setZ(i, this.restHeights[i] + wave * edge + scale * 2 * edge);
    }
    positions.needsUpdate = true;

    // Full spectrum, or breathing between the palette's two colors
    const color = this.mesh.material.color;
    if (this.palette?.isPalette()) {
      const t = 0.5 + 0.5 * Math.sin(this.clock * 0.2);
      this.palette.mix(Math.min(1, t + hue * 0.5), color);
    } else {
      color.setHSL((this.clock * 0.01 + hue * 0.5) % 1, 0.8, 0.6);
    }
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}

export default {
  id: 'Synthwave',
  name: 'Synthwave Terrain',
  params: [],
  // Primary and secondary only matter when blending between them
  colors: (p, palette) => ({ primary: palette.isPalette(), secondary: palette.isPalette() }),
  create: (context) => new SynthwaveLook(context),
};
