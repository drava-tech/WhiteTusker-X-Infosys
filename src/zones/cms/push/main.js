// The Grid replica: a light, browser-only copy of the drava Grid console (drava-grid
// apps/console) on the kiosk in Zone 02. Its look, layout, wording and flows are the Grid's.
// Nothing runs behind it: no sign-in and no server. Its screens are the Nex touch point's three
// walls, the floors' screens, and any display page opened from it (display.html), all linked
// over a BroadcastChannel (state.js). It is a replica to show the Grid, not the Grid itself.
//
// The console, as in the Grid:
//  - the top bar (chrome.js): the logo, the canvas open now, the server, Help, Settings, the account
//  - a canvas you pan and zoom (canvas.js), with the screens docked on its Top, Left and Right edges
//    (edges.js; an edge shows while it holds a screen), the pen top left, the side rails (Open,
//    Whiteboard, Note, Scan to send files, the apps), Screens, Cast, Invite and the canvas key top
//    right, Save as PDF bottom left, Environment (envsheet.js) and Home bottom right
//  - the Library along the foot (library.js): Media
//  - the walkthrough over it all (guide.js), from Help.
// A card goes to a screen when you drop it there, throw it toward the screen, or use Send to.
// Hold the canvas itself and throw it to share the whole canvas with a screen.
// This file holds the state, every action, the dialogs the parts share, and the shell.

import '@fontsource-variable/inter';
import '../app/cms.css';
import '../app/pages.css';
import './push.css';
import { setPushState } from './board.js';

import { EMAIL_MEDIA, MEDIA } from '../shared/seed.js';
import { dropdown, esc, h, icon, modal } from '../app/ui.js';
import {
  BOARD_COLOR, CODE_CHARS, EDGES, ENTER, LAYOUTS, MAX_ON_EDGE, NOTE_COLOR, PAIR_MS, SCREENS, USER, ZONES, baseId, boardOf, clearPush, isLocal, layoutOf,
  newScreenId, openPushChannel, part, savePush, seedPush,
} from './state.js';
import { initBar } from './chrome.js';
import { initCanvas } from './canvas.js';
import { initEdges } from './edges.js';
import { initLibrary } from './library.js';
import { initEnvSheet } from './envsheet.js';
import { initGuide } from './guide.js';

const CARD_W = 600;              // a new card: 600 wide, the picture 16:9 (canvas units)
const UPLOAD_MS = 1400;          // how long a simulated upload takes
const THEME_KEY = 'theme';
const SETTINGS_KEY = 'grid-settings';
const SETTINGS = { frame: true, passivePen: false, pens: true, palm: true, hands: false, trayMail: true, trayOnedrive: true, trayGoogle: true };
const UI = () => ({ section: 'media', mode: 'select', color: '#e11d48', size: 4, eraser: 24, shape: 'free', target: 'canvas', pushTarget: null });

/* ---------------------------------------------------------------- state */

// Every visit starts from the beginning, as the walkthrough does (guide.js): the seed's library,
// screens and saved canvases, an empty canvas, nothing pushed. Saved straight away and sent to every
// page following the Grid (the room, display pages, another Grid tab), so they start again with it.
let state = seedPush();
savePush(state);
const me = `grid-${Math.random().toString(36).slice(2, 10)}`;
const lastSeen = new Map();
let onlineIds = new Set();
const listeners = new Set();
const eventFns = new Set();                 // app.onEvent: what was done (the walkthrough waits on these)
const history = { undo: [], redo: [] };   // pen steps: { target, add | remove, at }

const channel = openPushChannel((msg) => {
  if (msg?.type === 'hello') {
    channel.post({ type: 'state', state, from: me });
    // A display opened by its link pairs itself.
    if (msg.display) for (const id of msg.ids ?? []) { const s = screen(id); if (s && !s.paired) { s.paired = true; s.pairedAt = new Date().toISOString(); commit(); } }
  }
  if (msg?.type === 'state' && msg.from && msg.from !== me) { state = msg.state; render(); }
  if (msg?.type === 'online') {
    const now = Date.now();
    for (const id of msg.ids ?? []) lastSeen.set(id, now);
    refreshOnline();
  }
  if (msg?.type === 'video-state') { app.videoState.set(msg.screenId, msg); emit(); }
  if (msg?.type === 'pair') pairWith(msg.code);
});

function refreshOnline() {
  const now = Date.now();
  const next = new Set([...lastSeen].filter(([, t]) => now - t < 5000).map(([id]) => id));
  const changed = next.size !== onlineIds.size || [...next].some((id) => !onlineIds.has(id));
  onlineIds = next;
  if (changed) render();
}
setInterval(refreshOnline, 2000);

// Writing the whole state to the browser's storage is slow and holds up the page, so it's written
// once things settle (SAVE_MS after the last change) and when the page goes, not on every change.
// The screens don't wait for it: they get every change over the channel at once, and a page that
// opens in between says hello and is sent the state.
const SAVE_MS = 300;
let saveTimer = 0;
function saveSoon() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveNow, SAVE_MS);
}
function saveNow() {
  clearTimeout(saveTimer);
  saveTimer = 0;
  savePush(state);
}
addEventListener('pagehide', () => { if (saveTimer) saveNow(); });

