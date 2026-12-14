// Small month-grid date picker. Past days are disabled, and 16 Dec 2026 wears a little heart.
const ANNIVERSARY = '2026-12-16';
const MONTHS_AHEAD = 5;

const iso = (y, m, d) => `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;

export function prettyDate(isoDate) {
  const [y, m, d] = isoDate.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-GB', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC',
  });
}

export function initCalendar({ onChange }) {
  const grid = document.getElementById('cal-grid');
  const title = document.getElementById('cal-title');
  const prev = document.getElementById('cal-prev');
  const next = document.getElementById('cal-next');

  const now = new Date();
  const today = iso(now.getFullYear(), now.getMonth(), now.getDate());
  const first = new Date(now.getFullYear(), now.getMonth(), 1);
  let view = new Date(first);
  let selected = null;

  const monthIndex = d => d.getFullYear() * 12 + d.getMonth();

  function render() {
    const y = view.getFullYear(), m = view.getMonth();
    title.textContent = view.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
    prev.disabled = monthIndex(view) <= monthIndex(first);
    next.disabled = monthIndex(view) >= monthIndex(first) + MONTHS_AHEAD;
    grid.replaceChildren();

    for (let i = 0; i < new Date(y, m, 1).getDay(); i++) grid.append(document.createElement('span'));

    for (let d = 1, n = new Date(y, m + 1, 0).getDate(); d <= n; d++) {
      const value = iso(y, m, d);
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'cal-day';
      b.textContent = d;
      b.dataset.date = value;
      b.disabled = value < today;
      b.setAttribute('aria-label', prettyDate(value));
      b.setAttribute('aria-pressed', String(value === selected));
      if (value === today) b.classList.add('is-today');
      if (value === ANNIVERSARY) b.classList.add('is-anniv');
      if (value === selected) b.classList.add('is-picked');
      grid.append(b);
    }
  }

  grid.addEventListener('click', e => {
    const b = e.target.closest('.cal-day');
    if (!b || b.disabled) return;
    selected = b.dataset.date;
    render();
    grid.querySelector(`[data-date="${selected}"]`)?.focus({ preventScroll: true });
    onChange(selected);
  });
  prev.addEventListener('click', () => { view = new Date(view.getFullYear(), view.getMonth() - 1, 1); render(); });
  next.addEventListener('click', () => { view = new Date(view.getFullYear(), view.getMonth() + 1, 1); render(); });

  render();
  return { get selected() { return selected; } };
}
