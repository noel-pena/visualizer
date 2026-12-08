import * as THREE from 'three';

import { frameSizes } from './frameSizes.mjs';

export class Renderer {
  constructor(app) {
    this.app = app;
    this.scene = null;
    this.camera = null;
    this.renderer = null;
    this.ambientLight = null;
    this.pointLight = null;

    this.offsetX = 0;
    this.offsetY = 0;
    this.currentWidth = window.innerWidth;
    this.currentHeight = window.innerHeight;

    this.hiddenRenderTimer = null;

    // The offline exporter drives frames itself while this is set
    this.isExporting = false;

    // Output size (renderWidth x renderHeight) is what gets exported; the
    // canvas itself is only that large while something holds full resolution
    this.cssWidth = 0;
    this.cssHeight = 0;
    this.fullResolutionHolds = 0;
    this.bufferOutput = null;
    this.bufferWidth = 0;
    this.bufferHeight = 0;
  }

  init() {
    const canvas = document.getElementById('visualizer-canvas');
    if (!canvas) {
      console.error("Canvas element not found!");
      return;
    }

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 1000);

    this.renderer = new THREE.WebGLRenderer({
      canvas: canvas,
      antialias: false, // the composer's SMAA pass handles anti-aliasing
      preserveDrawingBuffer: true,
      alpha: true
    });

    this.renderer.setPixelRatio(window.devicePixelRatio);
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.setClearColor(0x000000, 0); // Transparent clear color

    this.initLights();

