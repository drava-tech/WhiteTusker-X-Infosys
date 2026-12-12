// Snap layouts, as Windows 11 shows them over a window's maximise button: a flyout of little
// screens, one per layout, each split into its parts with gaps between, and every part its own
// button. Pointing at a part lights it; tapping it picks that layout and that part at once.
//
// snapPicker(screen, opts) is the flyout's HTML; onSnap(el, fn) calls fn(layoutId, zoneId, button)
// for a tapped part. Used by a screen's ⋮ on the canvas edge (edges.js), Screens → ⋮ → Layout…
// (library.js), and a card's Send to (canvas.js), which pushes the card into the part tapped.

import { esc } from '../app/ui.js';
import { LAYOUTS, boardOf, layoutOf } from './state.js';

/** A layout as a little icon: its parts as blocks (.pl-lt; cls 'sm' for a button's). */
export const layoutThumb = (id, cls = '') => {
  const L = layoutOf(id);
  return `<span class="pl-lt ${cls}" style="grid-template-columns:${L.columns};grid-template-rows:${L.rows}" aria-hidden="true">${L.zones.map((z) => `<i style="grid-area:${z.area}"></i>`).join('')}</span>`;
};

/** Whether part z of the screen's own layout shows something (a picture, a film, a whiteboard). */
const filled = (state, s, L, z) => s.layout === L.id && (L.id === 'single' ? !!(s.mediaId || s.boardId) : !!(s.zoneMedia?.[z.id] || boardOf(state, s, z.id)));

/**
 * The flyout for screen s. state: the Grid's state, to mark the parts already showing something
 * (a faint fill), or null not to. labels: each layout's name under it (the Layout dialog). The
 * screen's own layout is outlined.
 */
export function snapPicker(s, { state = null, labels = false } = {}) {
  return `<div class="snap${labels ? ' named' : ''}" role="group" aria-label="Layouts">${Object.values(LAYOUTS).map((L) => `
    <div class="snap-o${s?.layout === L.id ? ' on' : ''}">
      <div class="snap-l" title="${esc(L.label)}" style="grid-template-columns:${L.columns};grid-template-rows:${L.rows}">
        ${L.zones.map((z) => `<button type="button" class="snap-z${state && s && filled(state, s, L, z) ? ' full' : ''}" style="grid-area:${z.area}" data-l="${L.id}" data-z="${z.id}" aria-label="${esc(L.label)}${L.zones.length > 1 ? `: ${esc(z.label)}` : ''}"></button>`).join('')}
      </div>${labels ? `<span>${esc(L.label)}</span>` : ''}
    </div>`).join('')}</div>`;
}

/** fn(layoutId, zoneId, button) when a part in el's flyouts is tapped. */
export function onSnap(el, fn) {
  el.addEventListener('click', (e) => {
    const b = e.target.closest('.snap-z');
    if (b && el.contains(b)) fn(b.dataset.l, b.dataset.z, b);
  });
}