/** Save and tell the screens, without drawing again (a card being dragged, the canvas panned). */
function sync() {
  // A saved canvas keeps itself up to date, as the Grid's do.
  const open = state.canvases.find((c) => c.id === state.openCanvas);
  if (open) Object.assign(open, { items: structuredClone(state.items), ink: structuredClone(state.ink), updatedAt: new Date().toISOString() });
  saveSoon();
  channel.post({ type: 'state', state, from: me });
}
/** Save, tell the screens, draw again. event: a word for the room ({ name, ids }). */
function commit(event = null) {
  sync();
  if (event) channel.post({ type: 'event', ...event });
  render();
  if (event) signal(event);
}
const emit = () => { for (const fn of listeners) fn(); };
/** Something done here, for the walkthrough only (nothing goes to the room): { name, ... }. */
function signal(event) {
  for (const fn of eventFns) { try { fn(event); } catch (err) { console.error(err); } }
}

const uid = () => crypto.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
const screen = (id) => state.screens.find((s) => s.id === id);
const media = (id) => state.media.find((m) => m.id === id);
/** The edge a screen (or one of its parts) is on, or null. */
const edgeOf = (id) => EDGES.find((e) => state.slots[e].some((x) => x && baseId(x) === id)) ?? null;
const linkedWith = (id) => state.links.find((l) => l.includes(id))?.filter((x) => x !== id) ?? [];
// The room's own screens (the three walls, the floors') come connected: online from the start,
// even on /push/ with no room sending heartbeats. A screen added here is online while its display is.
const SEEDED = new Set(SCREENS.map((s) => s.id));
const connected = (id) => onlineIds.has(id) || (SEEDED.has(id) && !!screen(id)?.paired);
const status = (s) => (!s.paired ? { dot: 'none', text: 'Not paired' } : connected(s.id) ? { dot: 'ok', text: 'Online' } : { dot: 'off', text: 'Offline' });
const zoneMeta = (s) => ZONES.find((z) => z.id === s?.zone) ?? null;
/** A screen's name, with its zone when it isn't the Nex wall's own room ("Bay 1 · Zone 04"). */
const label = (s) => { const z = zoneMeta(s); return z && z.id !== 'cms' ? `${s.name} · ${z.name}` : s?.name ?? ''; };
/** A screen's name with the part of it, for a split screen: "Centre wall · Right". */
const where = (s, zoneId) => { const z = s.layout !== 'single' && layoutOf(s.layout).zones.find((x) => x.id === zoneId); return z ? `${label(s)} · ${z.label}` : label(s); };
/** The zone whose screens fill the edges, if one does. */
function zoneOnEdges() {
  const ids = [...new Set(EDGES.flatMap((e) => state.slots[e]).filter(Boolean).map(baseId))];
  const zones = new Set(ids.map((id) => screen(id)?.zone ?? null));
  return ids.length && zones.size === 1 ? [...zones][0] : null;
}
const openCanvas = () => state.canvases.find((c) => c.id === state.openCanvas) ?? null;

/* ---------------------------------------------------------------- toasts (sonner, as in the Grid) */

const toasts = h('<ol class="pt-toasts" aria-live="polite"></ol>');
document.body.append(toasts);
/** tone: ok | warn | err | info. action: { label, onClick }. */
function notify(title, { tone = 'ok', description = '', action = null } = {}) {
  const ico = { ok: 'CircleCheck', warn: 'TriangleAlert', err: 'CircleAlert', info: 'CircleAlert' }[tone];
  const t = h(`<li class="pt-toast ${tone}">${icon(ico, 'ico sm')}<div><b>${esc(title)}</b>${description ? `<p>${esc(description)}</p>` : ''}</div>
    ${action ? `<button type="button" class="pt-act">${esc(action.label)}</button>` : ''}</li>`);
  t.querySelector('.pt-act')?.addEventListener('click', () => { action.onClick(); t.remove(); });
  toasts.append(t);
  requestAnimationFrame(() => t.classList.add('on'));
  setTimeout(() => { t.classList.remove('on'); setTimeout(() => t.remove(), 250); }, action ? 6000 : description ? 4200 : 2800);
}
/** What needs the Grid itself (a browser, YouTube, the drives): shown, and said so. */
const inRoom = (what) => notify(`${what} opens on the Grid in the room`, { tone: 'info', description: 'This replica shows the Grid; the live apps run on the real one.' });

/* ---------------------------------------------------------------- the dialogs the parts share */

/** A Grid dialog: title, description, body, footer buttons (raw: the body is the whole dialog). Returns close(). */
function dialog({ title = '', description = '', body = '', footer = '', cls = '', raw = false, onMount, onClose }) {
  const html = raw ? body : `<div class="pd-head"><h2>${title}</h2>${description ? `<p>${description}</p>` : ''}</div>
    <button type="button" class="pd-x" data-close aria-label="Close">${icon('X', 'ico sm')}</button>
    ${body}${footer ? `<div class="pd-foot">${footer}</div>` : ''}`;
  return modal(html, { cls: `pd ${cls}`, onMount, onClose });
}
function confirm(title, body, label, onYes, { danger = true } = {}) {
  dialog({
    title: esc(title), description: esc(body), cls: 'narrow',
    footer: `<button type="button" class="pb outline lg" data-close>Cancel</button><button type="button" class="pb ${danger ? 'danger' : ''} lg" data-yes>${esc(label)}</button>`,
    onMount(el, close) { el.querySelector('[data-yes]').addEventListener('click', () => { close(); onYes(); }); },
  });
}
async function copy(text, done, description = '') {
  try { await navigator.clipboard.writeText(text); notify(done, { description }); } catch { notify("Couldn't copy", { tone: 'err', description: text }); }
}