    window.addEventListener('resize', () => this.onWindowResize());
  }

  initLights() {
    this.ambientLight = new THREE.AmbientLight(0xffffff, 0.35);
    this.scene.add(this.ambientLight);

    // three r155+ uses physical light units: intensity needs to be much higher
    // to overcome distance falloff (decay = 2)
    this.pointLight = new THREE.PointLight(0xffffff, 120, 100);
    this.pointLight.position.set(5, 5, 5);
    this.scene.add(this.pointLight);

    this.camera.position.z = 5;
  }

  start() {
    this.animate();

    // Browsers pause requestAnimationFrame entirely while the tab/window is
    // hidden or covered, which froze recordings (video stops, audio continues).
    // While hidden, drive frames with a timer instead — tabs playing audio are
    // exempt from timer throttling, so recordings keep their frame rate.
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        if (!this.hiddenRenderTimer) {
          this.hiddenRenderTimer = setInterval(() => this.renderFrame(), 1000 / 30);
        }
      } else if (this.hiddenRenderTimer) {
        clearInterval(this.hiddenRenderTimer);
        this.hiddenRenderTimer = null;
      }
    });
  }

  setRenderConfig(qualityHeight, aspectRatioStr) {
    this.qualityHeight = parseInt(qualityHeight) || 1080;
    
    // Parse aspect ratio string like "16:9"
    const [ratioW, ratioH] = aspectRatioStr.split(':').map(Number);
    this.targetAspectRatio = ratioW / ratioH;
    
    // Calculate actual render resolution
    if (this.targetAspectRatio >= 1) {
      // Landscape or square
      this.renderHeight = this.qualityHeight;
      this.renderWidth = Math.round(this.renderHeight * this.targetAspectRatio);
    } else {
      // Portrait
      // When we say 1080p portrait, do we mean 1080x1920 or 607x1080?
      // Usually mobile 1080p is 1080x1920. So width is the "quality" in portrait?
      // Let's ensure the long edge is at least the quality height, or explicitly set it.
      // If quality is 1080, let's make the height 1920 and width 1080.
      this.renderWidth = this.qualityHeight;
      this.renderHeight = Math.round(this.renderWidth / this.targetAspectRatio);
    }

    this.onWindowResize(); // Re-calculate CSS sizes
  }

  onWindowResize() {
    const container = document.getElementById('canvas-container') || document.body;

    // Available space: the container, which shrinks to sit above the controls
    // sheet while it's open on phones
    const availableWidth = container.clientWidth || window.innerWidth;
    const availableHeight = container.clientHeight || window.innerHeight;

    // Use default if not set
    if (!this.renderWidth || !this.renderHeight) {
      this.renderWidth = availableWidth;
      this.renderHeight = availableHeight;
      this.targetAspectRatio = availableWidth / availableHeight;
    }

    // Calculate CSS sizes to fit within the screen while maintaining aspect ratio
    let cssWidth = availableWidth;
    let cssHeight = availableWidth / this.targetAspectRatio;

    if (cssHeight > availableHeight) {
      cssHeight = availableHeight;
      cssWidth = cssHeight * this.targetAspectRatio;
    }

    this.updateSizes(this.renderWidth, this.renderHeight, cssWidth, cssHeight);
  }

  updateSizes(renderW, renderH, cssW, cssH) {
    this.currentWidth = renderW;
    this.currentHeight = renderH;
    this.cssWidth = cssW;
    this.cssHeight = cssH;

    this.camera.aspect = renderW / renderH;
    this.camera.updateProjectionMatrix();

    this.updateCameraOffset();
    this.updateBuffer();

    // Set the CSS display size
    const canvas = this.renderer.domElement;
    canvas.style.width = `${cssW}px`;
    canvas.style.height = `${cssH}px`;

    // A background image is cropped to the frame's aspect ratio
    this.app.colorPalette?.fitBackgroundImage();
  }

  // Draw at the full output size until the returned function is called.
  // Exports, recordings and saved images hold this; the preview alone doesn't.
  holdFullResolution() {
    this.fullResolutionHolds++;
    this.updateBuffer();
    let released = false;
    return () => {
      if (released) return;
      released = true;
      this.fullResolutionHolds--;
      this.updateBuffer();
    };
  }

  // Set the number of pixels actually drawn. Resizing reallocates every
  // effect buffer, so it's skipped whenever the current size will do.
  updateBuffer() {
    if (!this.renderWidth || !this.cssWidth) return;
    const canvas = this.renderer.domElement;
    const output = `${this.renderWidth}x${this.renderHeight}`;
    const isFull = this.fullResolutionHolds > 0;
    const { canvas: [width, height], buffer: [bufferWidth, bufferHeight] } = frameSizes({
      outputWidth: this.renderWidth,
      outputHeight: this.renderHeight,
      cssWidth: this.cssWidth,
      cssHeight: this.cssHeight,
      pixelRatio: window.devicePixelRatio || 1,
      isFull,
    });

    const sameOutput = this.bufferOutput === output;
    const isExact = sameOutput && canvas.width === width && canvas.height === height && this.bufferWidth === bufferWidth;
    // The preview keeps buffers that are big enough and not wastefully big,
    // so opening the controls or rotating the phone doesn't reallocate
    const within = (have, need) => have >= need && have <= need * 1.3;
    const fits = sameOutput && !isFull && within(canvas.width, width) && within(this.bufferWidth, bufferWidth);
    if (isExact || fits) return;

    this.bufferOutput = output;
    this.bufferWidth = bufferWidth;
    this.bufferHeight = bufferHeight;

    // Pixel ratio 1: these are exact pixel counts, not CSS sizes
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(width, height, false); // false: leave the CSS size alone
    this.app.postProcessor?.setSize(width, height, bufferWidth, bufferHeight);
  }

  updateCameraOffset() {
    const xPixelOffset = -this.offsetX * (this.currentWidth / 5);
    const yPixelOffset = this.offsetY * (this.currentHeight / 5);

    this.camera.setViewOffset(
      this.currentWidth,
      this.currentHeight,
      xPixelOffset,
      yPixelOffset,
      this.currentWidth,
      this.currentHeight
    );
    this.camera.updateProjectionMatrix();
  }

  animate() {
    requestAnimationFrame(() => this.animate());
    if (document.hidden) return; // hiddenRenderTimer drives frames while hidden
    this.renderFrame();
  }

  renderFrame() {
    if (this.isExporting) return;

    const now = Date.now();
    let audioData = null;

    if (this.app.audioManager && this.app.audioManager.isPlaying) {
      this.app.audioManager.update(now);
      audioData = this.app.audioManager.getAudioData();
    }

    // While paused nothing pulses, but looks that draw the sound keep
    // showing the moment under the playhead
    const stillData = audioData ? null : this.app.audioManager?.stillData();
    this.step(now, audioData, stillData);

    // 3. Render post-processing passes
    if (this.app.postProcessor) {
      this.app.postProcessor.render(now);
    }
  }

  // Advance the scene by one frame of motion. Shared by the live loop and the
  // offline exporter, which calls it with a simulated clock.
  step(now, audioData, stillData = null) {
    // 1. Update effects (BPM pulse, auto camera, auto rotation)
    if (this.app.effectController) {
      this.app.effectController.update(now, audioData);
    }

    // 2. Advance the current look
    if (this.app.lookManager) {
      this.app.lookManager.update(this.app.effectController?.rotationSpeed || 0.005, audioData, now, stillData);
    }
  }
}
