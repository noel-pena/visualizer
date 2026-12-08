import * as THREE from 'three';

const _scale = new THREE.Vector3();

const option = (value, label = value) => ({ value, label });

function makeGeometry(p) {
  switch (p.shape) {
    case 'Box': return new THREE.BoxGeometry(1.5, 1.5, 1.5, p.boxSegments, p.boxSegments, p.boxSegments);
    case 'Torus': return new THREE.TorusGeometry(1, 0.4, p.torusRadial, p.torusTubular);
    case 'Cone': return new THREE.ConeGeometry(1, 2, p.coneSegments, 1, false, 0, Math.PI * 2);
    case 'TorusKnot': return new THREE.TorusKnotGeometry(1, 0.3, p.torusTubular, p.torusRadial);
    case 'Dodecahedron': return new THREE.DodecahedronGeometry(1, 0);
    case 'Octahedron': return new THREE.OctahedronGeometry(1, 0);
    case 'Tetrahedron': return new THREE.TetrahedronGeometry(1, 0);
    case 'Cylinder': return new THREE.CylinderGeometry(1, 1, 2, p.coneSegments);
    default: return new THREE.IcosahedronGeometry(1, p.detail);
  }
}

class ShapesLook {
  constructor({ group, params, palette }) {
    this.group = group;
    this.params = params;
    this.palette = palette;

    // Hue rotation for the Holographic material. Done in the material rather
    // than as a full-screen pass so the background keeps its own colors.
    this.hueUniform = { value: 0 };

    this.geometry = makeGeometry(params);
    this.material = this.makeMaterial();
    this.meshes = [];

    const count = params.count;
    for (let i = 0; i < count; i++) {
      const mesh = new THREE.Mesh(this.geometry, this.material);
      if (count > 1) this.place(mesh, i, count);
      group.add(mesh);
      this.meshes.push(mesh);
    }
  }

  makeMaterial() {
    const { material, smooth } = this.params;
    const primary = this.palette ? this.palette.primary.getHex() : 0xffffff;

    // "Wireframe" — always lines, tinted by the palette's primary color
    if (material === 'Monochrome') return new THREE.MeshBasicMaterial({ color: primary, wireframe: true });

    // "Solid" — always a filled, lit surface, tinted by primary
    if (material === 'Lit') return new THREE.MeshPhongMaterial({ color: primary, flatShading: !smooth });

    // "Holographic" — classic rainbow wireframe; Smooth Surface fills it.
    // flatShading must stay off: derivative-based flat normals turn wireframe lines black (NaN).
    const holographic = new THREE.MeshNormalMaterial({ wireframe: !smooth, flatShading: false });
    holographic.onBeforeCompile = (shader) => {
      shader.uniforms.hueShift = this.hueUniform;
      shader.fragmentShader = shader.fragmentShader
        .replace('void main() {', 'uniform float hueShift;\nvoid main() {')
        .replace(
          'gl_FragColor = vec4( packNormalToRGB( normal ), opacity );',
          `gl_FragColor = vec4( packNormalToRGB( normal ), opacity );
          // Rotate around the grey axis (same math as three's HueSaturationShader)
          float hueAngle = hueShift * 3.14159265;
          float hueS = sin( hueAngle ), hueC = cos( hueAngle );
          vec3 hueK = vec3( 0.57735 );
          gl_FragColor.rgb = gl_FragColor.rgb * hueC + cross( hueK, gl_FragColor.rgb ) * hueS + hueK * dot( hueK, gl_FragColor.rgb ) * ( 1.0 - hueC );`
        );
    };
    return holographic;
  }

  place(mesh, i, count) {
    const layout = this.params.layout;
    if (layout === 'Linear') {
      // Stack along the Y axis
      const spacing = 3.0;
      mesh.position.set(0, i * spacing - ((count - 1) * spacing) / 2, 0);
    } else if (layout === 'Radial') {
      const radius = Math.max(3, count * 0.8);
      const angle = (i / count) * Math.PI * 2;
      mesh.position.set(Math.cos(angle) * radius, 0, Math.sin(angle) * radius);
      mesh.rotation.set(0, -angle, 0); // face outward
    } else {
      // Nested: each one larger, rotations offset like a gyroscope
      mesh.scale.setScalar(1 + i * 0.4);
      mesh.rotation.set((i * Math.PI) / count, (i * Math.PI) / count, 0);
    }
  }

  // With several shapes the orbiting camera also rises and falls
  get tallOrbit() {
    return this.params.count > 1;
  }