/* ---------------------------------------------------------------- actions */

function zonesOf(s) { return layoutOf(s.layout).zones; }

/** Take a screen (and its parts) off every edge; an edge left empty keeps one placeholder. */
function lift(slots, id) {
  const out = {};
  for (const e of EDGES) {
    const had = slots[e].some((x) => x && baseId(x) === id);
    let list = slots[e].filter((x) => !(x && x.includes('#') && baseId(x) === id)).map((x) => (x === id ? null : x));
    if (had && !list.length) list = [null];
    out[e] = list;
  }
  return out;
}

function pairWith(code) {
  const p = state.pairing;
  const ok = p && p.code === String(code).toUpperCase() && Date.now() < p.expiresAt;
  if (!ok) { channel.post({ type: 'paired', code, error: 'NOT_FOUND' }); return; }
  const s = screen(p.screenId);
  s.paired = true;
  s.pairedAt = new Date().toISOString();
  state.pairing = { ...p, done: true };
  commit();
  channel.post({ type: 'paired', code, screenId: s.id, name: s.name });
}

/** A file kept in Media (a snapshot, a PDF of the canvas). */
function addFile(blob, name, type) {
  const item = { id: `dl-${uid().slice(0, 8)}`, name, type, source: 'download', url: URL.createObjectURL(blob), sizeBytes: blob.size, createdAt: new Date().toISOString() };
  state.media = [item, ...state.media];
  app.fresh.add(item.id);
  commit({ name: 'upload' });
  notify(`Saved “${name}” to Media`, { action: { label: 'Show', onClick: () => app.showLibrary('media') } });
}

const blankInk = () => ({ canvas: [], cards: {} });
/** A saved canvas's cards and ink, as the canvas takes them (media that has gone is left out). */
const fromSaved = (c) => ({
  items: structuredClone(c.items ?? []).filter((i) => isLocal(i) || media(i.mediaId)).map((i) => ({ ...i, liveOn: null })),
  ink: c.ink?.canvas ? structuredClone(c.ink) : blankInk(),
});

/** A copy of o without key k. */
const omit = (o, k) => { const c = { ...o }; delete c[k]; return c; };

/**
 * A whiteboard on a screen (a part of it: zoneId), and on the screens linked with it: act.push for
 * a whiteboard card. The screen keeps the card's id (boardId, or zoneBoards[part]) and draws the
 * board as it is now (board.js), so what's written on it shows there stroke by stroke.
 */
function pushBoard(screenId, card, { zoneId = null, via = 'throw' } = {}) {
  const s = screen(screenId);
  if (!s) return;
  if (state.share.includes(screenId)) { notify(`“${s.name}” is showing your canvas`, { tone: 'err', description: 'Stop sharing to send to it.' }); return; }
  const linked = s.layout === 'single' && !zoneId ? linkedWith(screenId).filter((id) => !state.share.includes(id) && screen(id)?.layout === 'single') : [];
  const ids = [screenId, ...linked];
  for (const id of ids) {
    const t = screen(id);
    if (t.layout !== 'single') { const z = zoneId ?? zonesOf(t)[0].id; t.zoneBoards = { ...t.zoneBoards, [z]: card.id }; t.zoneMedia = omit(t.zoneMedia, z); }
    else { t.boardId = card.id; t.mediaId = null; }
    t.blanked = false;
    t.enter = ENTER[edgeOf(id)] ?? 'up';
  }
  for (const it of state.items) if (ids.includes(it.liveOn)) it.liveOn = null;
  card.liveOn = screenId;
  commit({ name: 'push', ids, via, board: true });
  const msg = `Showing the whiteboard on ${where(s, zoneId ?? zonesOf(s)[0].id)}${linked.length === 1 ? ' and 1 linked screen' : linked.length > 1 ? ` and ${linked.length} linked screens` : ''}`;
  if (connected(screenId)) notify(msg);
  else notify(`${msg}, but no display is connected`, { tone: 'warn', description: `It will appear when “${s.name}” comes back online.` });
}

