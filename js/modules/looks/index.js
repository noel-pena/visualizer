import Shapes from './Shapes.js';
import Synthwave from './Synthwave.js';
import Particles from './Particles.js';
import Spectrum from './Spectrum.js';
import Scope from './Scope.js';
import Ridges from './Ridges.js';
import Rings from './Rings.js';
import Spectrogram from './Spectrogram.js';
import Vectorscope from './Vectorscope.js';
import Levels from './Levels.js';
import Plexus from './Plexus.js';
import Flow from './Flow.js';
import WavePrint from './WavePrint.js';
import Spiral from './Spiral.js';
import Disc from './Disc.js';
import WaveBar from './WaveBar.js';
import Chladni from './Chladni.js';
import Ink from './Ink.js';
import Blob from './Blob.js';
import Tunnel from './Tunnel.js';

// Every look the app offers, in menu order. To add one, write a module like
// the ones above and list it here; its settings, presets and randomizing
// follow from what it declares.
//
// A look is:
//   id            stable name, stored in presets
//   name          shown in the Scene menu
//   params        its settings (see params.js)
//   create(ctx)   builds it. ctx = { group, params, palette }: add objects to
//                 `group`, read settings from `params`. Returns an object with
//                   update(frame)   once per step; frame = { now, audio, view,
//                                   rotationSpeed, baseScale, scale, rotation,
//                                   hue }. scale/rotation/hue are the routed
//                                   audio bands. `view` is the visible area at
//                                   the look's origin, { width, height } in
//                                   scene units, for fitting to the frame
//                                   (or to its cell of a grid). Multiply
//                                   the size of any THREE.Points by
//                                   `view.dots`, or they come out too big
//                                   in a grid.
//                                   `audio` holds every band and hit envelope,
//                                   plus `analysis` and `time` for reading the
//                                   spectrum and waveform (see TrackAnalysis);
//                                   it is null when no track is loaded, and
//                                   holds the paused moment while paused
//                   dispose()       free GPU resources
//                   applyPalette()  optional: the primary color changed
//                   tallOrbit       optional: auto-camera should also bob
//   needsTrack    optional: true if it draws the sound itself, so shows
//                 nothing much until a track is loaded
//   colors(params, palette)  optional: which color controls it uses
//   rotates       optional: false (or a function of params returning false)
//                 if Auto-Rotate and Rotation Speed don't affect it
//   randomize({ pick, rand }) optional: random settings for Randomize
//   randomWeight  optional: how often Randomize picks it (default 1)
//
// Changing a setting rebuilds the look, so create() can read params once.
export const LOOKS = [Shapes, Synthwave, Particles, Spectrum, Scope, Ridges, Rings, Spectrogram, Vectorscope, Levels, Plexus, Flow, WavePrint, Spiral, Disc, WaveBar, Chladni, Ink, Blob, Tunnel];
