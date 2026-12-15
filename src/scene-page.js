import { mountBouquet } from './bouquet-renderer.js';

try {
  const scene = mountBouquet(document.getElementById('gl'));
  scene.setActive(true);
} catch (error) {
  console.error('Unable to start the bouquet scene.', error);
  const errorEl = document.getElementById('scene-error');
  if (errorEl) errorEl.textContent = 'This part needs a browser with WebGL turned on.';
}