const act = {
  /**
   * Show media on a screen (a part of it: zoneId), and on the screens linked with it. cardId:
   * the card it came from; keep: from the library, so it also goes on the canvas as a card.
   * via: how it was sent (throw | drop | send | library), for the walkthrough.
   */
  push(screenId, mediaId, { cardId = null, zoneId = null, keep = false, via = 'throw' } = {}) {
    let card = cardId ? state.items.find((i) => i.id === cardId) : null;
    // A whiteboard card (dragged, thrown or sent like any other) goes to the screen as a whiteboard.
    if (card?.kind === 'board') { pushBoard(screenId, card, { zoneId, via }); return; }
    const s = screen(screenId), m = media(mediaId);
    if (!s || !m) return;
    if (state.share.includes(screenId)) { notify(`“${s.name}” is showing your canvas`, { tone: 'err', description: 'Stop sharing to send to it.' }); return; }
    if (!card && keep) card = state.items.find((i) => i.mediaId === m.id) ?? addCard(m);
    const linked = s.layout === 'single' && !zoneId ? linkedWith(screenId).filter((id) => !state.share.includes(id) && screen(id)?.layout === 'single') : [];
    const ids = [screenId, ...linked];
    for (const id of ids) {
      const t = screen(id);
      if (t.layout !== 'single') { const z = zoneId ?? zonesOf(t)[0].id; t.zoneMedia = { ...t.zoneMedia, [z]: m.id }; t.zoneBoards = omit(t.zoneBoards, z); }
      else { t.mediaId = m.id; t.boardId = null; }
      t.blanked = false;
      t.enter = ENTER[edgeOf(id)] ?? 'up';
    }
    // A video plays aloud on the screen it was sent to; other screens playing one go quiet.
    if (m.type === 'video') for (const x of state.screens) x.muted = x.id !== screenId;
    for (const it of state.items) if (ids.includes(it.liveOn)) it.liveOn = null;
    if (card) card.liveOn = screenId;
    commit({ name: 'push', ids, via });
    const msg = `Showing “${m.name}” on ${where(s, zoneId ?? zonesOf(s)[0].id)}${linked.length === 1 ? ' and 1 linked screen' : linked.length > 1 ? ` and ${linked.length} linked screens` : ''}`;
    if (connected(screenId)) notify(msg);
    else notify(`${msg}, but no display is connected`, { tone: 'warn', description: `It will appear when “${s.name}” comes back online.` });
  },
  /** A card off the canvas: the screens it is live on go back to idle (every one showing it, for a whiteboard). */
  removeCard(id) {
    const it = state.items.find((i) => i.id === id);
    if (!it) return;
    const live = it.liveOn ? [it.liveOn, ...linkedWith(it.liveOn)] : [];
    for (const sid of live) {
      const s = screen(sid);
      if (it.mediaId && s?.mediaId === it.mediaId) s.mediaId = null;
    }
    const boards = it.kind === 'board' ? state.screens.filter((s) => s.boardId === it.id || Object.values(s.zoneBoards ?? {}).includes(it.id)) : [];
    for (const s of boards) {
      if (s.boardId === it.id) s.boardId = null;
      s.zoneBoards = Object.fromEntries(Object.entries(s.zoneBoards ?? {}).filter(([, v]) => v !== it.id));
    }
    state.items = state.items.filter((i) => i !== it);
    delete state.ink.cards[id];
    const ids = [...new Set([...live, ...boards.map((s) => s.id)])];
    commit(ids.length ? { name: 'clear', ids } : null);
  },
  /** On the canvas: a new card at x, y (canvas units), or the centre of the view. */
  addCard(mediaId, at = null) {
    const m = media(mediaId);
    if (m) { const it = addCard(m, at); commit({ name: 'card' }); app.canvas.select(it.id); }
  },
  /** From the library's Add: the card already on the canvas comes into view, else a new one. */
  showCard(mediaId) {
    const it = state.items.find((i) => i.mediaId === mediaId);
    if (it) { app.canvas.centerOn(it.x + it.w / 2, it.y + it.h / 2); app.canvas.select(it.id); return; }
    act.addCard(mediaId);
  },
  /**
   * A sticky note or a whiteboard (the side rails): centred on `at` (canvas units) where one was
   * dragged off the rail and let go, else in the middle of the view. It lands clean, not selected,
   * so no controls show on it: a note with Select on and the caret in it, ready to type on; a
   * whiteboard with the pen on, ready to write on.
   */
  addLocal(kind, at = null) {
    const c = at ?? app.canvas.centre();
    const n = at ? 0 : (state.items.length % 6) * 32;
    const [w, hh] = kind === 'note' ? [360, 300] : [960, 540];
    const it = { id: uid(), kind, text: '', color: kind === 'note' ? NOTE_COLOR : BOARD_COLOR, x: Math.round(c.x - w / 2 + n), y: Math.round(c.y - hh / 2 + n), w, h: hh, liveOn: null };
    state.items = [...state.items, it];
    app.canvas.select(null);
    app.ui.mode = kind === 'note' ? 'select' : 'pen';   // a note is typed on (the pen would draw on it)
    commit({ name: 'card' });
    if (kind === 'note') app.canvas.focusNote(it.id);
    // The walkthrough says so itself (guide.js).
    else if (!app.guiding) notify('A whiteboard', { description: 'The pen is on: write on it, or pick Select to move it.' });
  },
  /** Select, the pen or the eraser (the walkthrough picks the pen for a note on a card). */
  setMode(m) {
    if (app.ui.mode === m) return;
    app.ui.mode = m;
    render();
  },
  setNote(id, text) {
    const it = state.items.find((i) => i.id === id);
    if (!it) return;
    const first = !String(it.text ?? '').trim() && !!String(text).trim();
    it.text = text;
    sync();
    if (first) signal({ name: 'note', id });   // the first words on a note: the walkthrough's sticky note
  },
  setCard(id, patch) { const it = state.items.find((i) => i.id === id); if (it) { Object.assign(it, patch); commit(); } },

  /* canvases */
  newCanvas() {
    state.items = [];
    state.ink = blankInk();
    state.openCanvas = null;
    history.undo = []; history.redo = [];
    commit({ name: 'canvas' });
    app.canvas.home();
  },
  openCanvas(id) {
    const c = state.canvases.find((x) => x.id === id);
    if (!c) return;
    Object.assign(state, fromSaved(c), { openCanvas: id });
    history.undo = []; history.redo = [];
    commit({ name: 'canvas' });
    app.canvas.home();
    notify(`Opened “${c.name}”`, c.locked ? { description: 'It is locked: its cards stay where they are.', action: { label: 'Unlock', onClick: () => act.lockCanvas(false) } } : {});
  },
  /** Save the canvas as it is under a name (Save canvas, Duplicate): a new saved canvas, open from now on. */
  saveCanvas(name, { locked = false } = {}) {
    const c = { id: `cv-${uid().slice(0, 8)}`, name, locked, updatedAt: new Date().toISOString(), items: [], ink: blankInk() };
    state.canvases = [c, ...state.canvases];
    state.openCanvas = c.id;
    commit();
    notify(`Saved “${name}”`, { description: 'It keeps itself up to date from now on. Open it again from Open.' });
  },
  lockCanvas(locked) {
    const c = openCanvas();
    if (!c) return;
    c.locked = locked;
    commit();
    notify(locked ? `“${c.name}” is locked` : `“${c.name}” is unlocked`);
  },
  deleteCanvas(id) {
    const c = state.canvases.find((x) => x.id === id);
    state.canvases = state.canvases.filter((x) => x.id !== id);
    if (state.openCanvas === id) state.openCanvas = null;
    commit();
    notify(`Deleted “${c?.name}”`);
  },
  /** Reset canvas (the pen's ⟲): every card and all the ink go, with Undo in the toast. */
  resetCanvas() {
    const before = { items: state.items, ink: state.ink };
    state.items = [];
    state.ink = blankInk();
    history.undo = []; history.redo = [];
    commit({ name: 'canvas' });
    notify('Canvas reset', { action: { label: 'Undo', onClick: () => { Object.assign(state, before); commit(); } } });
  },


  /* edges */
  place(id, edge, index = null) {
    const s = screen(id);
    if (!s) return;
    if (s.layout !== 'single') { state.slots = { ...lift(state.slots, id), [edge]: zonesOf(s).map((z) => part(id, z.id)) }; commit(); return; }
    const before = EDGES.flatMap((e) => state.slots[e].map((x, i) => (x === id ? { e, i } : null))).find(Boolean);
    const slots = lift(state.slots, id);
    if (slots[edge].some((x) => x?.includes('#'))) slots[edge] = [null];   // an edge given to a split screen's parts
    const list = [...slots[edge]];
    const at = index ?? (list.includes(null) ? list.indexOf(null) : list.length);
    if (at >= MAX_ON_EDGE) { notify(`Up to ${MAX_ON_EDGE} screens on one edge`, { tone: 'err' }); return; }
    const there = list[at] ?? null;
    list[at] = id;
    slots[edge] = list;
    // Dropped on another screen: they swap places.
    if (there && there !== id && before) { const l = [...slots[before.e]]; l[before.i] = there; slots[before.e] = l; }
    state.slots = slots;
    commit();
  },
  unplace(id) { state.slots = lift(state.slots, id); commit(); },
  addSlot(edge) { if (state.slots[edge].length < MAX_ON_EDGE) { state.slots[edge] = [...state.slots[edge], null]; commit(); } },
  removeSlot(edge, i) { state.slots[edge] = state.slots[edge].filter((_, j) => j !== i); commit(); },
  shift(edge, i, d) {
    const l = [...state.slots[edge]], j = i + d;
    if (j < 0 || j >= l.length) return;
    [l[i], l[j]] = [l[j], l[i]];
    state.slots[edge] = l;
    commit();
  },
  link(a, b) {
    const sa = state.links.find((l) => l.includes(a)) ?? [a], sb = state.links.find((l) => l.includes(b)) ?? [b];
    state.links = [...state.links.filter((l) => l !== sa && l !== sb), [...new Set([...sa, ...sb])]];
    commit();
  },
  unlink(id) {
    state.links = state.links.map((l) => l.filter((x) => x !== id)).filter((l) => l.length > 1);
    commit();
  },
  /** Take snapshot (a screen's menu): what it shows, with any ink, as a picture in Media. */
  snapshot(id, zone = null) {
    const s = screen(id);
    const board = boardOf(state, s, zone);
    if (board) { app.canvas.capture(board, `${s.name} snapshot.png`); return; }
    const m = media(zone ? s?.zoneMedia?.[zone] : s?.mediaId);
    if (!m) return;
    const card = state.items.find((i) => i.liveOn === id && i.mediaId === m.id) ?? { id: '-', mediaId: m.id, w: 1920, h: 1080 };
    app.canvas.capture(card, `${s.name} snapshot.png`);
  },
  /** Reset to idle (a screen's menu): it stops showing anything. */
  idle(id, zone = null) {
    const s = screen(id);
    if (!s) return;
    if (zone) { s.zoneMedia = omit(s.zoneMedia, zone); s.zoneBoards = omit(s.zoneBoards, zone); } else { s.mediaId = null; s.boardId = null; }
    s.blanked = false;
    for (const it of state.items) if (it.liveOn === id) it.liveOn = null;
    commit({ name: 'clear', ids: [id] });
    notify(`“${s.name}” is idle`);
  },

  /* screens */
  addScreen(name) {
    const now = new Date().toISOString();
    const s = { id: newScreenId(), name, paired: false, pairedAt: null, layout: 'single', mediaId: null, zoneMedia: {}, blanked: false, muted: true, enter: 'up', createdAt: now };
    state.screens = [...state.screens, s];
    commit();
    notify(`“${name}” added`, { description: 'Pair it with a display to start sending to it.' });
    return s.id;
  },
  rename(id, name) { screen(id).name = name; commit(); notify('Screen renamed'); },
  deleteScreen(id) {
    const s = screen(id);
    state.slots = lift(state.slots, id);
    state.links = state.links.map((l) => l.filter((x) => x !== id)).filter((l) => l.length > 1);
    state.share = state.share.filter((x) => x !== id);
    state.groups = state.groups.map((g) => ({ ...g, layout: Object.fromEntries(EDGES.map((e) => [e, g.layout[e].filter((x) => x !== id)])) }));
    for (const it of state.items) if (it.liveOn === id) it.liveOn = null;
    state.screens = state.screens.filter((x) => x.id !== id);
    commit();
    notify(`Deleted “${s.name}”`);
  },
  unpair(id) { const s = screen(id); s.paired = false; s.pairedAt = null; commit(); notify(`“${s.name}” unpaired`); },
  newCode(id) {
    const code = Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => CODE_CHARS[b % CODE_CHARS.length]).join('');
    state.pairing = { code, screenId: id, expiresAt: Date.now() + PAIR_MS };
    commit();
  },
  endPairing() { if (state.pairing) { state.pairing = null; sync(); } },
  displayLink: (id) => `${location.origin}/push/display.html?screen=${encodeURIComponent(id)}`,
  /** Split a screen into a layout's parts (LAYOUTS). quiet: no toast (act.snap says what happened). */
  setLayout(id, layout, { quiet = false } = {}) {
    const s = screen(id);
    if (!s || !LAYOUTS[layout] || s.layout === layout) return;
    const edge = edgeOf(id);
    s.layout = layout;
    s.zoneMedia = {};
    s.zoneBoards = {};
    state.links = state.links.map((l) => l.filter((x) => x !== id)).filter((l) => l.length > 1);   // a split screen is never linked
    if (edge) {
      if (layout === 'single') {
        const at = state.slots[edge].findIndex((x) => x && baseId(x) === id);
        const list = state.slots[edge].filter((x) => !(x && x.includes('#') && baseId(x) === id));
        list.splice(Math.max(0, at), 0, id);
        state.slots[edge] = list;
      } else state.slots = { ...lift(state.slots, id), [edge]: zonesOf(s).map((z) => part(id, z.id)) };
    }
    commit({ name: 'layout', ids: [id] });
    if (!quiet) notify(`“${s.name}” is now ${LAYOUTS[layout].label.toLowerCase()}`, layout === 'single' ? {} : { description: 'On the canvas its edge splits into these parts; drop media on a part.' });
  },
  /**
   * A part of a snap layout tapped (push/snap.js), as Windows snaps a window into it: the screen
   * takes that layout if it hasn't, and the card (cardId, or the picture mediaId) goes into that part.
   * With nothing to send, only the layout changes.
   */
  snap(id, layout, zoneId, { mediaId = null, cardId = null, via = 'send' } = {}) {
    const s = screen(id);
    if (!s || !LAYOUTS[layout]) return;
    if (!mediaId && !cardId) { act.setLayout(id, layout); return; }
    if (state.share.includes(id)) { notify(`“${s.name}” is showing your canvas`, { tone: 'err', description: 'Stop sharing to send to it.' }); return; }
    act.setLayout(id, layout, { quiet: true });
    act.push(id, mediaId, { cardId, zoneId: layout === 'single' ? null : zoneId, via });
  },

  /* groups */
  saveGroup({ id = null, name, layout }) {
    if (id) state.groups = state.groups.map((g) => (g.id === id ? { ...g, name, layout } : g));
    else state.groups = [...state.groups, { id: `grp-${uid().slice(0, 8)}`, name, layout }];
    commit();
    notify(id ? 'Group saved' : `Group “${name}” created`, { description: 'Drag it onto the canvas to put its screens on their edges.' });
  },
  deleteGroup(id) {
    const g = state.groups.find((x) => x.id === id);
    state.groups = state.groups.filter((x) => x.id !== id);
    commit();
    notify(`Group “${g.name}” deleted`, { description: 'Its screens stay as they are.' });
  },
  /** Every edge the group uses becomes its screens; the other edges stay as they are. */
  placeGroup(id) {
    const g = state.groups.find((x) => x.id === id);
    if (!g) return;
    let slots = state.slots;
    const ids = EDGES.flatMap((e) => g.layout[e]);
    for (const sid of ids) slots = lift(slots, sid);
    for (const e of EDGES) if (g.layout[e].length) slots[e] = g.layout[e].flatMap((sid) => { const s = screen(sid); return s && s.layout !== 'single' ? zonesOf(s).map((z) => part(sid, z.id)) : [sid]; });
    state.slots = slots;
    commit();
  },

  /* media */
  upload(files) {
    const ok = [], bad = [];
    for (const f of files) (fileType(f.name) ? ok : bad).push(f);
    if (bad.length) notify(`${bad.length} file${bad.length === 1 ? '' : 's'} skipped`, { tone: 'err', description: 'Only images, video, PDF, XLSX/CSV, PPTX and DOCX can be shown on a screen.' });
    for (const file of ok) {
      const task = { id: uid(), file, status: 'queued', progress: 0 };
      app.uploads.push(task);
      const t0 = performance.now() + app.uploads.indexOf(task) * 250;
      const tick = () => {
        if (task.status === 'cancelled') return;
        const p = Math.min(1, Math.max(0, (performance.now() - t0) / UPLOAD_MS));
        task.status = p <= 0 ? 'preparing' : p < 1 ? 'uploading' : 'done';
        task.progress = Math.round(p * 100);
        if (p >= 1) {
          const item = { id: `upload-${uid().slice(0, 8)}`, name: file.name, type: fileType(file.name), source: 'upload', url: URL.createObjectURL(file), sizeBytes: file.size, createdAt: new Date().toISOString() };
          state.media = [item, ...state.media];
          app.fresh.add(item.id);
          commit({ name: 'upload' });
          return;
        }
        emit();
        setTimeout(tick, 120);
      };
      tick();
    }
    emit();
  },
  /** Mail: the mailbox's new attachments (on the Grid, from Gmail or Outlook); here, two samples. */
  loadEmail() {
    if (app.email.status === 'running') return;
    app.email.status = 'running';
    emit();
    setTimeout(() => {
      const now = Date.now();
      const add = EMAIL_MEDIA.filter((m) => !state.media.some((x) => x.id === m.id)).map((m, i) => ({
        ...m, createdAt: new Date(now - i * 1000).toISOString(), emailFrom: 'hello@thewhitetusker.com', emailSubject: 'For the Nex wall', emailReceivedAt: new Date(now - 6e5).toISOString(),
      }));
      state.media = [...add, ...state.media];
      for (const m of add) app.fresh.add(m.id);
      state.imports = [{ at: new Date(now).toISOString(), subject: add.length ? 'For the Nex wall' : 'Nothing new', added: add.length }, ...state.imports].slice(0, 10);
      app.email.status = 'complete';
      commit(add.length ? { name: 'upload' } : null);
      if (add.length) app.showLibrary('media');
      notify(add.length ? `${add.length} ${add.length === 1 ? 'attachment' : 'attachments'} from Mail` : 'No new attachments', { description: add.length ? 'In Media: drag one onto the canvas.' : 'Everything in the mailbox is already in Media.', action: { label: 'Details', onClick: () => app.openEmail() } });
    }, 1200);
  },
  deleteMedia(id) {
    const m = media(id);
    for (const s of state.screens) {
      if (s.mediaId === id) s.mediaId = null;
      s.zoneMedia = Object.fromEntries(Object.entries(s.zoneMedia ?? {}).filter(([, x]) => x !== id));
    }
    for (const it of state.items.filter((i) => i.mediaId === id)) delete state.ink.cards[it.id];
    state.items = state.items.filter((i) => i.mediaId !== id);
    state.media = state.media.filter((x) => x.id !== id);
    if (MEDIA.some((x) => x.id === id)) state.deletedMedia = [...(state.deletedMedia ?? []), id];
    if (m.url.startsWith('blob:')) URL.revokeObjectURL(m.url);
    commit();
    notify(`Deleted “${m.name}”`);
  },
  addFile,

  /* the shared canvas */
  share(id) {
    const s = screen(id);
    if (!s) return;
    if (!state.share.includes(id)) state.share = [...state.share, id];
    s.enter = ENTER[edgeOf(id)] ?? 'up';
    commit({ name: 'share', ids: [id] });
    notify(`Sharing this canvas with “${s.name}”`);
  },
  stopShare(id) { state.share = state.share.filter((x) => x !== id); commit({ name: 'stop-share', ids: [id] }); },
  stopShareAll() { const ids = state.share; state.share = []; commit({ name: 'stop-share', ids }); },
  setShareView(v) {
    state.shareView = v;
    if (!state.share.length) return;
    clearTimeout(act.viewTimer);
    act.viewTimer = setTimeout(sync, 60);
  },

  /* the pen: target 'canvas' or a card id */
  addStroke(target, stroke) {
    const list = target === 'canvas' ? state.ink.canvas : (state.ink.cards[target] ??= []);
    list.push(stroke);
    history.undo.push({ target, add: stroke });
    history.redo = [];
    commit({ name: 'ink', target });
  },
  eraseStroke(target, stroke) {
    const list = target === 'canvas' ? state.ink.canvas : state.ink.cards[target];
    const i = list?.indexOf(stroke) ?? -1;
    if (i < 0) return;
    list.splice(i, 1);
    history.undo.push({ target, remove: stroke, at: i });
    history.redo = [];
    commit();
    signal({ name: 'erase' });
  },
  undo() { step('undo', 'redo'); signal({ name: 'undo' }); },
  redo() { step('redo', 'undo'); signal({ name: 'redo' }); },
  clearInk() {
    state.ink = blankInk();
    history.undo = []; history.redo = [];
    commit();
  },
  canUndo: () => history.undo.length > 0,
  canRedo: () => history.redo.length > 0,

  /** A video on a screen: play, pause, seek (s), volume (0..1); mute / unmute is the screen's own setting. */
  video(screenId, action, value) {
    if (action === 'mute' || action === 'unmute') {
      const s = screen(screenId);
      s.muted = action === 'mute';
      app.videoState.set(screenId, { ...app.videoState.get(screenId), muted: s.muted });
      commit();
      return;
    }
    channel.post({ type: 'video', screenId, action, value });
  },
  /** End session: back to the start, ready for the next people: the seed's screens, media and canvases, an empty canvas, the walls idle. */
  endSession() {
    clearPush();
    for (const m of state.media) if (m.url.startsWith('blob:')) URL.revokeObjectURL(m.url);
    state = seedPush();
    history.undo = []; history.redo = [];
    app.uploads = [];
    app.fresh.clear();
    app.videoState.clear();
    app.email.status = 'idle';
    Object.assign(app.ui, UI());
    document.querySelectorAll('.modal-wrap').forEach((w) => w.remove());
    document.querySelectorAll('.menu.dd').forEach((m) => m.__close?.());
    app.canvas.home();
    commit({ name: 'reset' });
    notify('Session ended', { description: 'Everything is back to the start.' });
  },
};