  // Re-tint when the palette's primary color changes (the Holographic
  // material has no color; it stays rainbow)
  applyPalette() {
    if (this.material.color && this.palette) this.material.color.copy(this.palette.primary);
  }

  update({ now, rotationSpeed, baseScale, scale, rotation, hue }) {
    if (this.params.material === 'Hue') {
      this.hueUniform.value = Math.sin(now * 0.0002) + hue * Math.PI;
    }

    const target = baseScale + scale * (baseScale * 1.2);
    this.group.scale.lerp(_scale.set(target, target, target), 0.15);

    const speed = 1 + rotation * 3;
    this.group.rotation.x += (rotationSpeed / 2.5) * speed;
    this.group.rotation.y += rotationSpeed * speed;

    const individual = rotationSpeed * 0.1 * speed;
    for (const mesh of this.meshes) {
      mesh.rotation.x += individual;
      mesh.rotation.z += individual;
    }
  }

  dispose() {
    this.geometry.dispose();
    this.material.dispose();
  }
}

export default {
  id: 'Shapes',
  name: 'Floating Shapes',
  randomWeight: 3,

  params: [
    {
      id: 'shape', label: 'Shape', type: 'select', default: 'Sphere',
      options: [
        option('Sphere', 'Icosahedron'), option('Box'), option('Torus'), option('Cone'),
        option('TorusKnot', 'Torus Knot'), option('Dodecahedron'), option('Octahedron'),
        option('Tetrahedron'), option('Cylinder'),
      ],
    },
    {
      id: 'material', label: 'Material', type: 'select', default: 'Hue',
      options: [option('Hue', 'Holographic'), option('Monochrome', 'Wireframe'), option('Lit', 'Solid')],
    },
    {
      id: 'smooth', label: 'Smooth Surface (Fill)', type: 'toggle', default: false,
      visible: (p) => p.material !== 'Monochrome', // wireframe has no surface
    },
    { id: 'detail', label: 'Detail', type: 'range', min: 0, max: 5, step: 1, default: 3, visible: (p) => p.shape === 'Sphere' },
    { id: 'boxSegments', label: 'Segments', type: 'range', min: 1, max: 10, step: 1, default: 1, visible: (p) => p.shape === 'Box' },
    {
      id: 'torusRadial', label: 'Radial Segments', type: 'range', min: 3, max: 32, step: 1, default: 16,
      visible: (p) => p.shape === 'Torus' || p.shape === 'TorusKnot',
    },
    {
      id: 'torusTubular', label: 'Tubular Segments', type: 'range', min: 8, max: 200, step: 1, default: 100,
      visible: (p) => p.shape === 'Torus' || p.shape === 'TorusKnot',
    },
    {
      id: 'coneSegments', label: 'Radial Segments', type: 'range', min: 3, max: 64, step: 1, default: 32,
      visible: (p) => p.shape === 'Cone' || p.shape === 'Cylinder',
    },
    { id: 'count', label: 'Shape Count', type: 'range', min: 1, max: 50, step: 1, default: 1, showValue: true },
    {
      id: 'layout', label: 'Shape Layout', type: 'select', default: 'Nested',
      options: [option('Nested', 'Nested / Concentric'), option('Radial', 'Radial Ring'), option('Linear', 'Linear Stack')],
      visible: (p) => p.count > 1,
    },
  ],

  // Holographic shapes make their own rainbow; the other materials take the
  // primary color. None of them cycle or blend.
  colors: (p) => ({
    colorMode: false,
    primary: p.material !== 'Hue',
    secondary: false,
    hueRouting: p.material === 'Hue',
    hint: p.material === 'Hue'
      ? 'Holographic shapes make their own rainbow. To pick a shape color, set Material to Wireframe or Solid.'
      : '',
  }),

  randomize: ({ pick }) => ({
    shape: pick(['Sphere', 'Box', 'Torus', 'Cone', 'TorusKnot', 'Dodecahedron', 'Octahedron', 'Tetrahedron', 'Cylinder']),
    material: pick(['Hue', 'Hue', 'Monochrome', 'Lit']),
    smooth: Math.random() < 0.35,
    layout: pick(['Nested', 'Radial', 'Linear']),
    count: pick([1, 1, 1, 2, 3, 5, 8, 12, 20]),
    detail: pick([1, 2, 3, 4]),
    boxSegments: pick([1, 1, 2, 4, 8]),
    torusRadial: pick([4, 8, 16, 24]),
    torusTubular: pick([16, 40, 100, 160]),
    coneSegments: pick([4, 8, 16, 32, 48]),
  }),

  create: (context) => new ShapesLook(context),
};
