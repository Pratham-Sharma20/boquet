import { buildIceCreamGeometry } from './icecream-geometry.js';
import { createPointScene } from './point-scene.js';

export function mountIceCream(cv) {
  return createPointScene(cv, buildIceCreamGeometry(), { flow: 0.02, jitter: 0.0035, size: 2.4, connAlpha: 0.12 });
}