/** Undo or redo one pen step. */
function step(from, to) {
  const s = history[from].pop();
  if (!s) return;
  const list = s.target === 'canvas' ? state.ink.canvas : (state.ink.cards[s.target] ??= []);
  const adding = from === 'undo' ? s.remove : s.add;
  const removing = from === 'undo' ? s.add : s.remove;
  if (removing) { const i = list.indexOf(removing); if (i >= 0) list.splice(i, 1); }
  if (adding) list.splice(Math.min(s.at ?? list.length, list.length), 0, adding);
  history[to].push(s);
  commit();
}

/** A new card for media m, at `at` (canvas units) or the middle of the view. Returns it. */
function addCard(m, at = null) {
  // In the middle of the view, each new one a little further down and right.
  const n = (state.items.length % 8) * 32;
  const c = at ?? (({ x, y }) => ({ x: x + n, y: y + n }))(app.canvas.centre());
  const hh = Math.round((CARD_W * 9) / 16);
  const it = { id: uid(), mediaId: m.id, x: Math.round(c.x - CARD_W / 2), y: Math.round(c.y - hh / 2), w: CARD_W, h: hh, liveOn: null };
  state.items = [...state.items, it];
  return it;
}

/** What a file is, from its name (the formats the Grid takes). */
function fileType(name) {
  const ext = name.split('.').pop().toLowerCase();
  if (['png', 'jpg', 'jpeg', 'gif', 'webp', 'avif'].includes(ext)) return 'image';
  if (['mp4', 'm4v', 'webm', 'ogg', 'mov'].includes(ext)) return 'video';
  return { pdf: 'document', xlsx: 'sheet', csv: 'sheet', pptx: 'presentation', docx: 'word' }[ext] ?? null;
}

