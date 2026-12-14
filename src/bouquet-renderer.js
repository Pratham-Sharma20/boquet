import { buildBouquetGeometry } from './bouquet-geometry.js';
import { createPointScene } from './point-scene.js';

export function mountBouquet(cv) {
  return createPointScene(cv, buildBouquetGeometry(), { flow: 0.055, jitter: 0.0012, size: 2.6, connAlpha: 0.2 });
}
