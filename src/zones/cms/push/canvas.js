// The Grid's canvas (the console's middle): a grid you pan (drag, arrow keys) and zoom (wheel,
// the navigator), bounded round a 1920 × 1080 screen box at its origin (the lime frame: what
// fits one screen). Round it, as in drava-grid's canvas:
//  - top left, the pen: Select, Pen (its size, 17 colours, line, box and ellipse) and Eraser;
//    then Undo, Reset canvas and Redo
//  - down each side, the rails: Open (files from this device); Whiteboard, Note and Scan to send
//    files; Browser, YouTube, Mail and the drives
//  - top right, Screens (the connected screens, and which edge each is on), Cast, Invite and the
//    canvas key (the whole canvas: click or drag to go there)
//  - bottom left, Save as PDF; bottom right, Environment (the room's lights, envsheet.js) and Home.
// On it, cards: media, sticky notes and whiteboards. Select one for its controls (they stay
// one size as you zoom): its name, ×, a grip, Send to, its tools (snapshot, fill the view, pen,
// lock…) and a resize handle. To show a media card on a screen, as in the Grid: carry it out past
// an edge with a screen (a tenth of it out), drop it on the screen's place on the edge, or throw it
// there (it glides, and goes when it gets a tenth out). A small move just moves it.
// A video live on a screen gets that screen's controls on the card. Hold the canvas itself (0.6 s) to lift it, then throw it at a screen to share the whole canvas there.

import { Mirror, esc, h, icon, typeIcon } from '../app/ui.js';
import { mediaContent } from '../shared/state.js';
import { drawItem, drawStrokes } from './board.js';
import { MARKS } from './chrome.js';
import { layoutThumb, onSnap, snapPicker } from './snap.js';
import { BOARD_COLOR, EDGES, EDGE_LABELS, NOTE_COLOR, ZONES, baseId, isLocal, pushable, zoneOf } from './state.js';

/** The screens grouped by zone, as the Nex lists them; screens added here (no zone) last. */
const byZone = (app) => [...ZONES.map((z) => ({ label: z.label, list: app.state.screens.filter((s) => s.zone === z.id) })),
  { label: 'Added here', list: app.state.screens.filter((s) => !ZONES.some((z) => z.id === s.zone)) }].filter((g) => g.list.length);