/* ---------------------------------------------------------------- theme and settings */

let theme = (() => { try { return localStorage.getItem(THEME_KEY) ?? 'dark'; } catch { return 'dark'; } })();
const dark = matchMedia('(prefers-color-scheme: dark)');
function applyTheme() {
  const light = theme === 'light' || (theme === 'system' && !dark.matches);
  document.documentElement.classList.toggle('light', light);
  document.documentElement.classList.toggle('dark', !light);
}
dark.addEventListener('change', () => { applyTheme(); render(); });
applyTheme();

const settings = (() => { try { return { ...SETTINGS, ...JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? '{}') }; } catch { return { ...SETTINGS }; } })();

/* ---------------------------------------------------------------- the app the parts share */

const app = {
  get state() { return state; },
  act, commit, sync, signal, notify, inRoom, status, screen, media, edgeOf, linkedWith, zoneMeta, label, zoneOnEdges, openCanvas,
  dialog, confirm, copy, dropdown,
  user: USER,
  isOnline: connected,
  fresh: new Set(),                // media added this visit: "New"
  uploads: [],                     // Upload's tasks: { id, file, status, progress }
  email: { status: 'idle' },
  videoState: new Map(),           // screen id → its video's position, from the screen
  ui: UI(),
  canvas: null,                    // canvas.js: { centre, centerOn, select, home, toWorld, capture, focusNote }
  openEmail: () => {},             // library.js sets it
  showLibrary: () => {},           // library.js sets it: (section)
  openSettings: () => {}, openCanvases: () => {}, saveAs: () => {}, openShare: () => {},   // chrome.js sets them
  pickFiles: () => {}, screenMenu: () => {}, addScreen: () => {}, openRoom: () => {},   // library.js sets them
  openEnvironment: () => {},       // envsheet.js sets it
  tourMenu: () => {}, openArea: () => {},   // guide.js sets them
  onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  onEvent(fn) { eventFns.add(fn); return () => eventFns.delete(fn); },
  get theme() { return theme; },
  get isLight() { return document.documentElement.classList.contains('light'); },
  setTheme(t) { theme = t; try { localStorage.setItem(THEME_KEY, t); } catch { /* private mode */ } applyTheme(); render(); },
  setting: (key) => settings[key],
  setSetting(key, v) { settings[key] = v; try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); } catch { /* private mode */ } render(); },
};

