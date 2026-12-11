// The whole track drawn as a waveform in the playback bar: bars as tall as
// the music is loud, filled in up to the playhead. Click or drag to seek.
// Until a track has been analysed the plain progress line shows instead.

const BAR = 2; // CSS pixels
const GAP = 1;
const HEIGHT = 40;
const ACCENT = '#3b8fe8'; // the theme's accent (lr-accent in tailwind.config.js)

export class WaveformBar {
  constructor(container, plainProgress, audioManager) {
    this.container = container;
    this.plainProgress = plainProgress;
    this.audioManager = audioManager;
    this.analysis = null;
    this.plainClasses = container.className;

    // Two copies of the picture, one dim and one in the accent color; the
    // accent one sits in a window that is as wide as the track has played
    this.rest = this.makeCanvas();
    this.playedWindow = document.createElement('div');
    this.playedWindow.style.cssText = 'position:absolute;left:0;top:0;height:100%;width:0;overflow:hidden;pointer-events:none';
    this.played = this.makeCanvas();
    this.playedWindow.append(this.played);
    this.wrap = document.createElement('div');
    this.wrap.style.cssText = 'position:absolute;inset:0;display:none;pointer-events:none';
    this.wrap.append(this.rest, this.playedWindow);
    container.append(this.wrap);

    new ResizeObserver(() => this.draw()).observe(container);

    // Dragging along the bar scrubs through the track
    const seekTo = (e) => {
      if (!audioManager.isLoaded) return;
      const box = container.getBoundingClientRect();
      const through = Math.min(1, Math.max(0, (e.clientX - box.left) / box.width));
      audioManager.seek(through * audioManager.duration);
      this.showProgress(through);
    };
    let dragging = false;
    container.addEventListener('pointerdown', (e) => {
      dragging = true;
      // Keeps the drag going if the pointer strays off the bar
      try { container.setPointerCapture(e.pointerId); } catch { /* not a capturable pointer */ }
      seekTo(e);
    });
    container.addEventListener('pointermove', (e) => {
      if (dragging) seekTo(e);
    });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      container.addEventListener(type, () => (dragging = false));
    }

    const follow = () => {
      if (this.analysis && audioManager.isPlaying && audioManager.duration > 0) {
        this.showProgress(audioManager.playhead() / audioManager.duration);
      }
      requestAnimationFrame(follow);
    };
    requestAnimationFrame(follow);
  }

  makeCanvas() {
    const canvas = document.createElement('canvas');
    canvas.style.cssText = 'position:absolute;left:0;top:0;height:100%;max-width:none';
    return canvas;
  }

  // Pass the track's analysis once it is ready, or null while there is none
  setAnalysis(analysis) {
    this.analysis = analysis;
    const hasWave = !!analysis;
    this.wrap.style.display = hasWave ? 'block' : 'none';
    if (this.plainProgress) this.plainProgress.style.display = hasWave ? 'none' : '';
    // The bar grows to make room for the picture
    this.container.className = hasWave ? 'w-full flex-grow relative cursor-pointer touch-none' : this.plainClasses;
    this.container.style.height = hasWave ? `${HEIGHT}px` : '';
    this.draw();
    this.showProgress(this.audioManager.duration > 0 ? this.audioManager.audioElement.currentTime / this.audioManager.duration : 0);
  }

  showProgress(through) {
    this.playedWindow.style.width = `${Math.min(1, Math.max(0, through)) * 100}%`;
  }

  draw() {
    if (!this.analysis) return;
    const width = Math.floor(this.container.clientWidth);
    if (width < 4) return;
    const ratio = Math.min(3, window.devicePixelRatio || 1);
    const bars = Math.floor(width / (BAR + GAP));
    const shape = this.analysis.shape(bars);

    for (const [canvas, color] of [[this.rest, 'rgba(255, 255, 255, 0.28)'], [this.played, ACCENT]]) {
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(HEIGHT * ratio);
      canvas.style.width = `${width}px`;
      const context = canvas.getContext('2d');
      context.scale(ratio, ratio);
      context.fillStyle = color;
      const middle = HEIGHT * 0.62; // more above the line than below, like a reflection
      for (let n = 0; n < bars; n++) {
        const loudness = shape[n];
        const up = Math.max(1, loudness * middle);
        const down = Math.max(1, loudness * (HEIGHT - middle) * 0.8);
        context.fillRect(n * (BAR + GAP), middle - up, BAR, up);
        context.globalAlpha = 0.45;
        context.fillRect(n * (BAR + GAP), middle + 1, BAR, down);
        context.globalAlpha = 1;
      }
    }
  }
}