const FRAME = { w: 1920, h: 1080 };                       // the screen box round the origin
const BOUND = Math.sqrt(30);                              // the canvas reaches this many frames each way
const BOUNDS = { x: -960 * BOUND, y: -540 * BOUND, w: 1920 * BOUND, h: 1080 * BOUND };
const MAX_ZOOM = 4;
const LIFT_MS = 600, LIFT_SLOP = 8;                       // hold the canvas this long, this still, to lift it
// Pushing a card, as the Grid does it (features/canvas/motion.ts): it goes to a screen when it sticks
// out arm (10 %) of its size past an edge with one, while carried or gliding after a throw; let go
// faster than speed (screen px a ms, over the last recent ms of the drag) it's a throw, and glides
// with friction (decay per ms), off the edges with no screen (rest px from them), until it stops.
const THROW = { arm: 0.1, speed: 0.5, recent: 80, stale: 60, decay: 0.996, stop: 0.005, rest: 12, bounce: 0.5 };
// The Grid's pen colours, as its palette lays them out.
const COLORS = ['#0f172a', '#6b7280', '#d1d5db', '#ffffff', '#92400e', '#ec4899', '#e11d48', '#ea580c', '#f59e0b', '#facc15', '#84cc16', '#16a34a', '#0d9488', '#06b6d4', '#2563eb', '#4f46e5', '#9333ea'];
const KEY = { w: 184, h: 104 };                           // the canvas key

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const fmt = (s) => (Number.isFinite(s) ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}` : '0:00');
const tip = (title, text) => `data-tip="${esc(title)}" data-tip-text="${esc(text)}" aria-label="${esc(title)}"`;

export function initCanvas(app, el) {
  el.innerHTML = `
    <div class="pc-grid minor" aria-hidden="true"></div>
    <div class="pc-grid major" aria-hidden="true"></div>
    <div class="pc-lift">
      <div class="pc-world">
        <div class="pc-bounds" aria-hidden="true"></div>
        <div class="pc-frame" aria-hidden="true"></div>
        <svg class="pc-ink" aria-hidden="true"></svg>
      </div>
    </div>
    <p class="pc-empty">Drag media here from the library, then drop or throw it on a screen.</p>
    <p class="pc-hint" hidden></p>
    <div class="pc-tl">
      <div class="pc-box" role="toolbar" aria-label="Pen">
        <button type="button" class="eb" data-mode="select" ${tip('Select', 'Move, resize and select cards. A pen still writes.')}>${icon('MousePointer2')}</button>
        <button type="button" class="eb" data-mode="pen" ${tip('Pen', 'Write on the canvas or a card. Tap again for its size, colour and shapes.')}>${icon('Pencil')}</button>
        <button type="button" class="eb" data-mode="eraser" ${tip('Eraser', 'Rub out writing. Tap again for its size.')}>${icon('Eraser')}</button>
      </div>
      <div class="pc-box" role="toolbar" aria-label="History">
        <button type="button" class="eb" data-act="undo" ${tip('Undo', 'Take back the last stroke.')}>${icon('Undo2')}</button>
        <button type="button" class="eb" data-act="reset" ${tip('Reset canvas', 'Clear every card and all the writing.')}>${icon('RotateCcw')}</button>
        <button type="button" class="eb" data-act="redo" ${tip('Redo', 'Put back what you took back.')}>${icon('Redo2')}</button>
      </div>
      <button type="button" class="pc-sharing" data-act="sharing" hidden></button>
    </div>
    <div class="pc-rail left"><div role="toolbar" aria-label="Canvas menu"></div></div>
    <div class="pc-rail right"><div role="toolbar" aria-label="Canvas menu"></div></div>
    <div class="pc-tr">
      <button type="button" class="cb" data-act="screens" ${tip('Screens', 'The screens connected to this canvas, and the edge each one is on.')}>${icon('Monitor')}</button>
      <button type="button" class="cb" data-act="cast" ${tip('Cast', 'Show a laptop or a phone on the canvas. Works on the Grid in the room.')}>${icon('Cast')}</button>
      <button type="button" class="cb" data-act="invite" ${tip('Invite', 'Invite people to this canvas with a link and a PIN.')}>${icon('UserPlus')}</button>
      <div class="pc-key" role="img" aria-label="Canvas key: click or drag to go there"></div>
    </div>
    <div class="pc-bl"><button type="button" class="cb" data-act="pdf" ${tip('Save as PDF', 'Save the canvas, or what you see of it, as a PDF in Media.')}>${icon('FileDown')}</button></div>
    <div class="pc-nav" role="group" aria-label="View">
      <button type="button" class="cb" data-act="env" ${tip('Environment', 'The room’s lights: switch them, dim them, colour them, or set a mode.')}>${icon('Lightbulb')}</button>
      <button type="button" class="cb" data-zoom="0" ${tip('Home', 'Back to the screen box in the middle of the canvas.')}>${icon('House')}</button>
    </div>`;

  const $ = (s) => el.querySelector(s);
  const world = $('.pc-world'), lift = $('.pc-lift'), inkSvg = $('.pc-ink');
  const minor = $('.pc-grid.minor'), major = $('.pc-grid.major');
  // The canvas's size and its place on the page, read when they change (the ResizeObserver below, a
  // press, the window resizing), not on every frame or pointer move: read just after a style change,
  // either makes the browser lay the whole page out there and then.
  let box = { w: el.clientWidth, h: el.clientHeight };
  let pageRect = null;
  const size = () => box;
  const rect = () => (pageRect ??= el.getBoundingClientRect());
  addEventListener('resize', () => { pageRect = null; });
  let view = app.state.view ?? null;
  let homed = !view;   // still on the home view: it follows the canvas's size until someone moves it
  let selected = null;
  const folded = new Set();
  const canvasLocked = () => !!app.openCanvas()?.locked;
  const locked = (it) => !!it.locked || canvasLocked();

  /* ---- the view ---- */

  /** Home: the screen box in the middle, filling the canvas. */
  const home = () => {
    const { w, h: hh } = size();
    return { x: w / 2, y: hh / 2, scale: 0.95 * Math.min(w / FRAME.w, hh / FRAME.h) };
  };
  const minScale = () => { const { w, h: hh } = size(); return Math.max(w / BOUNDS.w, hh / BOUNDS.h, 0.05); };
  /** Keep the view inside the canvas's bounds. */
  function bound(v) {
    const { w, h: hh } = size();
    const scale = clamp(v.scale, minScale(), MAX_ZOOM);
    const fit = (p, b0, bw, len) => { const hi = -b0 * scale, lo = len - (b0 + bw) * scale; return lo > hi ? (lo + hi) / 2 : clamp(p, lo, hi); };
    return { scale, x: fit(v.x, BOUNDS.x, BOUNDS.w, w), y: fit(v.y, BOUNDS.y, BOUNDS.h, hh) };
  }
  const toWorld = (cx, cy) => { const r = rect(); return { x: (cx - r.left - view.x) / view.scale, y: (cy - r.top - view.y) / view.scale }; };
  const centre = () => { const { w, h: hh } = size(); return { x: (w / 2 - view.x) / view.scale, y: (hh / 2 - view.y) / view.scale }; };

  /** Draw the view: at most once a frame, however many pointer or wheel events come in. */
  let frame = 0, settle = 0;
  function scheduleView() {
    el.classList.add('moving');
    clearTimeout(settle);
    settle = setTimeout(() => el.classList.remove('moving'), 160);
    if (!frame) frame = requestAnimationFrame(() => { frame = 0; applyView(); });
  }
  let gridAt = { s: null, w: 0, h: 0 };   // the zoom and canvas size the grid's squares were last set for
  function applyView() {
    const { w, h: hh } = size();
    if (!w) return;
    view = bound(view ?? home());
    const s = view.scale;
    world.style.transform = `translate(${view.x}px, ${view.y}px) scale(${s})`;
    // The grid: fine squares that fade as you zoom out, every fifth line stronger.
    const R = 24 * 5 ** Math.max(0, Math.ceil(Math.log(12 / (24 * s)) / Math.log(5))) * s, P = R * 5;
    if (s !== gridAt.s || w !== gridAt.w || hh !== gridAt.h) {
      // Only when the zoom (or the canvas's size) changes: what restyles every card's controls (--iz)
      // and what repaints the grid. Its layers are one big square larger than the canvas each way.
      gridAt = { s, w, h: hh };
      world.style.setProperty('--iz', String(1 / s));
      minor.style.backgroundSize = `${R}px ${R}px`;
      minor.style.opacity = String(clamp((R - 12) / 12, 0, 1));
      major.style.backgroundSize = `${P}px ${P}px`;
      minor.style.width = major.style.width = `${w + P}px`;
      minor.style.height = major.style.height = `${hh + P}px`;
    }
    // Panning moves the grid's layers by less than one big square (a whole number of small ones, so
    // both sets of lines stay where they belong): a move the browser makes without repainting.
    const wrap = (v) => ((v % P) + P) % P - P;
    minor.style.transform = major.style.transform = `translate3d(${wrap(view.x).toFixed(2)}px, ${wrap(view.y).toFixed(2)}px, 0)`;
    const c = centre();
    app.act.setShareView({ cx: c.x, cy: c.y, w: w / s, h: hh / s, s });   // s: the zoom, for the screens' grid (board.js)
    moveKeyView();
  }
  let viewTimer = 0;
  const keepView = () => { clearTimeout(viewTimer); viewTimer = setTimeout(() => { app.state.view = view; app.sync(); }, 400); };
  const setView = (v) => { view = v; homed = false; scheduleView(); keepView(); };
  function zoomAt(f, cx, cy) {
    const r = rect(), px = cx - r.left, py = cy - r.top;
    const scale = clamp(view.scale * f, minScale(), MAX_ZOOM), k = scale / view.scale;
    setView({ x: px - (px - view.x) * k, y: py - (py - view.y) * k, scale });
  }
  const centerOn = (x, y) => { const { w, h: hh } = size(); setView({ ...view, x: w / 2 - x * view.scale, y: hh / 2 - y * view.scale }); };
  /** Fill the view with a card (its Scan tool). */
  const fit = (it) => { const { w, h: hh } = size(); const scale = 0.9 * Math.min(w / it.w, hh / it.h); setView({ scale, x: w / 2 - (it.x + it.w / 2) * scale, y: hh / 2 - (it.y + it.h / 2) * scale }); };

  el.addEventListener('wheel', (e) => {
    if (e.target.closest('.pc-rail > div, .pc-note:focus')) return;
    e.preventDefault();
    if (e.ctrlKey || Math.abs(e.deltaY) >= Math.abs(e.deltaX)) zoomAt(Math.exp(-e.deltaY * 0.0015), e.clientX, e.clientY);
    else setView({ ...view, x: view.x - e.deltaX });
  }, { passive: false });
  el.addEventListener('keydown', (e) => {
    if (e.target.closest('textarea, input')) return;
    if ((e.key === 'Delete' || e.key === 'Backspace') && selected) {
      const it = app.state.items.find((i) => i.id === selected);
      if (it && !locked(it)) { e.preventDefault(); app.act.removeCard(it.id); }
      return;
    }
    const d = { ArrowLeft: [60, 0], ArrowRight: [-60, 0], ArrowUp: [0, 60], ArrowDown: [0, -60] }[e.key];
    if (!d || e.target !== el) return;
    e.preventDefault();
    setView({ ...view, x: view.x + d[0], y: view.y + d[1] });
  });
  // Bottom right: Environment, and Home (the Grid's navigator is Home alone; the wheel and a pinch zoom).
  $('.pc-nav').addEventListener('click', (e) => {
    if (e.target.closest('[data-act="env"]')) { app.openEnvironment(); return; }
    if (e.target.closest('[data-zoom="0"]')) { setView(home()); homed = true; app.signal({ name: 'home' }); }
  });
  new ResizeObserver(() => {
    box = { w: el.clientWidth, h: el.clientHeight };
    pageRect = null;
    if (homed) view = home();
    applyView();
  }).observe(el);

  /* ---- tooltips (the Grid's hover cards on the rails and corners) ---- */

  const tipEl = h('<div class="pc-tip" role="tooltip" hidden><b></b><p></p></div>');
  document.body.append(tipEl);
  el.addEventListener('pointerover', (e) => {
    const b = e.target.closest('[data-tip]');
    if (!b || e.pointerType === 'touch') return;
    tipEl.querySelector('b').textContent = b.dataset.tip;
    tipEl.querySelector('p').textContent = b.dataset.tipText ?? '';
    tipEl.hidden = false;
    const r = b.getBoundingClientRect(), tw = tipEl.offsetWidth, th = tipEl.offsetHeight;
    const rail = b.closest('.pc-rail');
    let x = r.left, y = r.bottom + 8;
    if (rail?.classList.contains('left')) { x = r.right + 10; y = r.top + r.height / 2 - th / 2; }
    if (rail?.classList.contains('right')) { x = r.left - tw - 10; y = r.top + r.height / 2 - th / 2; }
    if (b.closest('.pc-bl')) y = r.top - th - 8;
    if (b.closest('.pc-nav')) { x = r.right - tw; y = r.top - th - 8; }
    tipEl.style.left = `${clamp(x, 8, innerWidth - tw - 8)}px`;
    tipEl.style.top = `${clamp(y, 8, innerHeight - th - 8)}px`;
  });
  el.addEventListener('pointerout', (e) => { if (e.target.closest('[data-tip]')) tipEl.hidden = true; });
  el.addEventListener('pointerdown', () => { tipEl.hidden = true; }, true);

  /* ---- cards ---- */

  const cards = new Map();   // card id → { el, mirror }
  // A film on a card plays only while the card is in view: one panned off the canvas stops decoding.
  const onView = new IntersectionObserver((entries) => {
    for (const e of entries) {
      const c = cards.get(e.target.dataset.card);
      if (!c) continue;
      c.inView = e.isIntersecting;
      const v = c.mirror?.video;
      if (v) { if (c.inView) v.play().catch(() => {}); else v.pause(); }
    }
  }, { root: el });

  function cardMarkup(it) {
    return `<div class="pc-body">${it.kind === 'note' ? '<textarea class="pc-note" placeholder="Type a note…" aria-label="Note" spellcheck="false"></textarea>' : ''}
        <svg class="pc-card-ink" preserveAspectRatio="none"></svg><div class="pc-vc" hidden></div></div>
      <div class="pc-cc pc-cname"><span></span><span class="pc-live" hidden></span></div>
      <button type="button" class="pc-cc pc-sq pc-cx" data-act="remove-card" aria-label="Remove from canvas" title="Remove from canvas">${icon('X')}</button>
      <span class="pc-cc pc-sq pc-cgrip" title="Drag to move">${icon('GripVertical')}</span>
      ${!pushable(it) ? '' : `<button type="button" class="pc-cc pc-sq pc-csend" data-act="send" aria-label="Send to a screen" title="Send to a screen">${icon('Monitor')}</button>`}
      <button type="button" class="pc-cc pc-sq pc-cfold" data-act="fold" aria-label="Show or hide the card's tools" title="Tools">${icon('ChevronUp')}</button>
      <div class="pc-cc pc-ctools" role="toolbar" aria-label="Card tools"></div>
      <span class="pc-cc pc-sq pc-resize" title="Resize">${icon('MoveDiagonal2')}</span>
      <i class="pc-tab t"></i><i class="pc-tab b"></i><i class="pc-tab l"></i><i class="pc-tab r"></i>`;
  }

  function tools(it) {
    const mode = app.ui.mode, lk = locked(it);
    const b = (t, ico, title, extra = '') => `<button type="button" data-tool="${t}" title="${esc(title)}" aria-label="${esc(title)}" ${extra}>${icon(ico)}</button>`;
    return [
      b('select', 'MousePointer2', 'Select', mode === 'select' ? 'class="lit"' : ''),
      b('snap', 'Camera', 'Take snapshot'),
      b('focus', 'Scan', 'Fill the view'),
      b('pen', 'Pencil', 'Write on it', mode === 'pen' ? 'class="lit"' : ''),
      b('lock', lk ? 'Lock' : 'LockOpen', lk ? 'Unlock' : 'Lock', canvasLocked() ? 'disabled' : ''),
      ...(isLocal(it) ? [] : [b('reload', 'RotateCw', 'Reload'), b('crop', 'Crop', 'Crop'), b('preview', 'FileText', 'Open')]),
    ].join('');
  }

  function renderCards() {
    const { state } = app;
    const keep = new Set(state.items.map((i) => i.id));
    for (const [id, c] of cards) if (!keep.has(id)) { onView.unobserve(c.el); c.mirror?.destroy(); c.el.remove(); cards.delete(id); }
    if (selected && !keep.has(selected)) selected = null;
    for (const it of state.items) {
      const m = isLocal(it) ? null : app.media(it.mediaId);
      if (!isLocal(it) && !m) continue;
      let c = cards.get(it.id);
      if (!c) {
        const cel = h(`<div class="pc-card ${it.kind ?? 'media'}" data-card="${esc(it.id)}">${cardMarkup(it)}</div>`);
        c = { el: cel, mirror: m ? new Mirror(document.createElement('div')) : null };
        if (c.mirror) cel.querySelector('.pc-body').prepend(c.mirror.el);
        cards.set(it.id, c);
        world.append(cel);
      }
      Object.assign(c.el.style, { left: `${it.x}px`, top: `${it.y}px`, width: `${it.w}px`, height: `${it.h}px` });
      if (it.color) c.el.style.setProperty('--c', it.color);
      const name = m ? m.name : it.kind === 'note' ? 'Note' : 'Whiteboard';
      // The name and the live chip are written only when they change (every change draws every card).
      const nameHtml = `${m ? typeIcon(m.type, 'ico xs') : ''} ${esc(name)}`;
      if (c.name !== nameHtml) {
        const nm = c.el.querySelector('.pc-cname > span');
        nm.innerHTML = nameHtml;
        nm.title = name;
        c.name = nameHtml;
      }
      // Live on a screen (and the screens linked with it), while it still shows this media.
      const on = it.liveOn && app.screen(it.liveOn);
      // A whiteboard: every screen (or part of one) showing it.
      const live = it.kind === 'board'
        ? state.screens.filter((s) => !s.blanked && !state.share.includes(s.id) && (s.layout === 'single' ? s.boardId === it.id : Object.values(s.zoneBoards ?? {}).includes(it.id))).map((s) => s.name)
        : m && on && !on.blanked && (on.mediaId === it.mediaId || Object.values(on.zoneMedia ?? {}).includes(it.mediaId)) ? [on.name, ...app.linkedWith(on.id).map((x) => app.screen(x)?.name).filter(Boolean)] : [];
      const chipHtml = live.length ? `<i></i>Live on ${esc(live.join(', '))}` : '';
      if (c.chip !== chipHtml) {
        const chip = c.el.querySelector('.pc-live');
        chip.hidden = !live.length;
        chip.innerHTML = chipHtml;
        chip.title = live.length ? `What you do on this card happens on ${live.map((x) => `“${x}”`).join(', ')}` : '';
        c.chip = chipHtml;
      }
      c.el.classList.toggle('is-live', live.length > 0);
      c.el.classList.toggle('selected', selected === it.id);
      c.el.classList.toggle('locked', locked(it));
      c.el.classList.toggle('folded', folded.has(it.id));
      const th = tools(it);
      if (c.tools !== th) { c.el.querySelector('.pc-ctools').innerHTML = th; c.tools = th; }
      const note = c.el.querySelector('.pc-note');
      if (note && document.activeElement !== note) note.value = it.text ?? '';
      if (c.mirror) {
        c.mirror.show({ ...mediaContent(m), muted: true });
        // A new film on the card: measured again (the observer answers on the next frame), so one
        // out of view stops at once instead of playing until the card is next moved.
        if (c.mirror.video !== c.video) {
          c.video = c.mirror.video;
          if (c.video) { onView.unobserve(c.el); onView.observe(c.el); }
        }
      }
      drawCardInk(c, it);
      if (m) videoControls(c, it, m, live.length ? on : null);
    }
    $('.pc-empty').hidden = state.items.length > 0;
  }

  function drawCardInk(c, it) {
    const list = app.state.ink.cards[it.id] ?? [];
    const k = `${it.w}x${it.h}:${list.length}:${list.at(-1)?.points.length ?? 0}`;
    if (c.ink === k) return;   // nothing new to draw
    c.ink = k;
    const svg = c.el.querySelector('.pc-card-ink');
    svg.setAttribute('viewBox', `0 0 ${it.w} ${it.h}`);
    svg.innerHTML = list.map((s) => path(s, (x, y) => [x * it.w, y * it.h], it.w)).join('');
  }

  /** A pen stroke as an SVG path; to() maps its points, k its width. */
  function path(s, to, k) {
    const d = s.points.map((p, i) => { const [x, y] = to(p[0], p[1]); return `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`; }).join(' ');
    return `<path d="${d}${s.points.length === 1 ? ' l0.01 0' : ''}" stroke="${s.color}" stroke-width="${(s.width * k).toFixed(2)}" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`;
  }

  /** A video live on a screen: that screen's play, position and sound, on the card. */
  function videoControls(c, it, m, screen) {
    const vc = c.el.querySelector('.pc-vc');
    const show = m.type === 'video' && screen && app.isOnline(screen.id);
    vc.hidden = !show;
    if (!show) return;
    const st = app.videoState.get(screen.id) ?? { playing: true, time: 0, duration: 0, muted: screen.muted, volume: 1 };
    if (!vc.firstChild) {
      vc.innerHTML = `<button type="button" class="pc-vb" data-v="play"></button><span class="pc-vt" data-v="time"></span>
        <input type="range" class="pc-vr" data-v="seek" min="0" max="1000" aria-label="Position on the screen"><span class="pc-vt dim" data-v="dur"></span>
        <button type="button" class="pc-vb" data-v="mute"></button><input type="range" class="pc-vr vol" data-v="volume" min="0" max="100" aria-label="Volume on the screen">`;
      vc.addEventListener('pointerdown', (e) => e.stopPropagation());
      vc.addEventListener('click', (e) => {
        const v = e.target.closest('[data-v]')?.dataset.v;
        const s = app.videoState.get(vc.dataset.screen) ?? {};
        if (v === 'play') app.act.video(vc.dataset.screen, s.playing === false ? 'play' : 'pause');
        if (v === 'mute') app.act.video(vc.dataset.screen, s.muted ? 'unmute' : 'mute');
      });
      vc.addEventListener('input', (e) => {
        const v = e.target.dataset.v, s = app.videoState.get(vc.dataset.screen) ?? {};
        if (v === 'seek' && s.duration) app.act.video(vc.dataset.screen, 'seek', (e.target.value / 1000) * s.duration);
        if (v === 'volume') app.act.video(vc.dataset.screen, 'volume', e.target.value / 100);
      });
    }
    vc.dataset.screen = screen.id;
    // Each screen reports its video twice a second: only what changed is written.
    const play = vc.querySelector('[data-v="play"]'), mute = vc.querySelector('[data-v="mute"]');
    const pk = st.playing === false ? 'Play' : 'Pause', mk = st.muted ? 'VolumeX' : 'Volume2';
    if (play.dataset.k !== pk) {
      play.dataset.k = pk;
      play.innerHTML = icon(pk, 'ico sm');
      play.setAttribute('aria-label', pk === 'Play' ? 'Play on the screen' : 'Pause on the screen');
    }
    if (mute.dataset.k !== mk) {
      mute.dataset.k = mk;
      mute.innerHTML = icon(mk, 'ico sm');
      mute.setAttribute('aria-label', st.muted ? 'Unmute the screen' : 'Mute the screen');
    }
    const text = (sel, t) => { const n = vc.querySelector(sel); if (n.textContent !== t) n.textContent = t; };
    text('[data-v="time"]', fmt(st.time));
    text('[data-v="dur"]', fmt(st.duration));
    const seek = vc.querySelector('[data-v="seek"]');
    if (document.activeElement !== seek) seek.value = st.duration ? String(Math.round((st.time / st.duration) * 1000)) : '0';
    const vol = vc.querySelector('[data-v="volume"]');
    if (document.activeElement !== vol) vol.value = String(Math.round((st.muted ? 0 : st.volume ?? 1) * 100));
  }

  let inkKey = '';
  function drawCanvasInk() {
    const list = app.state.ink.canvas;
    const k = `${list.length}:${list[0]?.points.length ?? 0}:${list.at(-1)?.points.length ?? 0}`;
    if (k === inkKey) return;
    inkKey = k;
    inkSvg.innerHTML = list.map((s) => path(s, (x, y) => [x, y], 1)).join('');
  }

  /* ---- dropping and throwing ---- */

  /** The slot under a point: { id, zone, edge, el } for a screen on an edge, or null. */
  function slotAt(x, y) {
    const s = document.elementFromPoint(x, y)?.closest('.pc-slot.on');
    return s ? { id: s.dataset.screen, zone: s.dataset.zone || null, edge: s.dataset.edge, el: s } : null;
  }
  /** The screen on an edge in line with a point (client px): { edge, id, zone }, id null when the edge has none. */
  function edgeTarget(e, edge) {
    if (!edge || !app.state.slots[edge]) return null;
    const r = rect();
    const list = app.state.slots[edge];
    const t = edge === 'top' ? (e.clientX - r.left) / r.width : (e.clientY - r.top) / r.height;
    const entry = list[clamp(Math.floor(t * list.length), 0, list.length - 1)] ?? list.find(Boolean) ?? null;
    return { edge, id: entry ? baseId(entry) : null, zone: entry ? zoneOf(entry) ?? null : null };
  }
  /** What's in view of the canvas, in canvas units. */
  const viewBounds = () => { const r = rect(); return { left: -view.x / view.scale, top: -view.y / view.scale, right: (r.width - view.x) / view.scale, bottom: (r.height - view.y) / view.scale }; };
  /**
   * The screen a card at its place now would go to: the edge it sticks out of furthest, if that's
   * at least THROW.arm of its size and the edge has a screen (in line with the card's middle).
   */
  function armedTarget(it) {
    const b = viewBounds();
    const sides = [['left', (b.left - it.x) / it.w], ['right', (it.x + it.w - b.right) / it.w], ['top', (b.top - it.y) / it.h], ['bottom', (it.y + it.h - b.bottom) / it.h]];
    const [edge, frac] = sides.reduce((a, c) => (c[1] > a[1] ? c : a));
    if (frac < THROW.arm || !app.state.slots[edge]) return null;
    const r = rect();
    const mid = { clientX: r.left + view.x + (it.x + it.w / 2) * view.scale, clientY: r.top + view.y + (it.y + it.h / 2) * view.scale };
    const at = edgeTarget(mid, edge);
    return at?.id ? at : null;
  }
  /** An edge a card can go out through (one with a screen on it). */
  const openEdge = (edge) => (app.state.slots[edge] ?? []).some(Boolean);
  /** How fast the pointer was going as it let go (screen px a ms): only its last moments; none if it had stopped. */
  function releaseSpeed(samples, now) {
    const recent = samples.filter(([ts]) => samples[samples.length - 1][0] - ts <= THROW.recent);
    const first = recent[0], last = recent[recent.length - 1];
    if (!first || first === last || now - last[0] > THROW.stale) return [0, 0];
    const dt = last[0] - first[0] || 1;
    return [(last[1] - first[1]) / dt, (last[2] - first[2]) / dt];
  }
  const gliding = new Map();   // card id → stop(), while it glides
  /**
   * Let go fast: the card glides with friction, bounces off the edges with no screen, and goes to a
   * screen if it gets THROW.arm past an edge with one; where it comes to rest part-way out, it eases
   * back into view.
   */
  function glide(it, cel, v) {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { app.commit(); return; }
    const vel = { x: v[0] / view.scale, y: v[1] / view.scale };   // canvas units a ms
    let last = performance.now(), raf = 0;
    const stop = () => { cancelAnimationFrame(raf); gliding.delete(it.id); };
    gliding.set(it.id, () => { stop(); app.commit(); });
    const tick = (now) => {
      const dt = Math.min(now - last, 32);
      last = now;
      it.x += vel.x * dt;
      it.y += vel.y * dt;
      const k = Math.pow(THROW.decay, dt);
      vel.x *= k; vel.y *= k;
      const moving = Math.hypot(vel.x, vel.y) > THROW.stop;
      const t = armedTarget(it);
      if (t) {
        stop();
        place(it, cel);
        settleInView(it, cel);
        app.act.push(t.id, it.mediaId, { cardId: it.id, zoneId: t.zone, via: 'throw' });
        return;
      }
      // Off the walls with no screen (an item wider than the view just glides).
      const b = viewBounds(), m = THROW.rest / view.scale;
      if (it.w + 2 * m < b.right - b.left) {
        if (it.x < b.left + m && !openEdge('left')) { it.x = b.left + m; vel.x = Math.abs(vel.x) * THROW.bounce; }
        else if (it.x + it.w > b.right - m && !openEdge('right')) { it.x = b.right - m - it.w; vel.x = -Math.abs(vel.x) * THROW.bounce; }
      }
      if (it.h + 2 * m < b.bottom - b.top) {
        if (it.y < b.top + m && !openEdge('top')) { it.y = b.top + m; vel.y = Math.abs(vel.y) * THROW.bounce; }
        else if (it.y + it.h > b.bottom - m) { it.y = b.bottom - m - it.h; vel.y = -Math.abs(vel.y) * THROW.bounce; }
      }
      place(it, cel);
      if (moving) { raf = requestAnimationFrame(tick); return; }
      stop();
      settleInView(it, cel);
      app.commit();
    };
    raf = requestAnimationFrame(tick);
  }
  const place = (it, cel) => { it.x = Math.round(it.x * 10) / 10; it.y = Math.round(it.y * 10) / 10; Object.assign(cel.style, { left: `${it.x}px`, top: `${it.y}px` }); };
  /** Light up the screen something would go to (only when that changes: it's asked on every move). */
  let lit = '';
  function target(t) {
    const key = t?.id ? `${t.id}#${t.zone ?? ''}` : '';
    if (key === lit) return;
    lit = key;
    el.ownerDocument.querySelectorAll('.pc-slot.drop').forEach((s) => s.classList.remove('drop'));
    if (!t?.id) return;
    const sel = t.zone ? `.pc-slot.on[data-screen="${CSS.escape(t.id)}"][data-zone="${CSS.escape(t.zone)}"]` : `.pc-slot.on[data-screen="${CSS.escape(t.id)}"]`;
    el.ownerDocument.querySelectorAll(sel).forEach((s) => s.classList.add('drop'));
  }
  /** A card let go partly outside the canvas: ease it back in, a margin from the edge. */
  function settleInView(it, cel) {
    const r = rect(), c = cel.getBoundingClientRect(), pad = 16;
    const shift = (lo, hi, min, max) => (hi - lo > max - min - 2 * pad ? min + pad - lo : lo < min + pad ? min + pad - lo : hi > max - pad ? max - pad - hi : 0);
    const dx = shift(c.left, c.right, r.left, r.right), dy = shift(c.top, c.bottom, r.top, r.bottom);
    if (!dx && !dy) return;
    it.x = Math.round(it.x + dx / view.scale);
    it.y = Math.round(it.y + dy / view.scale);
    cel.classList.add('settling');
    Object.assign(cel.style, { left: `${it.x}px`, top: `${it.y}px` });
    setTimeout(() => cel.classList.remove('settling'), 320);
  }
  const hint = (text) => {
    const p = $('.pc-hint'), t = text ?? '';
    if (p.textContent !== t) p.textContent = t;   // set on every move of a drag: written only when it changes
    if (p.hidden !== !text) p.hidden = !text;
  };

  /* ---- the pen's shapes and the eraser ---- */

  /** The points of a shape from a to b: a line, a box or an ellipse (kept as a stroke, like the Grid's). */
  function shape(kind, [ax, ay], [bx, by]) {
    if (kind === 'line') return [[ax, ay], [bx, by]];
    if (kind === 'rect') return [[ax, ay], [bx, ay], [bx, by], [ax, by], [ax, ay]];
    const cx = (ax + bx) / 2, cy = (ay + by) / 2, rx = Math.abs(bx - ax) / 2, ry = Math.abs(by - ay) / 2;
    return Array.from({ length: 49 }, (_, i) => { const t = (i / 48) * Math.PI * 2; return [cx + rx * Math.cos(t), cy + ry * Math.sin(t)]; });
  }
  /** Distance from p to the segment a–b. */
  const toSeg = ([px, py], [ax, ay], [bx, by]) => {
    const dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy;
    const t = l ? clamp(((px - ax) * dx + (py - ay) * dy) / l, 0, 1) : 0;
    return Math.hypot(px - ax - t * dx, py - ay - t * dy);
  };
  /** The eraser: any stroke (on the canvas or a card) within its reach of the pointer goes. */
  function eraseAt(e) {
    const r = rect(), p = [e.clientX, e.clientY], reach = app.ui.eraser / 2;
    const scr = (x, y) => [r.left + view.x + x * view.scale, r.top + view.y + y * view.scale];
    const lists = [['canvas', app.state.ink.canvas, scr]];
    for (const it of app.state.items) {
      const list = app.state.ink.cards[it.id];
      if (list?.length) lists.push([it.id, list, (x, y) => scr(it.x + x * it.w, it.y + y * it.h)]);
    }
    for (const [key, list, to] of lists) {
      for (const s of list) {
        const pts = s.points.map(([x, y]) => to(x, y));
        const hit = pts.length === 1 ? Math.hypot(p[0] - pts[0][0], p[1] - pts[0][1]) < reach : pts.some((q, i) => i && toSeg(p, pts[i - 1], q) < reach);
        if (hit) { app.act.eraseStroke(key, s); return; }
      }
    }
  }

  /* ---- gestures ---- */

  let g = null;
  el.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || e.target.closest('button, input, select, .pc-nav, .pc-key, .pc-tl, .pc-tr, .pc-bl, .pc-rail, .pc-vc')) return;
    const cel = e.target.closest('.pc-card');
    const it = cel && app.state.items.find((i) => i.id === cel.dataset.card);
    const mode = app.ui.mode;
    // Typing in a note that is already selected.
    if (mode === 'select' && e.target.closest('.pc-note') && selected === it?.id) return;
    // No text selection, no native drag: either would cancel the gesture (pointercancel).
    e.preventDefault();
    pageRect = el.getBoundingClientRect();   // where the canvas is, once for the whole gesture
    getSelection()?.removeAllRanges();
    document.activeElement?.blur?.();
    el.setPointerCapture(e.pointerId);
    el.focus({ preventScroll: true });
    if (mode !== 'select') {
      if (mode === 'eraser') { g = { kind: 'erase' }; eraseAt(e); return; }
      // The pen: on the card under it, else on the canvas.
      const on = it && !e.target.closest('.pc-cc') ? it : null;
      const pt = (ev) => { const w = toWorld(ev.clientX, ev.clientY); return on ? [(w.x - on.x) / on.w, (w.y - on.y) / on.h] : [w.x, w.y]; };
      const stroke = { color: app.ui.color, width: on ? app.ui.size / (on.w * view.scale) : app.ui.size / view.scale, points: [pt(e)] };
      const live = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      Object.entries({ stroke: stroke.color, 'stroke-width': on ? stroke.width * on.w : stroke.width, fill: 'none', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }).forEach(([k, v]) => live.setAttribute(k, v));
      (on ? cel.querySelector('.pc-card-ink') : inkSvg).append(live);
      g = { kind: 'pen', stroke, live, on, pt, start: pt(e) };
      return;
    }
    if (it && e.target.closest('.pc-resize')) {
      if (!locked(it)) g = { kind: 'resize', it, cel, sx: e.clientX, sy: e.clientY, w: it.w, h: it.h };
      return;
    }
    if (it) {
      gliding.get(it.id)?.();
      select(it.id);
      app.state.items = [...app.state.items.filter((i) => i !== it), it];   // on top
      world.append(cel);
      if (locked(it)) return;
      g = { kind: 'move', it, cel, sx: e.clientX, sy: e.clientY, x: it.x, y: it.y, samples: [[performance.now(), e.clientX, e.clientY]] };
      return;
    }
    select(null);
    g = { kind: 'press', sx: e.clientX, sy: e.clientY, x: view.x, y: view.y };
    // Held still: the canvas lifts, to be thrown at a screen.
    g.timer = setTimeout(() => { if (g?.kind === 'press') { g.kind = 'lift'; el.classList.add('lifted'); hint('Throw toward a screen on the left, right or top to share this canvas with it'); navigator.vibrate?.(15); } }, LIFT_MS);
  });

  el.addEventListener('pointermove', (e) => {
    if (!g) return;
    const dx = e.clientX - g.sx, dy = e.clientY - g.sy;
    if (g.kind === 'pen') {
      const p = g.pt(e);
      if (app.ui.shape === 'free') {
        const last = g.stroke.points[g.stroke.points.length - 1];
        if (Math.hypot(p[0] - last[0], p[1] - last[1]) > (g.on ? 0.002 : 1 / view.scale)) g.stroke.points.push(p);
      } else g.stroke.points = shape(app.ui.shape, g.start, p);
      // Free strokes grow by a segment; shapes are redrawn whole.
      const to = g.on ? (x, y) => [x * g.on.w, y * g.on.h] : (x, y) => [x, y];
      const pts = g.stroke.points;
      if (app.ui.shape === 'free' && g.d && pts.length > 1) { const [x, y] = to(...pts[pts.length - 1]); if (pts.length !== g.n) g.d += ` L${x.toFixed(1)} ${y.toFixed(1)}`; }
      else g.d = pts.map((q, i) => { const [x, y] = to(...q); return `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`; }).join(' ');
      g.n = pts.length;
      g.live.setAttribute('d', g.d);
      return;
    }
    if (g.kind === 'erase') { eraseAt(e); return; }
    if (g.kind === 'press') {
      if (Math.hypot(dx, dy) > LIFT_SLOP) { clearTimeout(g.timer); g.kind = 'pan'; el.classList.add('grabbing'); }
      else return;
    }
    if (g.kind === 'pan') { setView({ ...view, x: g.x + dx, y: g.y + dy }); return; }
    if (g.kind === 'lift') {
      lift.style.transform = `translate(${dx}px, ${dy}px) scale(0.97)`;
      const r = rect();
      const ax = Math.abs(dx) / r.width, ay = Math.abs(dy) / r.height;
      const dir = ax >= ay ? (ax >= 0.05 ? (dx < 0 ? 'left' : 'right') : null) : ay >= 0.05 && dy < 0 ? 'top' : null;
      g.target = dir ? edgeTarget(e, dir) : null;
      target(g.target);
      return;
    }
    if (g.kind === 'resize') {
      // Media keeps its shape; a note or a whiteboard stretches.
      g.it.w = Math.max(160, Math.round(g.w + dx / view.scale));
      g.it.h = isLocal(g.it) ? Math.max(120, Math.round(g.h + dy / view.scale)) : Math.round((g.it.w * g.h) / g.w);
      Object.assign(g.cel.style, { width: `${g.it.w}px`, height: `${g.it.h}px` });
      return;
    }
    // Moving a card. What's under the pointer is looked up before anything moves: asked after the
    // card's move, it would make the browser lay the page out there and then, on every move.
    const local = !pushable(g.it);   // a note stays on the canvas
    const over = local ? null : slotAt(e.clientX, e.clientY);
    g.moved ||= Math.hypot(dx, dy) > 4;
    g.it.x = Math.round(g.x + dx / view.scale);
    g.it.y = Math.round(g.y + dy / view.scale);
    Object.assign(g.cel.style, { left: `${g.it.x}px`, top: `${g.it.y}px` });
    g.cel.classList.add('lifted');
    if (local) return;
    g.samples.push([performance.now(), e.clientX, e.clientY]);
    while (g.samples.length > 2 && g.samples[g.samples.length - 1][0] - g.samples[0][0] > THROW.recent) g.samples.shift();
    hint('Push it past an edge onto a screen, drop it on one, or throw it at one');
    // A screen's place on an edge under the pointer, or an edge it sticks out of far enough (worked
    // out from the card's place and the canvas's, without asking the page).
    g.target = over ?? armedTarget(g.it);
    target(g.target);
  });

  const end = (e) => {
    if (!g) return;
    const d = g;
    g = null;
    clearTimeout(d.timer);
    el.classList.remove('grabbing', 'lifted');
    hint(null);
    target(null);
    if (d.kind === 'pen') {
      d.live.remove();
      if (e.type === 'pointerup') app.act.addStroke(d.on ? d.on.id : 'canvas', d.stroke);
      return;
    }
    if (d.kind === 'erase' || d.kind === 'press') return;
    if (d.kind === 'pan') { keepView(); return; }
    if (d.kind === 'lift') {
      lift.classList.add('settling');
      lift.style.transform = '';
      setTimeout(() => lift.classList.remove('settling'), 300);
      if (d.target?.id && e.type === 'pointerup') app.act.share(d.target.id);
      return;
    }
    if (d.kind === 'resize') { app.commit(); app.signal({ name: 'card-move' }); return; }
    d.cel.classList.remove('lifted');
    if (!d.moved) {
      if (d.it.kind === 'note') d.cel.querySelector('.pc-note').focus();
      app.sync();
      return;
    }
    const t = e.type === 'pointerup' ? d.target : null;
    if (!t) {
      // Let go fast (and not on a screen): a throw. Otherwise it's put down where it is.
      const v = e.type === 'pointerup' && pushable(d.it) ? releaseSpeed(d.samples, performance.now()) : [0, 0];
      if (Math.hypot(...v) > THROW.speed) glide(d.it, d.cel, v);
      else { app.commit(); app.signal({ name: 'card-move' }); }   // put down: the walkthrough's "move your card"
      return;
    }
    // Pushed (past an edge or dropped on a screen): the card stays where it was let go (the Grid
    // springs it back to where it was picked up; here it doesn't), eased fully into view if it was
    // let go hanging off the canvas's edge.
    settleInView(d.it, d.cel);
    if (!t.id) { app.notify(`No screen on the ${EDGE_LABELS[t.edge].toLowerCase()} edge yet`, { tone: 'err' }); app.commit(); return; }
    app.act.push(t.id, d.it.mediaId, { cardId: d.it.id, zoneId: t.zone, via: t.el ? 'drop' : 'throw' });
  };
  el.addEventListener('pointerup', end);
  el.addEventListener('pointercancel', end);

  function select(id) {
    const was = selected;
    selected = id;
    for (const [cid, c] of cards) c.el.classList.toggle('selected', cid === id);
    if (id && id !== was) app.signal({ name: 'select', id });
  }

  world.addEventListener('input', (e) => {
    const n = e.target.closest('.pc-note');
    if (n) app.act.setNote(n.closest('.pc-card').dataset.card, n.value);
  });
  world.addEventListener('click', (e) => {
    const b = e.target.closest('[data-act], [data-tool]');
    const id = b?.closest('.pc-card')?.dataset.card;
    const it = id && app.state.items.find((i) => i.id === id);
    if (!it) return;
    const a = b.dataset.act;
    if (a === 'remove-card') {
      if (locked(it)) app.notify(canvasLocked() ? 'This canvas is locked' : 'This card is locked', { tone: 'err', description: 'Unlock it to remove it.' });
      else app.act.removeCard(id);
    }
    if (a === 'send') sendMenu(app, b, it.mediaId, { cardId: id });
    if (a === 'fold') { if (folded.has(id)) folded.delete(id); else folded.add(id); b.closest('.pc-card').classList.toggle('folded', folded.has(id)); }
    const t = b.dataset.tool;
    if (t === 'select' || t === 'pen') { app.ui.mode = t; renderTopLeft(); renderCards(); }
    if (t === 'snap') capture(it, `${isLocal(it) ? (it.kind === 'note' ? 'Note' : 'Whiteboard') : app.media(it.mediaId).name.replace(/\.[^.]+$/, '')} snapshot.png`);
    if (t === 'focus') fit(it);
    if (t === 'lock') app.act.setCard(id, { locked: !it.locked });
    if (t === 'reload') { cards.get(id)?.mirror?.show({ kind: 'blank', screenId: id }); renderCards(); }
    if (t === 'crop') app.inRoom('Crop');
    if (t === 'preview') app.preview(app.media(it.mediaId));
  });

  /* ---- top left: the pen, and where the canvas is shared ---- */

  function renderTopLeft() {
    const mode = app.ui.mode;
    for (const b of el.querySelectorAll('[data-mode]')) b.classList.toggle('lit', b.dataset.mode === mode);
    const pen = $('[data-mode="pen"]');
    pen.style.color = mode === 'pen' ? app.ui.color : '';
    $('[data-act="undo"]').disabled = !app.act.canUndo();
    $('[data-act="redo"]').disabled = !app.act.canRedo();
    $('[data-act="reset"]').disabled = !app.state.items.length && !app.state.ink.canvas.length;
    const share = $('.pc-sharing');
    const n = app.state.share.length;
    share.hidden = !n;
    share.innerHTML = n ? `${icon('ScreenShare', 'ico sm')}Sharing on ${n === 1 ? esc(app.screen(app.state.share[0])?.name ?? 'a screen') : `${n} screens`}` : '';
    share.title = n ? `Sharing canvas with ${app.state.share.map((id) => app.screen(id)?.name ?? 'A screen').join(', ')}` : '';
    el.classList.toggle('pen-mode', mode !== 'select');
  }
  $('.pc-tl').addEventListener('click', (e) => {
    const m = e.target.closest('[data-mode]')?.dataset.mode;
    if (m) {
      const again = app.ui.mode === m;
      app.ui.mode = m;
      renderTopLeft();
      renderCards();
      if (m === 'pen') penMenu(e.target.closest('[data-mode]'));
      if (m === 'eraser' && again) eraserMenu(e.target.closest('[data-mode]'));
      return;
    }
    const a = e.target.closest('[data-act]')?.dataset.act;
    if (a === 'undo') app.act.undo();
    if (a === 'redo') app.act.redo();
    if (a === 'reset') app.confirm('Reset this canvas?', 'Every card and all the writing come off it. You can undo this from the message that follows.', 'Reset canvas', () => app.act.resetCanvas());
    if (a === 'sharing') sharingMenu(e.target.closest('[data-act]'));
  });

  function penMenu(anchor) {
    const ui = app.ui;
    app.dropdown(anchor, '<div class="pen-pop"></div>', {
      width: 224,
      onMount(menu, close) {
        menu.classList.add('pen-menu');
        const pop = menu.querySelector('.pen-pop');
        const draw = () => {
          const r = Math.max(2, Math.min(16, 1.5 + ui.size * 0.62));
          pop.innerHTML = `<svg class="pen-taper" viewBox="0 0 224 36" aria-hidden="true"><path d="M8 18 L${216 - r} ${18 - r} A${r} ${r} 0 0 1 ${216 - r} ${18 + r} Z" fill="${ui.color}"/></svg>
            <input type="range" class="pen-size" min="1" max="24" value="${ui.size}" aria-label="Pen size">
            <div class="pen-cols" role="radiogroup" aria-label="Colour">${COLORS.map((c) => `<button type="button" role="radio" aria-checked="${ui.color === c}" class="${ui.color === c ? 'on' : ''}" data-c="${c}" style="--c:${c}" aria-label="Colour ${c}"><i></i></button>`).join('')}</div>
            <div class="pen-shapes" role="radiogroup" aria-label="Shape">
              ${[['free', 'PenLine', 'Freehand'], ['line', 'Minus', 'Line'], ['rect', 'Square', 'Box'], ['ellipse', 'Circle', 'Ellipse']].map(([v, ico, l]) => `<button type="button" role="radio" aria-checked="${ui.shape === v}" class="${ui.shape === v ? 'on' : ''}" data-shape="${v}" aria-label="${l}" title="${l}">${icon(ico, 'ico sm')}</button>`).join('')}
              <i class="pen-sep"></i><button type="button" data-clear aria-label="Clear all writing" title="Clear all writing">${icon('Trash2', 'ico sm')}</button></div>
            <button type="button" class="pen-adv" data-adv>Advanced</button>`;
        };
        draw();
        pop.addEventListener('input', (e) => {
          if (!e.target.classList.contains('pen-size')) return;
          ui.size = Number(e.target.value);
          const r = Math.max(2, Math.min(16, 1.5 + ui.size * 0.62));
          pop.querySelector('.pen-taper path').setAttribute('d', `M8 18 L${216 - r} ${18 - r} A${r} ${r} 0 0 1 ${216 - r} ${18 + r} Z`);
        });
        pop.addEventListener('click', (e) => {
          const c = e.target.closest('[data-c]')?.dataset.c;
          if (c) { ui.color = c; draw(); renderTopLeft(); return; }
          const sh = e.target.closest('[data-shape]')?.dataset.shape;
          if (sh) { ui.shape = sh; draw(); return; }
          if (e.target.closest('[data-clear]')) { close(); app.confirm('Clear all the writing?', 'The ink comes off the canvas and every card. The cards stay.', 'Clear', () => app.act.clearInk()); return; }
          if (e.target.closest('[data-adv]')) { close(); app.openSettings('canvas'); }
        });
      },
    });
  }

  function eraserMenu(anchor) {
    const ui = app.ui;
    app.dropdown(anchor, `<div class="pen-pop"><div class="dd-label">Eraser size</div>
      <input type="range" class="pen-size" min="8" max="96" value="${ui.eraser}" aria-label="Eraser size">
      <button type="button" class="pen-adv" data-clear>Clear all writing</button></div>`, {
      width: 224,
      onMount(menu, close) {
        menu.classList.add('pen-menu');
        menu.querySelector('.pen-size').addEventListener('input', (e) => { ui.eraser = Number(e.target.value); });
        menu.querySelector('[data-clear]').addEventListener('click', () => { close(); app.confirm('Clear all the writing?', 'The ink comes off the canvas and every card. The cards stay.', 'Clear', () => app.act.clearInk()); });
      },
    });
  }

  function sharingMenu(anchor) {
    const ids = app.state.share;
    app.dropdown(anchor, `<div class="dd-label">Sharing this canvas with</div>
      ${ids.map((id) => `<button data-stop="${esc(id)}"><i class="pc-dot ${app.status(app.screen(id) ?? {}).dot}"></i>${esc(app.screen(id)?.name ?? 'A screen')}<small class="dd-side">Stop</small></button>`).join('')}
      <hr><button data-all class="danger">${icon('X', 'ico sm')} Stop sharing everywhere</button>`, {
      width: 230,
      onMount(menu, close) {
        menu.addEventListener('click', (e) => {
          const id = e.target.closest('[data-stop]')?.dataset.stop;
          if (id) { close(); app.act.stopShare(id); }
          if (e.target.closest('[data-all]')) { close(); app.act.stopShareAll(); }
        });
      },
    });
  }

  /* ---- the side rails ---- */

  function renderRails() {
    const apps = [
      ['browser', icon('Globe'), 'Browser', 'Open a web page on the canvas.'],
      ['youtube', MARKS.youtube, 'YouTube', 'Find a video and put it on the canvas.'],
      app.setting('trayMail') && ['mail', icon('Mail'), 'Mail', 'Open a message and drag its attachment onto the canvas.'],
      app.setting('trayOnedrive') && ['onedrive', MARKS.onedrive, 'OneDrive', 'Files from the room’s Microsoft account.'],
      app.setting('trayGoogle') && ['google', MARKS.google, 'Google Drive', 'Files from the room’s Google account.'],
    ].filter(Boolean);
    // As the Grid's canvas menu: Open | Whiteboard, Note, Scan to send files | the apps.
    const groups = [
      [['open', icon('Plus'), 'Open', 'Add files from this device to Media.']],
      [['board', icon('SquarePen'), 'Whiteboard', 'A blank board to write on.'], ['note', icon('StickyNote'), 'Note', 'A sticky note to type on.'],
        ['qr', icon('QrCode'), 'Scan to send files', 'Send files to this room from a phone: they land in Media.']],
      apps,
    ];
    const html = groups.map((g) => g.map(([a, ico, t, d]) => `<button type="button" class="eb" data-rail="${a}" ${tip(t, d)}>${ico}</button>`).join('')).join('<i class="pc-rule" aria-hidden="true"></i>');
    for (const r of el.querySelectorAll('.pc-rail > div')) if (r.innerHTML !== html) r.innerHTML = html;
  }
  for (const r of el.querySelectorAll('.pc-rail')) {
    r.addEventListener('click', (e) => {
      const b = e.target.closest('[data-rail]');
      if (!b) return;
      const a = b.dataset.rail;
      if (a === 'open') app.pickFiles();
      if (a === 'mail') app.act.loadEmail();
      if (a === 'qr') app.openRoom();
      if (['browser', 'youtube', 'onedrive', 'google'].includes(a)) app.inRoom(b.dataset.tip);
      // A tap puts one in the middle; not the click that ends a drag off the rail (below).
      if ((a === 'board' || a === 'note') && performance.now() - railDropped > 400) app.act.addLocal(a);
    });
    r.addEventListener('pointerdown', railDown);
  }

  /*
   * Note and Whiteboard come off the rail: drag one onto the canvas and it lands where it's let go
   * (main.js, addLocal: not selected, so no controls on it; a note ready to type on, a whiteboard
   * with the pen on). Until it has moved a few px it's a tap. Let go anywhere but the canvas and
   * nothing is added.
   */
  let rd = null, railDropped = 0;
  const DRAG_PX = 6;
  const SIZE = { note: [360, 300], board: [960, 540] };   // as addLocal makes them (canvas units)
  function railDown(e) {
    const b = e.target.closest('[data-rail="note"], [data-rail="board"]');
    if (!b || e.button !== 0 || rd) return;
    rd = { kind: b.dataset.rail, id: e.pointerId, sx: e.clientX, sy: e.clientY, ghost: null, over: false };
    pageRect = el.getBoundingClientRect();
    addEventListener('pointermove', railMove);
    addEventListener('pointerup', railUp);
    addEventListener('pointercancel', railStop);
  }
  /** Over the canvas itself (a card is fine), not its rails, bars or map. */
  const onCanvas = (x, y) => {
    const hit = document.elementFromPoint(x, y);
    return !!hit && el.contains(hit) && !hit.closest('.pc-rail, .pc-tl, .pc-tr, .pc-bl, .pc-nav, .pc-key, .pc-vc');
  };
  function railMove(e) {
    if (!rd || e.pointerId !== rd.id) return;
    if (!rd.ghost) {
      if (Math.hypot(e.clientX - rd.sx, e.clientY - rd.sy) < DRAG_PX) return;
      // The card it will be, at the canvas's zoom (kept to a size that fits the hand).
      const [w, hh] = SIZE[rd.kind];
      const k = Math.min(view.scale, (box.w * 0.5) / w, 1);
      rd.ghost = h(`<div class="pc-drag-ghost ${rd.kind}" aria-hidden="true"></div>`);
      Object.assign(rd.ghost.style, { width: `${Math.max(48, w * k)}px`, height: `${Math.max(36, hh * k)}px`, background: rd.kind === 'note' ? NOTE_COLOR : BOARD_COLOR });
      document.body.append(rd.ghost);
      getSelection()?.removeAllRanges();
    }
    rd.over = onCanvas(e.clientX, e.clientY);
    rd.ghost.classList.toggle('off', !rd.over);
    el.classList.toggle('rail-drop', rd.over);
    rd.ghost.style.transform = `translate(${e.clientX}px, ${e.clientY}px) translate(-50%, -50%)`;
  }
  function railUp(e) {
    if (!rd || e.pointerId !== rd.id) return;
    const { kind, ghost } = rd;
    const over = ghost && onCanvas(e.clientX, e.clientY);
    railStop();
    if (!ghost) return;   // a tap: its click adds one
    railDropped = performance.now();
    if (over) app.act.addLocal(kind, toWorld(e.clientX, e.clientY));
  }
  function railStop() {
    removeEventListener('pointermove', railMove);
    removeEventListener('pointerup', railUp);
    removeEventListener('pointercancel', railStop);
    rd?.ghost?.remove();
    el.classList.remove('rail-drop');
    rd = null;
  }

  /* ---- top right and bottom left: Screens, Cast, Invite; Save as PDF ---- */

  $('.pc-tr').addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]');
    const a = b?.dataset.act;
    if (a === 'screens') screensMenu(b);
    if (a === 'cast') app.inRoom('Cast');
    if (a === 'invite') app.openShare();
  });

  /** Screens: every screen, zone by zone, its status, and the edge it's on (tap an edge to put it there). */
  function screensMenu(anchor) {
    const online = app.state.screens.filter((s) => app.isOnline(s.id)).length;
    const row = (s) => {
      const edge = app.edgeOf(s.id);
      return `<div class="dd-scr"><i class="pc-dot ${app.status(s).dot}" title="${app.status(s).text}"></i><span class="dd-sn" title="${esc(app.label(s))}">${esc(s.name)}</span>
        <span class="dd-edges" role="group" aria-label="Edge for ${esc(s.name)}">${EDGES.map((e) => `<button type="button" data-place="${esc(s.id)}" data-edge="${e}" class="${edge === e ? 'on' : ''}" aria-pressed="${edge === e}"
          title="${edge === e ? `On the ${EDGE_LABELS[e].toLowerCase()} edge` : `Put it on the ${EDGE_LABELS[e].toLowerCase()} edge`}">${EDGE_LABELS[e]}</button>`).join('')}</span>
        <button type="button" class="pc-ib" data-more="${esc(s.id)}" aria-label="More for ${esc(s.name)}">${icon('EllipsisVertical', 'ico xs')}</button></div>`;
    };
    app.dropdown(anchor, `<div class="dd-label">Screens · ${online} connected</div>
      ${byZone(app).map((g) => `<hr><div class="dd-zone">${esc(g.label)}</div>${g.list.map(row).join('')}`).join('')}
      <hr><p class="dd-note">Throw or drop a card on an edge to show it on that screen.</p>
      <button data-add>${icon('Plus', 'ico sm')} Add screen</button>`, {
      align: 'end', width: 300,
      onMount(menu, close) {
        menu.classList.add('screens-menu');
        menu.addEventListener('click', (e) => {
          const p = e.target.closest('[data-place]');
          if (p) { close(); if (app.edgeOf(p.dataset.place) !== p.dataset.edge) app.act.place(p.dataset.place, p.dataset.edge); return; }
          const more = e.target.closest('[data-more]')?.dataset.more;
          if (more) { close(); app.screenMenu(anchor, more); return; }
          if (e.target.closest('[data-add]')) { close(); app.addScreen(); }
        });
      },
    });
  }
  $('.pc-bl').addEventListener('click', (e) => { if (e.target.closest('[data-act="pdf"]')) pdfDialog(); });

  function pdfDialog() {
    app.dialog({
      title: 'Save as PDF',   // the standard width: three buttons don't fit the narrow one on the kiosk
      description: 'A PDF of the canvas goes into Media, to share or print.',
      footer: '<button type="button" class="pb outline lg" data-close>Cancel</button><button type="button" class="pb outline lg" data-pdf="view">Current view</button><button type="button" class="pb lg" data-pdf="all">Entire canvas</button>',
      onMount(d, close) {
        d.addEventListener('click', (e) => {
          const m = e.target.closest('[data-pdf]')?.dataset.pdf;
          if (m) { close(); exportPdf(m).catch(() => app.notify('Couldn’t make the PDF', { tone: 'err' })); }
        });
      },
    });
  }

  /** Draw part of the canvas (r: canvas units) onto a new 2D canvas, k pixels a unit. Twice: the first pass starts the pictures loading. */
  async function paint(r, k, bg) {
    const cv = document.createElement('canvas');
    cv.width = Math.max(1, Math.round(r.w * k));
    cv.height = Math.max(1, Math.round(r.h * k));
    const ctx = cv.getContext('2d');
    const once = () => {
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, cv.width, cv.height);
      for (const it of app.state.items) drawItem(ctx, app.state, it, (it.x - r.x) * k, (it.y - r.y) * k, it.w * k, it.h * k, k);
      drawStrokes(ctx, app.state.ink.canvas, (x, y) => [(x - r.x) * k, (y - r.y) * k], k);
    };
    once();
    await new Promise((res) => setTimeout(res, 500));
    once();
    return cv;
  }
  const blobOf = (cv, type, q) => new Promise((res, rej) => { try { cv.toBlob((b) => (b ? res(b) : rej(new Error('empty'))), type, q); } catch (err) { rej(err); } });

  async function exportPdf(mode) {
    const { w, h: hh } = size();
    let r = { x: -view.x / view.scale, y: -view.y / view.scale, w: w / view.scale, h: hh / view.scale };
    if (mode === 'all') {
      const boxes = [{ x: -FRAME.w / 2, y: -FRAME.h / 2, w: FRAME.w, h: FRAME.h }, ...app.state.items];
      const x0 = Math.min(...boxes.map((b) => b.x)) - 80, y0 = Math.min(...boxes.map((b) => b.y)) - 80;
      r = { x: x0, y: y0, w: Math.max(...boxes.map((b) => b.x + b.w)) + 80 - x0, h: Math.max(...boxes.map((b) => b.y + b.h)) + 80 - y0 };
    }
    const cv = await paint(r, Math.min(3, 2400 / Math.max(r.w, r.h)), app.isLight ? '#ffffff' : '#131416');
    const jpeg = new Uint8Array(await (await blobOf(cv, 'image/jpeg', 0.9)).arrayBuffer());
    const name = `${app.openCanvas()?.name ?? 'Canvas'}${mode === 'view' ? ' (view)' : ''}.pdf`;
    app.act.addFile(makePdf(jpeg, cv.width, cv.height), name, 'document');
  }

  /** A card as a picture in Media (its snapshot), 1920 wide. */
  async function capture(it, name) {
    const k = 1920 / it.w;
    const cv = document.createElement('canvas');
    cv.width = 1920;
    cv.height = Math.round(it.h * k);
    const ctx = cv.getContext('2d');
    drawItem(ctx, app.state, it, 0, 0, cv.width, cv.height, k);
    await new Promise((res) => setTimeout(res, 500));
    drawItem(ctx, app.state, it, 0, 0, cv.width, cv.height, k);
    try { app.act.addFile(await blobOf(cv, 'image/png'), name, 'image'); } catch { app.notify('Couldn’t take the snapshot', { tone: 'err' }); }
  }

  /* ---- the canvas key: the whole canvas, its cards, the screen box and the view ---- */

  const KK = Math.min(KEY.w / BOUNDS.w, KEY.h / BOUNDS.h);
  function drawKey() {
    if (!view) return;
    const ox = KEY.w / 2, oy = KEY.h / 2;
    const r = (b, cls) => `<i class="${cls}" style="left:${(ox + b.x * KK).toFixed(1)}px;top:${(oy + b.y * KK).toFixed(1)}px;width:${Math.max(2, b.w * KK).toFixed(1)}px;height:${Math.max(2, b.h * KK).toFixed(1)}px"></i>`;
    const html = `<i class="pk-axis h" style="top:${oy}px"></i><i class="pk-axis v" style="left:${ox}px"></i>
      ${r({ x: -FRAME.w / 2, y: -FRAME.h / 2, w: FRAME.w, h: FRAME.h }, 'pk-frame')}
      ${app.state.items.map((it) => r(it, it.liveOn ? 'pk-live' : 'pk-card')).join('')}<i class="pk-view"></i>`;
    if (keyHtml !== html) { $('.pc-key').innerHTML = html; keyHtml = html; }
    moveKeyView();
  }
  let keyHtml = '';
  /** Only the view's box moves as you pan and zoom. */
  function moveKeyView() {
    const v = $('.pc-key .pk-view');
    if (!v || !view) return;
    const { w, h: hh } = size();
    const s = v.style;
    s.left = `${(KEY.w / 2 - (view.x / view.scale) * KK).toFixed(1)}px`;
    s.top = `${(KEY.h / 2 - (view.y / view.scale) * KK).toFixed(1)}px`;
    s.width = `${Math.max(2, (w / view.scale) * KK).toFixed(1)}px`;
    s.height = `${Math.max(2, (hh / view.scale) * KK).toFixed(1)}px`;
  }
  $('.pc-key').addEventListener('pointerdown', (e) => {
    e.stopPropagation();
    const map = e.currentTarget;
    // Its box on the page may be scaled (short screens, push.css): back to the key's own units first.
    const go = (ev) => { const r = map.getBoundingClientRect(); centerOn(((ev.clientX - r.left) * (KEY.w / r.width) - KEY.w / 2) / KK, ((ev.clientY - r.top) * (KEY.h / r.height) - KEY.h / 2) / KK); };
    go(e);
    const move = (ev) => go(ev);
    const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); };
    addEventListener('pointermove', move);
    addEventListener('pointerup', up);
  });

  app.canvas = {
    toWorld, centre, centerOn, select, el, capture,
    /** Canvas units to a point on the page (client px). */
    toScreen: (x, y) => { const r = rect(); return { x: r.left + view.x + x * view.scale, y: r.top + view.y + y * view.scale }; },
    home: () => { setView(home()); homed = true; },
    focusNote: (id) => requestAnimationFrame(() => cards.get(id)?.el.querySelector('.pc-note')?.focus()),
  };
  // Video positions from the screens: keep the cards' controls current.
  app.onChange(() => { for (const it of app.state.items) { const c = cards.get(it.id), m = !isLocal(it) && app.media(it.mediaId); const on = it.liveOn && app.screen(it.liveOn); if (c && m) videoControls(c, it, m, on && !on.blanked ? on : null); } });

  return {
    render() {
      $('.pc-frame').classList.toggle('off', !app.setting('frame'));
      applyView();
      drawKey();
      renderCards();
      drawCanvasInk();
      renderTopLeft();
      renderRails();
    },
  };
}