/* ---------------------------------------------------------------- shell */

const root = document.getElementById('app');
root.innerHTML = `
  <header class="gt" data-testid="title-bar"></header>
  <div class="pc">
    <main class="pc-stage" data-testid="canvas">
      ${EDGES.map((e) => `<div class="pc-edge ${e}" data-edge="${e}"></div>`).join('')}
      <div class="pc-canvas" tabindex="0" role="application" aria-label="Canvas" data-testid="canvas-surface"></div>
    </main>
    <section class="pc-lib" aria-label="Library" data-testid="bottom-panel"></section>
  </div>`;

// Everything here is dragged by pointer (drag.js, canvas.js): the browser's own drag would cancel it.
root.addEventListener('dragstart', (e) => e.preventDefault());

const parts = [
  initBar(app, root.querySelector('.gt')),
  initCanvas(app, root.querySelector('.pc-canvas')),
  initEdges(app, root.querySelector('.pc-stage')),
  initLibrary(app, root.querySelector('.pc-lib')),
  initEnvSheet(app, root.querySelector('.pc')),
  initGuide(app),
];

function render() {
  // This page draws what's drawn on a screen too (a whiteboard faint behind its screen's name, edges.js).
  setPushState(state);
  for (const p of parts) p.render();
  emit();
}

render();
// Tell any screen and any other Grid page already open: everything starts again.
channel.post({ type: 'state', state, from: me });
