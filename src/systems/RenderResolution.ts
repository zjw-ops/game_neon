import Phaser from 'phaser';
import { VIEWPORT } from '@shared/balance';

export const RENDER_SCALE = 2;

/** Scale.FIT and input use logical pixels. Only the renderer uses physical pixels. */
export function configureRenderResolution(game: Phaser.Game): void {
  const { canvas, renderer, scale } = game;
  if (!renderer) return;

  const width = VIEWPORT.width * RENDER_SCALE;
  const height = VIEWPORT.height * RENDER_SCALE;
  scale.off(Phaser.Scale.Events.RESIZE, renderer.onResize, renderer);
  canvas.width = width;
  canvas.height = height;
  renderer.resize(width, height);
  if (renderer instanceof Phaser.Renderer.WebGL.WebGLRenderer) {
    renderer.on(Phaser.Renderer.Events.RESTORE_WEBGL, () => renderer.resize(width, height));
  }

  const render = renderer.render.bind(renderer);
  renderer.render = (scene, children, camera) => {
    const { x, y, width, height } = camera;
    // Phaser 3 exposes the transform at runtime but omits it from Camera's types.
    const { matrix } = camera as Phaser.Cameras.Scene2D.Camera & {
      matrix: Phaser.GameObjects.Components.TransformMatrix;
    };
    const { a, b, c, d, e, f } = matrix;

    // Phaser has already calculated follow, bounds and culling in logical pixels.
    // Scale the viewport and its transform together for clipping and drawing.
    camera.setViewport(x * RENDER_SCALE, y * RENDER_SCALE, width * RENDER_SCALE, height * RENDER_SCALE);
    matrix.setTransform(a * RENDER_SCALE, b * RENDER_SCALE, c * RENDER_SCALE, d * RENDER_SCALE, e * RENDER_SCALE, f * RENDER_SCALE);
    try {
      render(scene, children, camera);
    } finally {
      matrix.setTransform(a, b, c, d, e, f);
      camera.setViewport(x, y, width, height);
      camera.dirty = false;
    }
  };
}
