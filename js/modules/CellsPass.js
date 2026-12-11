import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { cellRect } from './looks/layouts.js';

// Draws the scene into the frame. With one look that is a plain render. With
// several, the background goes down once across the whole frame, then each
// cell's look is drawn into its own part of it, through a camera shaped to
// that part, so every look sees a frame of its own and none spills into its
// neighbours.
export class CellsPass extends RenderPass {
  constructor(scene, camera, getLookManager) {
    super(scene, camera);
    this.getLookManager = getLookManager;
  }

  render(renderer, writeBuffer, readBuffer, deltaTime, maskActive) {
    const lookManager = this.getLookManager();
    const cells = lookManager?.shownCells ?? [];
    if (cells.length <= 1 || this.renderToScreen) {
      super.render(renderer, writeBuffer, readBuffer, deltaTime, maskActive);
      return;
    }

    const { scene, camera } = this;
    const layout = lookManager.layout;
    const target = readBuffer;

    // The background, and anything else that isn't a look
    cells.forEach((cell) => (cell.group.visible = false));
    super.render(renderer, writeBuffer, readBuffer, deltaTime, maskActive);

    const background = scene.background;
    const autoClear = renderer.autoClear;
    const aspect = camera.aspect;
    scene.background = null;
    renderer.autoClear = false;
    camera.aspect = (aspect * layout.rows) / layout.columns;
    camera.updateProjectionMatrix();

    cells.forEach((cell, index) => {
      const rect = cellRect(layout, index, target.width, target.height);
      target.viewport.set(rect.x, rect.y, rect.width, rect.height);
      target.scissor.set(rect.x, rect.y, rect.width, rect.height);
      target.scissorTest = true;
      renderer.setRenderTarget(target);
      renderer.clearDepth();
      cell.group.visible = true;
      renderer.render(scene, camera);
      cell.group.visible = false;
    });

    target.viewport.set(0, 0, target.width, target.height);
    target.scissor.set(0, 0, target.width, target.height);
    target.scissorTest = false;
    renderer.setRenderTarget(target);
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
    scene.background = background;
    renderer.autoClear = autoClear;
    cells.forEach((cell) => (cell.group.visible = true));
  }
}
