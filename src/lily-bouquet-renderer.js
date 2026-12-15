import { buildLilyBouquetGeometry } from './lily-bouquet-geometry.js';
import { createPointScene } from './point-scene.js';

export function mountLilyBouquet(cv) {
  return createPointScene(cv, buildLilyBouquetGeometry(), { flow: 0.045, jitter: 0.0035, size: 2.1, connAlpha: 0.2 });
}
