import { mountBouquet } from './bouquet-renderer.js';
import { mountLilyBouquet } from './lily-bouquet-renderer.js';
import { mountIceCream } from './icecream-renderer.js';
import { initCalendar, prettyDate } from './calendar.js';

const experience = document.getElementById('experience');
const screens = [...document.querySelectorAll('.screen')];
const toast = document.getElementById('toast');
const backToFlowers = document.getElementById('back-to-flowers');

// intro -> choose -> bouquet / bouquet2 -> ice cream -> letter -> video -> date
const ORDER = ['intro', 'choose', 'bouquet', 'icecream', 'note', 'video', 'date'];
const scenes = {
  bouquet: { canvas: 'gl', mount: mountBouquet, instance: null },
  bouquet2: { canvas: 'gl-bouquet2', mount: mountLilyBouquet, instance: null },
  icecream: { canvas: 'gl-icecream', mount: mountIceCream, instance: null },
};

let stage = 'intro';
let lastBouquet = 'choose';

function say(message) {
  toast.textContent = message;
  toast.classList.add('is-shown');
  clearTimeout(say.timer);
  say.timer = setTimeout(() => toast.classList.remove('is-shown'), 4500);
}

function showStage(next) {
  stage = next;
  experience.dataset.stage = next;
  for (const s of screens) {
    const on = s.dataset.screen === next;
    s.classList.toggle('is-active', on);
    s.inert = !on;
    s.setAttribute('aria-hidden', String(!on));
  }
  for (const [name, scene] of Object.entries(scenes)) scene.instance?.setActive(name === next);
  if (next === 'bouquet' || next === 'bouquet2') {
    lastBouquet = next;
    if (backToFlowers) backToFlowers.dataset.go = lastBouquet;
  }
  syncCaptionHeight(next);
  if (next === 'note') openLetter();
  if (next === 'video') openVideoScreen();
  else cherishVideo?.pause();
  const activeScreen = screens.find(s => s.dataset.screen === next);
  if (activeScreen) {
    activeScreen.tabIndex = -1;
    activeScreen.focus({ preventScroll: true });
  }
}

// Scenes are built the first time they're needed, with a friendly label while the points are made.
function go(target, button) {
  const scene = scenes[target];
  if (!scene || scene.instance) {
    if (scene) scene.instance.setActive(false);
    return showStage(target);
  }
  const label = button?.querySelector('.btn-label');
  const original = label?.textContent;
  if (button) { button.disabled = true; button.classList.add('is-busy'); if (label) label.textContent = button.dataset.busy || '…'; }
  requestAnimationFrame(() => requestAnimationFrame(() => {
    try {
      scene.instance = scene.mount(document.getElementById(scene.canvas));
      showStage(target);
    } catch (error) {
      console.error(`Unable to start the ${target} scene.`, error);
      say('This part needs a browser with WebGL turned on. 🥺');
    } finally {
      if (button) { button.disabled = false; button.classList.remove('is-busy'); if (label) label.textContent = original; }
    }
  }));
}

document.addEventListener('click', e => {
  const button = e.target.closest('[data-go]');
  if (button) go(button.dataset.go, button);
});

window.addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
  if (stage === 'bouquet2') return go('choose');
  const i = ORDER.indexOf(stage);
  if (i > 0) go(ORDER[i - 1]);
});

// ---------- floating hearts behind the letter and the calendar ----------
function drift(screenName, chars) {
  const layer = document.createElement('div');
  layer.className = 'drift';
  layer.setAttribute('aria-hidden', 'true');
  for (let i = 0; i < 12; i++) {
    const s = document.createElement('span');
    s.textContent = chars[i % chars.length];
    s.style.cssText = `--x:${(i * 83 + 7) % 96}%;--s:${18 + (i * 7) % 22}px;--d:${9 + (i * 5) % 8}s;--delay:${-(i * 1.7)}s`;
    layer.append(s);
  }
  document.querySelector(`[data-screen="${screenName}"]`).prepend(layer);
}
drift('choose', ['💐', '🌹', '🌸', '✨']);
drift('choose', ['💐', '🌹', '🌸', '✨']);
drift('note', ['💗', '✨', '🌸', '💌']);
drift('video', ['🎥', '💗', '✨', '🥹']);
drift('date', ['💛', '🍦', '✨', '💗']);

// ---------- opening & flipping the note ----------
const noteFlip = document.getElementById('note-flip');
const noteCover = document.getElementById('note-cover');
const letter = document.getElementById('letter');
const noteScreen = document.getElementById('note-screen');
const letterToggle = document.getElementById('toggle-letter');
let letterScrollTop = 0;

function setNoteFlipped(flipped) {
  if (!flipped && noteFlip.classList.contains('is-flipped')) {
    letterScrollTop = noteScreen.scrollTop;
  }
  noteFlip.classList.toggle('is-flipped', flipped);
  noteCover.inert = flipped;
  noteCover.setAttribute('aria-hidden', String(flipped));
  letter.inert = !flipped;
  letter.setAttribute('aria-hidden', String(!flipped));
  letterToggle.setAttribute('aria-expanded', String(flipped));
  letterToggle.textContent = flipped ? 'Show image' : 'Read note';
  if (flipped) {
    requestAnimationFrame(() => { noteScreen.scrollTop = letterScrollTop; });
  } else {
    noteScreen.scrollTop = 0;
  }
}

