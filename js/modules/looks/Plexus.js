import * as THREE from 'three';
import { lookColor, blendColors, settle } from './color.js';

const LINKS_PER_POINT = 10; // room in the buffers; nearby points rarely have more
const _color = new THREE.Color();

// A drifting cloud of points, joined by a line wherever two come close. Each
// point listens to one slice of the spectrum, lows to highs: it swells out
// and brightens with its slice, and kicks lengthen everyone's reach so the
// web pulls tight on the beat.
class PlexusLook {
  constructor({ group, params, palette }) {
    this.group = group;
    this.params = params;
    this.palette = palette;
    const count = (this.count = params.points);
    this.levels = new Float32Array(count);
    this.started = null;

    // Where each point rests (in a cube of side 2) and how it wanders
    this.home = new Float32Array(count * 3);
    this.wander = new Float32Array(count * 6); // per axis: speed, phase
    for (let i = 0; i < count * 3; i++) {
      this.home[i] = Math.random() * 2 - 1;
      this.wander[i * 2] = 0.3 + Math.random() * 0.7;
      this.wander[i * 2 + 1] = Math.random() * Math.PI * 2;
    }
    this.place = new Float32Array(count * 3);

    const points = new THREE.BufferGeometry();
    points.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage));
    points.setAttribute('color', new THREE.BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage));
    this.points = new THREE.Points(points, new THREE.PointsMaterial({ vertexColors: true, size: 0.05 }));
    this.points.frustumCulled = false;

    this.maxLinks = count * LINKS_PER_POINT;
    const links = new THREE.BufferGeometry();
    links.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.maxLinks * 6), 3).setUsage(THREE.DynamicDrawUsage));
    links.setAttribute('color', new THREE.BufferAttribute(new Float32Array(this.maxLinks * 6), 3).setUsage(THREE.DynamicDrawUsage));
    this.links = new THREE.LineSegments(links, new THREE.LineBasicMaterial({ vertexColors: true }));
    this.links.frustumCulled = false;

    this.cloud = new THREE.Group();
    this.cloud.add(this.links, this.points);
    group.add(this.cloud);
  }

  update({ now, audio, view, baseScale, scale, hue, rotationSpeed }) {
    this.group.scale.setScalar(baseScale * (1 + scale * 0.1));
    this.cloud.rotation.y += rotationSpeed * 0.5;

    const { count, levels, home, wander, place, params } = this;
    if (audio?.analysis) audio.analysis.spectrumAt(audio.time, levels);
    else settle(levels);
    const kick = audio ? audio.kick : 0;
    const loud = audio ? audio.avg : 0;

    this.started ??= now;
    const seconds = ((now - this.started) / 1000) * params.drift;
    const short = Math.min(view.width, view.height);
    const spread = [view.width * 0.42, view.height * 0.4, short * 0.25];

    const position = this.points.geometry.attributes.position;
    const color = this.points.geometry.attributes.color;
    for (let i = 0; i < count; i++) {
      const swell = 1 + levels[i] * 0.22;
      for (let axis = 0; axis < 3; axis++) {
        const n = i * 3 + axis;
        const sway = Math.sin(seconds * wander[n * 2] + wander[n * 2 + 1]) * 0.16;
        place[n] = (home[n] + sway) * spread[axis] * swell;
      }
      position.setXYZ(i, place[i * 3], place[i * 3 + 1], place[i * 3 + 2]);
      lookColor(this.palette, i / (count - 1 || 1), hue, now, _color).multiplyScalar(0.6 + 0.7 * levels[i]);
      color.setXYZ(i, _color.r, _color.g, _color.b);
    }
    position.needsUpdate = true;
    color.needsUpdate = true;
    this.points.material.size = short * 0.011 * view.dots;

    // Join every pair closer than the reach, brighter the closer they are
    const reach = short * 0.2 * params.reach * (1 + kick * 0.45 + loud * 0.25);
    const reachSquared = reach * reach;
    const linkPosition = this.links.geometry.attributes.position;
    const linkColor = this.links.geometry.attributes.color;
    let links = 0;
    for (let i = 0; i < count && links < this.maxLinks; i++) {
      const ax = place[i * 3];
      const ay = place[i * 3 + 1];
      const az = place[i * 3 + 2];
      for (let j = i + 1; j < count && links < this.maxLinks; j++) {
        const dx = place[j * 3] - ax;
        const dy = place[j * 3 + 1] - ay;
        const dz = place[j * 3 + 2] - az;
        const distanceSquared = dx * dx + dy * dy + dz * dz;
        if (distanceSquared >= reachSquared) continue;

        const closeness = 1 - Math.sqrt(distanceSquared) / reach;
        const level = Math.max(levels[i], levels[j]);
        const brightness = Math.pow(closeness, 0.7) * (0.4 + 0.8 * level);
        const vertex = links * 2;
        linkPosition.setXYZ(vertex, ax, ay, az);
        linkPosition.setXYZ(vertex + 1, place[j * 3], place[j * 3 + 1], place[j * 3 + 2]);
        lookColor(this.palette, i / (count - 1 || 1), hue, now, _color).multiplyScalar(brightness);
        linkColor.setXYZ(vertex, _color.r, _color.g, _color.b);
        lookColor(this.palette, j / (count - 1 || 1), hue, now, _color).multiplyScalar(brightness);
        linkColor.setXYZ(vertex + 1, _color.r, _color.g, _color.b);
        links++;
      }
    }
    this.links.geometry.setDrawRange(0, links * 2);
    linkPosition.needsUpdate = true;
    linkColor.needsUpdate = true;
  }

  dispose() {
    this.points.geometry.dispose();
    this.points.material.dispose();
    this.links.geometry.dispose();
    this.links.material.dispose();
  }
}

export default {
  id: 'Plexus',
  name: 'Plexus',
  params: [
    { id: 'points', label: 'Points', type: 'range', min: 30, max: 220, step: 10, default: 120, showValue: true },
    { id: 'reach', label: 'Reach', type: 'range', min: 0.5, max: 2, step: 0.1, default: 1 },
    { id: 'drift', label: 'Drift', type: 'range', min: 0, max: 3, step: 0.1, default: 1 },
  ],
  colors: blendColors,
  randomize: ({ pick }) => ({ points: pick([60, 90, 120, 160, 200]), reach: pick([0.8, 1, 1.3]), drift: pick([0.5, 1, 1.6]) }),
  create: (context) => new PlexusLook(context),
};