/** A one-page PDF holding a JPEG (w × h px), the page as wide as A4 is long. */
function makePdf(jpeg, w, h) {
  const pw = 842, ph = Math.round(((842 * h) / w) * 100) / 100;
  const enc = new TextEncoder();
  const parts = [], at = [];
  let len = 0;
  const push = (x) => { const b = typeof x === 'string' ? enc.encode(x) : x; parts.push(b); len += b.length; };
  const obj = (n, ...body) => { at[n] = len; push(`${n} 0 obj\n`); body.forEach(push); push('\nendobj\n'); };
  push('%PDF-1.4\n');
  push(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));
  const draw = `q ${pw} 0 0 ${ph} 0 0 cm /Im0 Do Q`;
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
  obj(2, '<< /Type /Pages /Kids [3 0 R] /Count 1 >>');
  obj(3, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pw} ${ph}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>`);
  obj(4, `<< /Type /XObject /Subtype /Image /Width ${w} /Height ${h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`, jpeg, '\nendstream');
  obj(5, `<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`);
  const xref = len;
  push(`xref\n0 6\n0000000000 65535 f \n${[1, 2, 3, 4, 5].map((n) => `${String(at[n]).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(parts, { type: 'application/pdf' });
}

/**
 * "Send to": every paired screen, its status, which are on an edge or showing the canvas. Tap a
 * screen to send the card to all of it, or open the screen's layouts (the button at the end of its
 * row, showing its layout now) and tap a part, as Windows snaps a window: the screen takes that
 * layout and the card goes into that part (act.snap).
 */
export function sendMenu(app, anchor, mediaId, { cardId = null } = {}) {
  const placed = new Set(EDGES.flatMap((e) => app.state.slots[e]).filter(Boolean).map(baseId));
  const row = (s) => {
    const sharing = app.state.share.includes(s.id);
    return `<div class="dd-srow"><button data-id="${esc(s.id)}" class="${sharing ? 'dim' : ''}"><i class="pc-dot ${app.status(s).dot}"></i>${esc(s.name)}${sharing ? '<small class="dd-side ok">sharing</small>' : placed.has(s.id) ? '<small class="dd-side">on edge</small>' : ''}</button>
      <button type="button" class="dd-snapbtn" data-snapfor="${esc(s.id)}" aria-expanded="false" ${sharing ? 'disabled' : ''} title="Send into a part of the screen" aria-label="${esc(s.name)}: send into a part of the screen">${layoutThumb(s.layout, 'sm')}</button></div>
      <div class="dd-snap" data-snapof="${esc(s.id)}" hidden></div>`;
  };
  const groups = byZone(app);
  app.dropdown(anchor, `<div class="dd-label">Send to</div>
    ${groups.length ? groups.map((g) => `<hr><div class="dd-zone">${esc(g.label)}</div>${g.list.map(row).join('')}`).join('') : '<p class="dd-empty">No screens yet.</p>'}`, {
    align: 'start', width: 264,
    onMount(menu, close) {
      menu.classList.add('send-menu');
      onSnap(menu, (l, z, b) => {
        const id = b.closest('[data-snapof]')?.dataset.snapof;
        if (!id) return;
        close();
        app.act.snap(id, l, z, { mediaId, cardId, via: 'send' });
      });
      menu.addEventListener('click', (e) => {
        const t = e.target.closest('[data-snapfor]');
        if (t) {
          // One screen's layouts open at a time; the menu moves up if they'd run off the page.
          if (t.disabled) return;
          const open = t.getAttribute('aria-expanded') !== 'true';
          for (const x of menu.querySelectorAll('[data-snapfor]')) x.setAttribute('aria-expanded', 'false');
          for (const x of menu.querySelectorAll('[data-snapof]')) x.hidden = true;
          if (open) {
            const box = menu.querySelector(`[data-snapof="${CSS.escape(t.dataset.snapfor)}"]`);
            if (!box.firstChild) box.innerHTML = snapPicker(app.screen(t.dataset.snapfor), { state: app.state });
            box.hidden = false;
            t.setAttribute('aria-expanded', 'true');
            const r = menu.getBoundingClientRect();
            if (r.bottom > innerHeight - 8) menu.style.top = `${Math.max(8, innerHeight - 8 - r.height)}px`;
            box.scrollIntoView({ block: 'nearest' });
          }
          return;
        }
        if (e.target.closest('.dd-snap')) return;
        const id = e.target.closest('[data-id]')?.dataset.id;
        if (!id) return;
        close();
        app.act.push(id, mediaId, { cardId, via: 'send' });
      });
    },
  });
}