function openLetter() {
  letterScrollTop = 0;
  setNoteFlipped(false);
}

noteCover.addEventListener('click', () => {
  setNoteFlipped(true);
});

letterToggle.addEventListener('click', () => {
  setNoteFlipped(!noteFlip.classList.contains('is-flipped'));
});

// ---------- cherished video ----------
const videoNotePanel = document.getElementById('video-note-panel');
const videoPlayerPanel = document.getElementById('video-player-panel');
const cherishVideo = document.getElementById('cherish-video');
const videoPlaceholder = document.getElementById('video-placeholder');
const playCherishVideo = document.getElementById('play-cherish-video');
const showVideoNote = document.getElementById('show-video-note');

function openVideoScreen() {
  cherishVideo?.pause();
  if (videoNotePanel) videoNotePanel.hidden = false;
  if (videoPlayerPanel) videoPlayerPanel.hidden = true;
}

playCherishVideo?.addEventListener('click', () => {
  if (videoNotePanel) videoNotePanel.hidden = true;
  if (videoPlayerPanel) videoPlayerPanel.hidden = false;
  const hasSrc = Boolean(cherishVideo?.getAttribute('src')?.trim());
  if (videoPlaceholder) videoPlaceholder.hidden = hasSrc;
  if (hasSrc) cherishVideo.play().catch(() => {});
});

showVideoNote?.addEventListener('click', () => {
  cherishVideo?.pause();
  if (videoPlayerPanel) videoPlayerPanel.hidden = true;
  if (videoNotePanel) videoNotePanel.hidden = false;
});

// ---------- picking the date ----------
const confirmButton = document.getElementById('confirm-date');
const picked = document.getElementById('picked');
const status = document.getElementById('date-status');
const card = document.getElementById('date-card');
const done = document.getElementById('date-done');

const calendar = initCalendar({
  onChange(value) {
    picked.textContent = prettyDate(value);
    confirmButton.disabled = false;
    status.textContent = '';
  },
});

function confetti() {
  const bits = ['💗', '✨', '🌸', '🍦', '💛', '🎉'];
  for (let i = 0; i < 44; i++) {
    const s = document.createElement('span');
    s.className = 'confetti';
    s.textContent = bits[i % bits.length];
    s.style.cssText = `--x:${Math.random() * 100}%;--s:${16 + Math.random() * 20}px;--d:${2.6 + Math.random() * 2.4}s;--delay:${Math.random() * 0.8}s`;
    s.setAttribute('aria-hidden', 'true');
    document.body.append(s);
    setTimeout(() => s.remove(), 6500);
  }
}

confirmButton.addEventListener('click', async () => {
  const date = calendar.selected;
  if (!date) return;
  const label = confirmButton.querySelector('.btn-label');
  confirmButton.disabled = true;
  label.textContent = 'Sending…';
  status.textContent = '';
  try {
    const response = await fetch('/api/confirm', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ date }),
    });
    if (!response.ok) throw new Error(`Server answered ${response.status}`);
    document.getElementById('done-day').textContent = prettyDate(date);
    card.hidden = true;
    done.hidden = false;
    confetti();
  } catch (error) {
    console.error('Could not send the confirmation.', error);
    status.textContent = "That didn't go through. Please tap the button once more. 🥺";
  } finally {
    label.textContent = 'Yes, this day!';
    confirmButton.disabled = !calendar.selected;
  }
});

document.getElementById('change-date').addEventListener('click', () => {
  done.hidden = true;
  card.hidden = false;
});

// ---------- collapsible scene notes & dynamic canvas clearance ----------
function syncCaptionHeight(screenName) {
  const screenEl = document.querySelector(`.bouquet-screen[data-screen="${screenName}"]`);
  const storyCard = screenEl?.querySelector('.story-card');
  if (!screenEl || !storyCard) return;
  const bottomGap = window.innerWidth <= 560 ? 14 : 18;
  screenEl.style.setProperty('--caption-h', `${storyCard.offsetHeight + bottomGap}px`);
  window.dispatchEvent(new Event('resize'));
}

const storyObserver = typeof ResizeObserver !== 'undefined'
  ? new ResizeObserver(entries => {
    for (const entry of entries) {
      const screenEl = entry.target.closest('.bouquet-screen[data-screen]');
      if (screenEl && screenEl.dataset.screen === stage) syncCaptionHeight(stage);
    }
  })
  : null;

for (const storyCard of document.querySelectorAll('.bouquet-screen .story-card')) {
  storyObserver?.observe(storyCard);
  const toggle = storyCard.querySelector('.story-toggle');
  toggle?.addEventListener('click', () => {
    const collapsed = storyCard.classList.toggle('is-collapsed');
    toggle.setAttribute('aria-expanded', String(!collapsed));
    toggle.textContent = collapsed ? 'Show note ▴' : 'Hide note ▾';
    const screenEl = storyCard.closest('.bouquet-screen[data-screen]');
    if (screenEl) syncCaptionHeight(screenEl.dataset.screen);
  });
}

showStage('intro');
