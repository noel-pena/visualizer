import Shapes from './Shapes.js';
import Synthwave from './Synthwave.js';
import Particles from './Particles.js';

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
//                   update(frame)   once per step; frame = { now, audio,
//                                   rotationSpeed, baseScale, scale, rotation,
//                                   hue } where the last three are the routed
//                                   audio bands and `audio` holds every band,
//                                   hit envelope and the spectrum (or null
//                                   when nothing is playing)
//                   dispose()       free GPU resources
//                   applyPalette()  optional: the primary color changed
//                   tallOrbit       optional: auto-camera should also bob
//   colors(params, palette)  optional: which color controls it uses
//   randomize({ pick, rand }) optional: random settings for Randomize
//   randomWeight  optional: how often Randomize picks it (default 1)
//
// Changing a setting rebuilds the look, so create() can read params once.
export const LOOKS = [Shapes, Synthwave, Particles];
