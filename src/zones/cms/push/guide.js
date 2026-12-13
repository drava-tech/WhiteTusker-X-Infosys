// The Grid's feature walkthroughs: the client's feature guide, area by area (../script.js,
// GRID_FEATURES), shown on the real console. Each area's features in turn, one panel saying what
// each is: an `explain` feature is outlined and its parts labelled on the console, and Next moves
// on; the others are hands-on: a small hand shows the move on the real controls (dragging a note
// out of the rail, writing, rubbing out) with a thin outline round what to use, again and again
// until the visitor does it. Doing it (a note typed on, a whiteboard written on…) shows a quick
// "Done" and the next feature starts by itself; Next skips it, Back goes back one. Plain and
// light: thin outlines, no shadows, nothing dimmed. On the kiosk in the room the panel is a pop-up
// on the room page beside the option, pointing at it: this page sends its words and where the
// option is (anchor, page px) and the room places it (CmsZone.js, Hud.coach / coachAt). On this
// page alone it sits in the canvas's bottom left corner, above Save as PDF. Close (×, or Esc) ends
// it, leaving the canvas as it is.
//
// Nothing starts by itself. On the kiosk in the room, the numbers beside it (CmsZone.js,
// Hud.features) start an area: the room sends { type: 'feature', area }. Help (?) in the top bar
// lists the areas too. Only areas with features written are offered (areas 1 and 2 so far).
//
// Everything sits on one layer that lets the pointer through (only the panel takes clicks), so the
// real drags and taps work under it; while a step points into a menu (the pen's colours) the layer
// goes just above menus, so its outline and hand show over the menu. On the kiosk (this page in an
// iframe) it pauses while the kiosk is put away, and tells the room which area is running (the
// active number) and which feature.

import './guide.css';
import { esc, h, icon } from '../app/ui.js';
import { GRID_FEATURES as W } from '../script.js';
import { isLocal } from './state.js';

const SITE = 'https://drava.technology';
const FINE = matchMedia('(pointer: fine)');
const REDUCED = matchMedia('(prefers-reduced-motion: reduce)');
const EDGE_ORDER = ['top', 'left', 'right'];
const OK_MS = 900;               // how long "Done" shows before the next step (a feature's okMs, if it has one)
const LAND_MS = 2600;            // "Done" after sending to a screen: long enough to see it land on the wall
const FINISH_MS = 4000;          // how long "You're ready" stays before the panel goes
const NARROW = 520;              // a canvas narrower than this (px) has the panel across it
/** Something a step opened that covers the console: a dialog, a menu, Environment's sheet. */
const OVERLAY = '.modal-wrap, .menu.dd, .pe-sheet.on';

/** "Tap" reads "Click" with a mouse. */
const say = (s) => (FINE.matches ? String(s ?? '').replace(/\b([Tt])ap\b/g, (_, t) => (t === 'T' ? 'Click' : 'click')) : String(s ?? ''));
const $ = (sel) => document.querySelector(sel);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const px = (v) => `${Math.round(v)}px`;
/** Inline styles (CSS names, custom properties too), each written only when it changes; '' removes one. */
const setStyle = (el, s) => { for (const k in s) if (el.style.getPropertyValue(k) !== s[k]) el.style.setProperty(k, s[k]); };
const setShown = (el, on) => { if (el.hidden === on) el.hidden = !on; };
/** An element's box on the page, or null when it isn't showing. */
const rectOf = (el) => {
  if (!(el instanceof Element) || !el.isConnected) return null;
  const r = el.getBoundingClientRect();
  return r.width || r.height ? r : null;
};
const box = (x) => (x instanceof Element ? rectOf(x) : x ?? null);
/** The box round two boxes ({ left, top, width, height }), either of which may be null. */
const union = (a, b) => {
  if (!a || !b) return a ?? b ?? null;
  const l = Math.min(a.left, b.left), t = Math.min(a.top, b.top);
  return { left: l, top: t, width: Math.max(a.left + a.width, b.left + b.width) - l, height: Math.max(a.top + a.height, b.top + b.height) - t };
};
const mid = (r) => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 });
const lerp = (a, b, k) => ({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k });
const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
const easeOut = (t) => 1 - (1 - t) ** 3;
const linear = (t) => t;

export function initGuide(app) {
  /* ---------------------------------------------------------------- the layer */

  const layer = h(`<div class="pg-layer" hidden>
    <div class="pg-ring" hidden></div>
    <div class="pg-zone" hidden><span></span></div>
    <svg class="pg-svg" aria-hidden="true"><defs><marker id="pg-head" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z"/></marker></defs>
      <polyline class="pg-ink"/><line class="pg-arrow" marker-end="url(#pg-head)"/></svg>
    <div class="pg-tags" aria-hidden="true"></div>
    <div class="pg-ghost" hidden></div>
    <i class="pg-ripple" aria-hidden="true"></i>
    <div class="pg-hand" data-pose="point" hidden aria-hidden="true">
      <i class="pg-hold"></i><i class="pg-touch"></i>
      <span class="pg-h point">${icon('Pointer')}</span><span class="pg-h grab">${icon('HandGrab')}</span><span class="pg-h erase">${icon('Eraser')}</span>
    </div>
  </div>`);
  // The panel sits on its own, above dialogs (their dimmed backdrop would hide it): it asks to
  // close what's open before the next step, and it's in a corner no dialog, menu or sheet uses.
  const panel = h(`<section class="pg-panel" role="status" aria-live="polite" aria-label="${esc(W.menu.title)}" hidden></section>`);
  document.body.append(layer, panel);
  const q = (s) => layer.querySelector(s);
  const ring = q('.pg-ring'), zone = q('.pg-zone'), tagsEl = q('.pg-tags'), ghost = q('.pg-ghost'), ripple = q('.pg-ripple');
  const hand = q('.pg-hand'), ink = q('.pg-ink'), arrow = q('.pg-arrow');

  /* ---------------------------------------------------------------- what the steps point at */

  const canvasEl = () => app.canvas.el;
  const canvasBox = () => canvasEl().getBoundingClientRect();
  const mediaCard = () => [...app.state.items].reverse().find((i) => !isLocal(i) && app.media(i.mediaId)) ?? null;
  const cardEl = (it) => (it ? document.querySelector(`.pc-card[data-card="${CSS.escape(it.id)}"]`) : null);
  const tile = () => $('.pc-lib .pl-m:has(img)') ?? $('.pc-lib .pl-m');
  /** The newest whiteboard on the canvas, and the rail's button that opens one. */
  const boardCard = () => [...app.state.items].reverse().find((i) => i.kind === 'board') ?? null;
  const boardBtn = () => $('.pc-rail.left [data-rail="board"]');
  /** The whiteboard's Send to (it shows while the card is selected). */
  const boardSend = () => cardEl(boardCard())?.querySelector('.pc-csend') ?? null;
  /** The screens on the edges that show, top first. */
  const slots = () => EDGE_ORDER.flatMap((e) => [...document.querySelectorAll(`.pc-edge.${e}:not([hidden]) .pc-slot.on:not(.sharing)`)]);
  const overlayOpen = () => !!document.querySelector(OVERLAY);
  const closeMenus = () => document.querySelectorAll('.menu.dd').forEach((m) => m.__close?.());
  /**
   * Where to drop a file: the middle of the canvas, clear of the panel when it's over the canvas (a
   * phone): above it when it spans the canvas (upright), else beside it, before the right-hand rail.
   */
  const dropZone = () => {
    const c = canvasBox();
    const z = { left: c.left + c.width * 0.32, top: c.top + c.height * 0.26, width: c.width * 0.36, height: c.height * 0.4 };
    const p = embedded || panel.hidden ? null : panel.getBoundingClientRect();
    if (!p || p.top >= z.top + z.height || p.bottom <= z.top || p.left >= z.left + z.width || p.right <= z.left) return z;
    if (c.width >= NARROW) return { ...z, left: p.right + 16, width: Math.max(60, Math.min(z.width, c.right - 56 - (p.right + 16))) };
    const bottom = p.top - 12, top = Math.min(z.top, Math.max(c.top + 96, bottom - c.height * 0.3));
    return { ...z, top, height: Math.max(40, bottom - top) };
  };
  /** A spot on the canvas with nothing on it (for a press, or writing). */
  function emptySpot() {
    const c = canvasBox();
    for (const [fx, fy] of [[0.5, 0.62], [0.5, 0.8], [0.32, 0.72], [0.68, 0.72], [0.5, 0.35], [0.3, 0.45], [0.7, 0.45], [0.22, 0.85], [0.78, 0.85]]) {
      const p = { x: c.left + c.width * fx, y: c.top + c.height * fy };
      const hit = document.elementFromPoint(p.x, p.y);
      if (hit?.closest('.pc-canvas') && !hit.closest('.pc-card, button, .pc-tl, .pc-tr, .pc-bl, .pc-nav, .pc-rail, .pc-key, .pc-cc')) return p;
    }
    return mid(c);
  }
  /** A card to work with: the last media card, or a new one from the first picture; brought into view. */
  function ensureCard() {
    let it = mediaCard();
    if (!it) {
      const m = app.state.media.find((x) => x.type === 'image') ?? app.state.media[0];
      if (m) app.act.addCard(m.id);
      it = mediaCard();
    }
    intoView(it);
    return it;
  }
  /** A card brought into view, if it isn't. */
  function intoView(it) {
    const r = rectOf(cardEl(it)), c = canvasBox();
    if (it && (!r || r.right < c.left || r.left > c.right || r.bottom < c.top || r.top > c.bottom)) app.canvas.centerOn(it.x + it.w / 2, it.y + it.h / 2);
  }
  /** What the ghost under the hand looks like: a file's picture, a card's, or the canvas itself. */
  const lookOf = (m) => (m?.type === 'image' ? { src: m.url } : { kind: m ? 'file' : 'canvas' });
  const tileLook = () => ({ src: tile()?.querySelector('img')?.src ?? null });

  /* ---------------------------------------------------------------- the hand's moves (a list of beats, measured afresh each time round) */

  /** From a little way off toward the middle of the page. */
  const approach = (p, d = 60) => {
    const dx = innerWidth / 2 - p.x, dy = innerHeight / 2 - p.y, l = Math.hypot(dx, dy) || 1;
    return { x: p.x + (dx / l) * d, y: p.y + (dy / l) * d };
  };
  function tapAt(el) {
    const r = box(el);
    if (!r) return null;
    const p = mid(r);
    return [
      { d: 450, from: approach(p), to: p, alpha: [0, 1], ease: easeOut },
      { d: 170, from: p, press: true, ripple: true, key: true },
      { d: 700, from: p },
      { d: 350, from: p, alpha: [1, 0] },
      { d: 650, hidden: true },
    ];
  }
  function drag(a, b, look) {
    return Object.assign([
      { d: 420, from: approach(a), to: a, alpha: [0, 1], ease: easeOut },
      { d: 240, from: a, pose: 'grab', press: true, ghost: { look } },
      { d: 1100, from: a, to: b, pose: 'grab', press: true, ghost: { look }, ease },
      { d: 220, from: b, ripple: true, key: true },
      { d: 500, from: b, alpha: [1, 0] },
      { d: 700, hidden: true },
    ], { arrow: [a, b] });
  }
  /** Grab, pull back a little toward the target, and flick: the card flies on to the screen, which lights up. */
  function toss(a, b, glow, look, { hold = false } = {}) {
    const pull = lerp(a, b, 0.16), follow = lerp(a, b, 0.3);
    return Object.assign([
      { d: 420, from: approach(a), to: a, alpha: [0, 1], ease: easeOut },
      ...(hold ? [{ d: 650, from: a, press: true, hold: true }] : []),
      { d: 240, from: a, pose: 'grab', press: true, ghost: { look, scale: hold ? [0.7, 1] : [1, 1] } },
      { d: 420, from: a, to: pull, pose: 'grab', press: true, ghost: { look }, ease },
      { d: 340, from: pull, to: follow, ghost: { look, from: pull, to: b, scale: [1, 0.35], alpha: [0.95, 0.15] }, glow, ease: easeOut, key: true },
      { d: 300, from: follow, alpha: [1, 0], glow },
      { d: 800, hidden: true, glow },
    ], { arrow: [a, b] });
  }
  /** Writing: a loop across the spot, the line drawn as the hand goes; `span` px wide. */
  function scribble(p, span = 180) {
    const path = [], h = span / 2, k = span / 180;
    for (let i = 0; i <= 40; i++) { const t = i / 40; path.push({ x: p.x - h + span * t + Math.sin(t * Math.PI * 6) * 10 * k, y: p.y + Math.sin(t * Math.PI * 4) * 22 * k }); }
    return [
      { d: 420, from: approach(path[0]), to: path[0], alpha: [0, 1], ease: easeOut },
      { d: 1500, path, press: true, ink: true, ease: linear, key: true },
      { d: 350, from: path.at(-1), alpha: [1, 0] },
      { d: 700, hidden: true },
    ];
  }
  /** Rubbing out: back and forth across a box (a line written), the eraser in hand; nothing drawn. */
  function rub(r) {
    const p = mid(r), span = Math.max(40, r.width * 0.9), lift = Math.min(8, r.height * 0.15), path = [];
    for (let i = 0; i <= 24; i++) { const t = i / 24; path.push({ x: p.x + (Math.sin(t * Math.PI * 4) * span) / 2, y: p.y + Math.sin(t * Math.PI * 8) * lift }); }
    return [
      { d: 420, from: approach(path[0]), to: path[0], alpha: [0, 1], ease: easeOut, pose: 'erase' },
      { d: 1300, path, press: true, pose: 'erase', ease: linear, key: true },
      { d: 350, from: path.at(-1), alpha: [1, 0], pose: 'erase' },
      { d: 700, hidden: true },
    ];
  }

  /* ---------------------------------------------------------------- the features */

  // Each feature, by its id in GRID_FEATURES: what to point at (target), the hand's move (anim, none
  // for an `explain` feature), labels on its parts (tags: [element, words, side]), a dashed box
  // (zone, with zoneLabel in it), and what finishes it (done: an event from the console). phase:
  // which part of a feature it's at (its own words in GRID_FEATURES, by the phase's name); enter:
  // what to do as a phase starts; after: 'close', any menu it left open (the pen's) closes as it
  // ends, so the next one isn't held up by it; okMs: how long its "Done" shows (OK_MS if none).
  // (drag, tile and dropZone above are for the areas still to write: Screens.)
  const T = W.tags;
  const railBtn = (a) => $(`.pc-rail.left [data-rail="${a}"]`);
  /**
   * Where to drop a note or a whiteboard from the rail: a box on the canvas near the rail, clear of
   * the cards, the canvas's own hint, its bars and (on this page alone) the panel; the first clear
   * one of a few, else the first.
   */
  const DROP_SPOTS = [[0.3, 0.3], [0.3, 0.72], [0.5, 0.28], [0.5, 0.74], [0.7, 0.3], [0.7, 0.72]];
  function dropSpot() {
    const c = canvasBox();
    const w = c.width * 0.26, hh = c.height * 0.3;
    const busy = [...document.querySelectorAll('.pc-card'), $('.pc-empty'), $('.pc-tl'), $('.pc-tr'), $('.pc-key'), embedded ? null : panel].map(rectOf).filter(Boolean);
    const at = ([fx, fy]) => ({ left: c.left + c.width * fx - w / 2, top: c.top + c.height * fy - hh / 2, width: w, height: hh });
    const clear = (b) => !busy.some((r) => r.left < b.left + b.width && r.right > b.left && r.top < b.top + b.height && r.bottom > b.top);
    return DROP_SPOTS.map(at).find(clear) ?? at(DROP_SPOTS[0]);
  }
  /** The hand drags a note (or a whiteboard) off the rail's button and drops it in dropSpot. */
  const railDrag = (kind) => {
    const a = rectOf(railBtn(kind)), b = dropSpot();
    return a && drag(mid(a), mid(b), { kind });
  };
  /** A card of `kind` put on the canvas since this feature started (not one that was there). */
  const fresh = (kind) => [...app.state.items].reverse().find((i) => i.kind === kind && !seen.has(i.id)) ?? null;
  /** The pen's buttons at the top left: Select, Pen, Eraser. */
  const modeBtn = (m) => $(`[data-mode="${m}"]`);
  /** Any writing, on the canvas or on a card. */
  const hasInk = () => app.state.ink.canvas.length > 0 || Object.values(app.state.ink.cards).some((l) => l?.length > 0);
  /**
   * The box round the newest line (page px), big enough for the eraser's reach: on the picture card
   * first, then on the canvas, then on any card; null when it's out of view.
   */
  function inkBox() {
    const strokes = (card) => (card ? app.state.ink.cards[card.id] : app.state.ink.canvas) ?? [];
    for (const card of [mediaCard(), null, ...app.state.items]) {
      const s = strokes(card).at(-1);
      if (!s?.points?.length) continue;
      const pts = s.points.map(([x, y]) => (card ? app.canvas.toScreen(card.x + x * card.w, card.y + y * card.h) : app.canvas.toScreen(x, y)));
      const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
      const l = Math.min(...xs), r = Math.max(...xs), t = Math.min(...ys), b = Math.max(...ys);
      const w = Math.max(r - l + 20, 28), hh = Math.max(b - t + 20, 28);
      const out = { left: (l + r) / 2 - w / 2, top: (t + b) / 2 - hh / 2, width: w, height: hh };
      const c = canvasBox();
      return out.left > c.right || out.left + w < c.left || out.top > c.bottom || out.top + hh < c.top ? null : out;
    }
    return null;
  }
  /**
   * Area 2's start: one picture to work on, through all its steps. What's on a screen is never
   * touched: cards that are on one (or the whole canvas, while it's shared) stay as they are, and
   * the screens keep what they show. The rest (what an earlier area left lying about) comes off,
   * so nothing sits on the picture. The picture: one already there (on a screen, say), else a new
   * one in the middle of the screen box, big; selected, with Select on, in one change for the room
   * and the kiosk.
   */
  function startCanvas() {
    closeMenus();
    if (app.ui.mode !== 'select') modeBtn('select')?.click();
    const st = app.state;
    if (!st.share.length) {
      const shown = new Set(st.screens.flatMap((s) => [s.boardId, ...Object.values(s.zoneBoards ?? {})]).filter(Boolean));
      const keep = (i) => !!i.liveOn || shown.has(i.id);
      for (const i of st.items) if (!keep(i)) delete st.ink.cards[i.id];
      st.items = st.items.filter(keep);
      st.ink.canvas = [];
    }
    let it = mediaCard();
    const m = !it && (st.media.find((x) => x.type === 'image') ?? st.media[0]);
    if (m) {
      it = { id: crypto.randomUUID?.() ?? `g-${Date.now().toString(36)}`, mediaId: m.id, x: -480, y: -270, w: 960, h: 540, liveOn: null };
      st.items = [...st.items, it];
    }
    app.commit();
    linesAtStart = cardLines();
    app.canvas.home();
    intoView(it);
    if (it) app.canvas.select(it.id);
  }
  /** The picture, writing and all, selected and in view, with Select on (it's moved, not drawn on). */
  function holdCard() {
    closeMenus();
    if (app.ui.mode !== 'select') modeBtn('select')?.click();
    const it = ensureCard();
    if (it) app.canvas.select(it.id);
  }
  /** How many lines are on the picture card. */
  const cardLines = () => { const it = mediaCard(); return (it && app.state.ink.cards[it.id]?.length) || 0; };
  /** The picture's lines as the pen step started (a picture kept from before may have some). */
  let linesAtStart = 0;
  /** The picture card's Send to (it shows while the card is selected). */
  const cardSend = () => cardEl(mediaCard())?.querySelector('.pc-csend') ?? null;
  /** The screen the hand swipes the picture at: another one each time round. */
  const swipeSlot = (n) => { const l = slots(); return l.length ? l[n % l.length] : null; };
  /** The hand writes across the picture card. */
  const writeOnCard = () => { const c = rectOf(cardEl(mediaCard())); return c && scribble(mid(c), Math.min(180, c.width * 0.6)); };

  const FEATURES = {
    canvas: {
      target: () => canvasEl(),
      tags: () => [[$('.pc-key'), T.map, 'left'], [$('.pc-nav [data-zoom="0"]'), T.home, 'left']],
    },
    note: {
      // Drag Note off the rail onto the canvas (a tap puts one in the middle); it lands clean, not
      // selected, with Select on and the caret in it (main.js, addLocal): then type on it.
      phase: () => (fresh('note') ? 'type' : 'main'),
      target: (ph) => (ph === 'type' ? cardEl(fresh('note')) : railBtn('note')),
      zone: (ph) => (ph === 'main' ? dropSpot() : null),
      zoneLabel: T.drop,
      // Typing: no hand (a tap would select the note and show its controls); the outline and the
      // pop-up beside it say where.
      anim: (n, ph) => (ph === 'main' ? railDrag('note') : null),
      done: { event: 'note', test: (ev) => ev.id === fresh('note')?.id },
    },
    board: {
      // Drag Whiteboard off the rail onto the canvas (it lands with the pen on); the pen if it's
      // off; then write on it.
      phase: () => (!fresh('board') ? 'main' : app.ui.mode === 'pen' ? 'write' : 'pen'),
      prep: () => intoView(fresh('board')),
      target: (ph) => (ph === 'main' ? railBtn('board') : ph === 'pen' ? $('[data-mode="pen"]') : cardEl(fresh('board'))),
      zone: (ph) => (ph === 'main' ? dropSpot() : null),
      zoneLabel: T.drop,
      anim: (n, ph) => {
        if (ph === 'main') return railDrag('board');
        if (ph === 'pen') return tapAt($('[data-mode="pen"]'));
        const c = rectOf(cardEl(fresh('board')));
        return c && scribble(mid(c), Math.min(180, c.width * 0.6));
      },
      done: { event: 'ink', test: (ev) => ev.target === fresh('board')?.id },
    },
    boardsend: {
      // The whiteboard (the last one, or a new one if there's none) selected, so its Send to shows:
      // tap it and pick a screen; the room's wall shows the whiteboard (main.js, pushBoard).
      prep: () => {
        if (!boardCard()) app.act.addLocal('board');
        const it = boardCard();
        intoView(it);
        if (it) app.canvas.select(it.id);
      },
      target: () => (rectOf(boardSend()) ? boardSend() : cardEl(boardCard())),
      anim: () => tapAt(boardSend()),
      done: { event: 'push', test: (ev) => !!ev.board && !!boardCard()?.liveOn },
    },

    /* 2 · Pen and writing */
    pen: {
      // Area 2 starts: one picture in the middle (startCanvas). Pick the pen (it opens its menu, which writing doesn't
      // need: it closes), write on the picture, then show it to the room: Select back on, the
      // picture selected so its Send to shows; tap it and pick a screen. The wall shows the picture
      // with the writing on it (main.js, resolvePush).
      // Written on in this step (more lines than it started with): on to Send to.
      phase: () => (cardLines() > linesAtStart ? 'send' : app.ui.mode === 'pen' ? 'write' : 'main'),
      prep: startCanvas,
      enter: (ph) => {
        if (ph === 'write') { closeMenus(); ensureCard(); }
        if (ph === 'send') {
          closeMenus();
          if (app.ui.mode !== 'select') modeBtn('select')?.click();
          const it = mediaCard();
          intoView(it);
          if (it) app.canvas.select(it.id);
        }
      },
      target: (ph) => (ph === 'send' ? (rectOf(cardSend()) ? cardSend() : cardEl(mediaCard())) : ph === 'write' ? cardEl(mediaCard()) : modeBtn('pen')),
      anim: (n, ph) => (ph === 'send' ? tapAt(cardSend()) : ph === 'write' ? writeOnCard() : tapAt(modeBtn('pen'))),
      done: { event: 'push', test: () => !!mediaCard()?.liveOn },
      okMs: LAND_MS,
      after: 'close',
    },
    swipe: {
      // The same picture, writing and all, Select on: hold it and swipe it at a screen on an edge,
      // or drop it on one. Send to doesn't count here: this one is the swipe.
      prep: holdCard,
      target: () => cardEl(mediaCard()),
      anim: (n) => {
        const it = mediaCard(), a = rectOf(cardEl(it)), s = swipeSlot(n), b = rectOf(s);
        return a && b && toss(mid(a), mid(b), s, lookOf(app.media(it.mediaId)));
      },
      done: { event: 'push', test: (ev) => ev.via === 'throw' || ev.via === 'drop' },
      okMs: LAND_MS,
    },
    eraser: {
      // What the visitor wrote in the first step: pick the eraser and rub it out (it comes off the
      // walls showing the picture too). With nothing written, the pen and a line first.
      phase: () => (hasInk() ? (app.ui.mode === 'eraser' ? 'rub' : 'main') : app.ui.mode === 'pen' ? 'write' : 'pen'),
      prep: closeMenus,
      enter: (ph) => { if (ph === 'write') { closeMenus(); ensureCard(); } },
      target: (ph) => (ph === 'rub' ? inkBox() : ph === 'write' ? cardEl(mediaCard()) : modeBtn(ph === 'pen' ? 'pen' : 'eraser')),
      anim: (n, ph) => {
        if (ph === 'rub') { const r = inkBox(); return r && rub(r); }
        if (ph === 'write') return writeOnCard();
        return tapAt(modeBtn(ph === 'pen' ? 'pen' : 'eraser'));
      },
      done: { event: 'erase' },
      after: 'close',
    },
    colour: {
      // The same picture; the pen opens its menu; then a colour in it, the outline and the hand
      // over the menu (layout).
      phase: () => ($('.pen-menu') ? 'pick' : 'main'),
      target: (ph) => (ph === 'pick' ? $('.pen-menu .pen-cols') : modeBtn('pen')),
      anim: (n, ph) => {
        if (ph !== 'pick') return tapAt(modeBtn('pen'));
        // A different colour from the pen's, another each time round.
        const list = [...document.querySelectorAll('.pen-menu .pen-cols [data-c]:not(.on)')];
        return list.length ? tapAt(list[(n * 5) % list.length]) : null;
      },
      done: { click: '.pen-cols [data-c]' },
      after: 'close',
    },
    // Told, not shown: nothing outlined, no hand.
    touch: {},
  };

  /* ---------------------------------------------------------------- state */

  let view = null;                 // null | 'step' | 'finish'
  let area = null, steps = [];     // the area running (GRID_FEATURES.areas) and its features, as steps
  let run = { i: 0 };
  let seen = new Set();            // the cards on the canvas when the feature started (fresh)
  let cur = null, phase = null, armed = false, okTimer = 0, finishTimer = 0, paused = false;
  let blocked = false;             // a dialog, menu or sheet from the last step is still open: the hand waits

  const embedded = (() => { try { return window.parent !== window; } catch { return true; } })();
  /** Tell the room which feature this is, or null when none is showing. */
  const tell = (step) => { if (embedded) try { window.parent.postMessage({ source: 'grid-guide', step }, location.origin); } catch { /* the room has gone */ } };

  const phaseOf = (s) => (s.needs === 'select' && app.ui.mode !== 'select' ? 'select' : s.phase?.() ?? 'main');
  const targetOf = (s, ph) => (ph === 'select' ? $('[data-mode="select"]') : s.target?.(ph));
  const wordsOf = (s, ph) => (ph === 'select' ? W.needSelect : (ph !== 'main' && s.words[ph]) || s.words);

  /* ---------------------------------------------------------------- the panel */

  // What the panel says, as data: { kind: 'step' | 'finish', … } or null for none. On the kiosk in
  // the room (embedded) it's sent to the room, which shows it as a pop-up beside the option (its
  // anchor, sent too), big enough to read; on this page alone it's drawn here, bottom left.
  const post = (msg) => { try { window.parent.postMessage({ source: 'grid-guide', ...msg }, location.origin); } catch { /* the room has gone */ } };

  function stepPanel(ok = false) {
    const w = wordsOf(cur, phase), L = W.labels;
    const n = run.i + 1, total = steps.length;
    return {
      kind: 'step', chapter: `${String(area.n).padStart(2, '0')} · ${area.title}`, step: `${n} ${L.of} ${total}`, k: n / total, n, total,
      title: say(w.title), body: say(blocked ? L.closeFirst : w.body), closeFirst: blocked, ok, explain: !!cur.explain, canBack: run.i > 0,
      labels: { done: L.done, back: L.back, next: n === total ? L.finish : L.next, close: L.close },
    };
  }
  const drawPanel = () => showPanel(stepPanel());
  /** Where the option is (page px), for the room's pop-up: sent when it moves; null when there's none. */
  let anchorKey = '';
  function sendAnchor(r) {
    if (!embedded) return;
    const a = r ? { left: Math.round(r.left), top: Math.round(r.top), width: Math.round(r.width), height: Math.round(r.height), vw: innerWidth, vh: innerHeight } : null;
    const key = a ? Object.values(a).join(',') : '';
    if (key === anchorKey) return;
    anchorKey = key;
    post({ anchor: a });
  }

  function showPanel(c) {
    if (embedded) { panel.hidden = true; post({ panel: c }); return; }
    panel.hidden = !c;
    if (!c) return;
    panel.classList.toggle('ok', !!c.ok);
    panel.classList.toggle('finish', c.kind === 'finish');
    panel.innerHTML = c.kind === 'finish'
      ? `<i class="pg-bar" style="--k:1"></i><div class="pg-done">${icon('CircleCheck', 'ico')}<div><h3>${esc(c.title)}</h3><p>${esc(c.body)}</p></div></div>`
      : `<i class="pg-bar" style="--k:${c.k.toFixed(3)}"></i>
        <div class="pg-meta"><span>${esc(c.chapter)}</span><span>${esc(c.step)}</span></div>
        <h3>${esc(c.title)}</h3>
        <p class="${c.closeFirst ? 'pg-close' : ''}">${esc(c.body)}</p>
        <div class="pg-ok">${icon('CircleCheck', 'ico sm')}${esc(c.labels.done)}</div>
        <div class="pg-links">${c.canBack ? `<button type="button" data-g="back">${esc(c.labels.back)}</button>` : ''}<button type="button" class="pg-end" data-g="skip">${esc(c.labels.next)}</button><button type="button" data-g="end">${esc(c.labels.close)}</button></div>`;
    placePanel();
  }

  /*
   * In the canvas's bottom left corner: above Save as PDF (with room for its label, shown on hover),
   * right of the left-hand rail. On a narrow canvas (a phone upright) it spans the canvas instead,
   * above Save as PDF and Home. The page's own corner is the library's, with its own buttons.
   * In three parts, so layout() can measure everything before it writes anything.
   */
  /** The boxes the panel is placed by, or null when it isn't showing. */
  const panelBoxes = () => (embedded || panel.hidden ? null : { c: canvasBox(), bl: rectOf($('.pc-bl')), rail: rectOf($('.pc-rail.left > div')), tl: rectOf($('.pc-tl')) });
  /** Its width, the one style its size depends on: set before it's measured. */
  const sizePanel = (b) => { if (b) setStyle(panel, { width: b.c.width < NARROW ? px(b.c.width - 16) : '' }); };
  /** Where it goes, from those boxes and its own size. */
  function panelSpot(b) {
    if (!b) return null;
    const { c, bl, rail, tl } = b;
    const pw = panel.offsetWidth, ph = panel.offsetHeight;
    const x = c.width < NARROW ? c.left + 8 : Math.max(c.left + 8, rail ? rail.right + 10 : c.left + 8);
    // Never over the pen's toolbar, even on a short canvas (a phone on its side).
    const y = Math.max(tl ? tl.bottom + 8 : 8, (bl ? bl.top - (FINE.matches ? 32 : 8) : c.bottom - 8) - ph);
    return { left: px(clamp(x, 8, innerWidth - pw - 8)), top: px(clamp(y, 8, innerHeight - ph - 8)) };
  }
  function placePanel() {
    const b = panelBoxes();
    sizePanel(b);
    const at = panelSpot(b);
    if (at) setStyle(panel, at);
  }

  /* ---------------------------------------------------------------- labels */

  let tagKey = '';
  /** The labels' words, rewritten only when they change. */
  function setTags(list) {
    const key = list.map(([, t, s]) => `${t}|${s}`).join('~');
    if (key === tagKey && tagsEl.children.length === list.length) return;
    tagsEl.innerHTML = list.map(([, t]) => `<span class="pg-tag">${esc(t)}</span>`).join('');
    tagKey = key;
  }
  /** Where each label goes, from its part's box (null: the part isn't showing) and its own size. */
  const tagSpots = (list, rects) => [...tagsEl.children].map((tag, i) => {
    const r = rects[i], side = list[i][2];
    if (!r) return null;
    const tw = tag.offsetWidth, th = tag.offsetHeight, g = 6;
    let x = r.left + r.width / 2 - tw / 2, y = r.bottom + g;
    if (side === 'bottom2') y = r.bottom + g + th + 4;
    if (side === 'top') y = r.top - g - th;
    if (side === 'left') { x = r.left - g - tw; y = r.top + r.height / 2 - th / 2; }
    if (side === 'right') { x = r.right + g; y = r.top + r.height / 2 - th / 2; }
    return { left: px(clamp(x, 4, innerWidth - tw - 4)), top: px(clamp(y, 4, innerHeight - th - 4)), side };
  });

  /* ---------------------------------------------------------------- following the page */

  // Each tick measures everything first and then writes, so it costs one layout rather than one
  // per element; a value that hasn't changed isn't written at all, so a still page costs nothing.
  function layout() {
    if (paused || !view) return;
    if (view === 'finish') { placePanel(); return; }
    if (!cur) return;
    if (!okTimer) {
      if (blocked && !overlayOpen()) {
        // What covered the console has gone: the step starts properly now.
        blocked = false;
        try { cur.prep?.(); } catch (err) { console.error(err); }
        phase = phaseOf(cur);
        drawPanel();
        startAnim();
      }
      const ph = phaseOf(cur);
      if (ph !== phase) {
        phase = ph;
        try { cur.enter?.(ph); } catch (err) { console.error(err); }
        drawPanel();
        startAnim();
      }
    }
    // Measure.
    const quiet = blocked || okTimer || phase === 'select';
    const list = quiet ? [] : cur.tags?.(phase) ?? [];
    const tgt = blocked ? null : targetOf(cur, phase);
    const r = box(tgt);
    // A part inside a menu (the pen's colours): the outline and the hand go above the menu.
    const onMenu = !!r && tgt instanceof Element && !!tgt.closest('.menu.dd');
    const z = quiet ? null : box(cur.zone?.(phase));
    const tagRects = list.map(([el]) => rectOf(el));
    const menu = embedded ? rectOf($('.menu.dd')) : null;
    const pb = panelBoxes();
    // What the labels' and the panel's sizes depend on (seldom changes), then their sizes.
    setTags(list);
    [...tagsEl.children].forEach((tag, i) => setShown(tag, !!tagRects[i]));
    sizePanel(pb);
    const spots = tagSpots(list, tagRects);
    const at = panelSpot(pb);
    // Write.
    if (r) {
      const pad = r.width > innerWidth * 0.6 ? -3 : 5;   // round the canvas itself: just inside it
      setStyle(ring, { left: px(r.left - pad), top: px(r.top - pad), width: px(r.width + pad * 2), height: px(r.height + pad * 2) });
    }
    setShown(ring, !!r && !okTimer);
    if (layer.classList.contains('top') !== onMenu) layer.classList.toggle('top', onMenu);
    setShown(zone, !!z);
    if (z) setStyle(zone, { left: px(z.left), top: px(z.top), width: px(z.width), height: px(z.height) });
    [...tagsEl.children].forEach((tag, i) => {
      const s = spots[i];
      if (!s) return;
      setStyle(tag, { left: s.left, top: s.top });
      if (tag.dataset.side !== s.side) tag.dataset.side = s.side;
    });
    if (at) setStyle(panel, at);
    // The room's pop-up goes beside the option (or the dashed box), pointing at it; and beside a
    // menu the option opened (Send to's screens, the pen's colours), not over it. A step with
    // nothing to point at (one that's only told) has the canvas, so the pop-up stays by the kiosk
    // rather than dropping to the room's corner.
    sendAnchor(union(r ?? z, menu) ?? (blocked ? null : canvasBox()));
  }
  setInterval(layout, 160);
  addEventListener('resize', layout);

  /* ---------------------------------------------------------------- the hand */

  let beats = null, t0 = 0, raf = 0, cycle = 0, beatIdx = -1, glowing = null, again = 0;
  function startAnim() {
    cycle = 0;
    nextCycle();
  }
  function stopAnim() {
    cancelAnimationFrame(raf);
    clearTimeout(again);
    raf = 0;
    beats = null;
    hand.hidden = ghost.hidden = true;
    ink.setAttribute('points', '');
    arrow.style.display = 'none';
    glow(null);
  }
  function glow(el) {
    if (glowing === el) return;
    glowing?.classList.remove('pg-glow');
    glowing = el;
    el?.classList.add('pg-glow');
  }
  const showing = () => view === 'step' && !paused && !blocked && !okTimer && cur;
  function nextCycle() {
    clearTimeout(again);
    glow(null);
    ink.setAttribute('points', '');
    arrow.style.display = 'none';
    beats = showing() ? (phase === 'select' ? tapAt($('[data-mode="select"]')) : cur.anim?.(cycle, phase) ?? null) : null;
    cycle++;
    t0 = performance.now();
    beatIdx = -1;
    // Nothing to show yet (the thing isn't on the page, or something covers it): look again in a moment.
    if (!beats) { hand.hidden = ghost.hidden = true; cancelAnimationFrame(raf); raf = 0; if (view === 'step' && !cur?.explain) again = setTimeout(() => { if (showing()) nextCycle(); }, 1200); return; }
    if (REDUCED.matches) { still(); return; }
    if (!raf) raf = requestAnimationFrame(frame);
  }
  /** Reduced motion: the hand where it matters, and an arrow for a move. */
  function still() {
    cancelAnimationFrame(raf);
    raf = 0;
    const k = beats.find((b) => b.key) ?? beats[0];
    const p = k.path ? k.path.at(-1) : k.to ?? k.from;
    hand.hidden = false;
    hand.dataset.pose = k.pose ?? 'point';
    hand.style.opacity = '1';
    hand.style.transform = `translate(${p.x}px, ${p.y}px)`;
    ghost.hidden = true;
    if (beats.arrow) {
      const [a, b] = beats.arrow;
      Object.entries({ x1: a.x, y1: a.y, x2: b.x, y2: b.y }).forEach(([n, v]) => arrow.setAttribute(n, v.toFixed(1)));
      arrow.style.display = 'inline';   // the stylesheet hides it by default
    }
    // Measured again in a while, in case things moved.
    again = setTimeout(() => { if (showing()) nextCycle(); }, 1500);
  }
  function frame(now) {
    raf = 0;
    if (!beats || paused) return;
    let t = now - t0, i = 0;
    while (i < beats.length && t > beats[i].d) { t -= beats[i].d; i++; }
    if (i >= beats.length) { nextCycle(); return; }
    const b = beats[i], k = b.d ? Math.min(1, t / b.d) : 1;
    if (i !== beatIdx) { beatIdx = i; onBeat(b); }
    apply(b, k);
    raf = requestAnimationFrame(frame);
  }
  function onBeat(b) {
    if (b.ripple) {
      const p = b.to ?? b.from;
      ripple.style.left = `${p.x}px`;
      ripple.style.top = `${p.y}px`;
      ripple.classList.remove('go');
      void ripple.offsetWidth;   // restart its animation
      ripple.classList.add('go');
    }
    glow(b.glow ?? (b.hidden ? glowing : null));
    if (b.ghost) {
      const look = b.ghost.look ?? {};
      ghost.className = `pg-ghost ${look.kind ?? ''}`;
      ghost.style.backgroundImage = look.src ? `url("${look.src.replace(/"/g, '%22')}")` : '';
    }
  }
  function apply(b, k) {
    if (b.hidden) { hand.hidden = ghost.hidden = true; return; }
    const e = (b.ease ?? ease)(k);
    let p;
    if (b.path) {
      const n = b.path.length - 1, f = e * n, j = Math.min(n - 1, Math.floor(f));
      p = lerp(b.path[j], b.path[j + 1], f - j);
      if (b.ink) {
        ink.style.stroke = app.ui.color;
        ink.setAttribute('points', [...b.path.slice(0, j + 1), p].map((q) => `${q.x.toFixed(1)},${q.y.toFixed(1)}`).join(' '));
      }
    } else p = lerp(b.from, b.to ?? b.from, e);
    hand.hidden = false;
    const pose = b.pose ?? 'point';
    if (hand.dataset.pose !== pose) hand.dataset.pose = pose;
    hand.classList.toggle('down', !!b.press);
    hand.classList.toggle('holding', !!b.hold);
    hand.style.setProperty('--k', String(b.hold ? k : 0));
    hand.style.opacity = b.alpha ? String(b.alpha[0] + (b.alpha[1] - b.alpha[0]) * k) : '1';
    hand.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px) scale(${b.press ? 0.9 : 1})`;
    if (b.ghost) {
      const g = b.ghost;
      const at = g.from ? lerp(g.from, g.to ?? g.from, e) : p;
      const s = g.scale ? g.scale[0] + (g.scale[1] - g.scale[0]) * e : 1;
      ghost.hidden = false;
      ghost.style.opacity = g.alpha ? String(g.alpha[0] + (g.alpha[1] - g.alpha[0]) * e) : '0.92';
      ghost.style.transform = `translate(${at.x.toFixed(1)}px, ${at.y.toFixed(1)}px) translate(-50%, -50%) scale(${s.toFixed(3)})`;
    } else ghost.hidden = true;
  }

  /* ---------------------------------------------------------------- moving through it */

  function clearTimers() {
    clearTimeout(okTimer);
    clearTimeout(finishTimer);
    okTimer = finishTimer = 0;
  }

  /** Leaving a step: a menu it opened (the pen's) closes with it, if it says so (after: 'close'). */
  function leave() {
    if (cur?.after === 'close') closeMenus();
  }

  function show(i) {
    leave();
    clearTimers();
    run.i = i;
    cur = steps[i];
    view = 'step';
    app.guiding = true;   // main.js: no toasts of its own while a feature is shown
    armed = false;
    layer.hidden = false;
    tagsEl.innerHTML = '';
    tagKey = '';
    seen = new Set(app.state.items.map((it) => it.id));
    zone.firstElementChild.textContent = cur.zoneLabel ?? '';
    // What the last step opened (a dialog, a menu, the sheet) stays until the visitor closes it.
    blocked = overlayOpen();
    try { if (!blocked) cur.prep?.(); } catch (err) { console.error(err); }
    armed = true;
    phase = phaseOf(cur);
    drawPanel();
    startAnim();
    tell(cur.id);
    requestAnimationFrame(layout);
  }

  function next() {
    if (view !== 'step') return;
    if (run.i >= steps.length - 1) { finish(); return; }
    show(run.i + 1);
  }
  function prev() {
    if (view !== 'step' || run.i === 0) return;
    show(run.i - 1);
  }
  /** The real thing was done: "Done", then on to the next step by itself. */
  function success() {
    if (okTimer || view !== 'step') return;
    showPanel(stepPanel(true));
    stopAnim();
    const at = run.i;
    okTimer = setTimeout(() => { okTimer = 0; if (run.i === at && view === 'step') next(); }, cur.okMs ?? OK_MS);
    layout();
  }

  function hideStep() {
    stopAnim();
    sendAnchor(null);
    ring.hidden = zone.hidden = true;
    layer.classList.remove('top');
    tagsEl.innerHTML = '';
    tagKey = '';
  }

  /** The last step done: "You're ready" in the panel for a few seconds, then it goes. */
  function finish() {
    leave();
    clearTimers();
    view = 'finish';
    cur = null;
    app.guiding = false;
    hideStep();
    showPanel({ kind: 'finish', title: W.finish.title.replace('{area}', area.title), body: say(W.finish.body) });
    tell(null);
    post({ area: null });
    finishTimer = setTimeout(end, FINISH_MS);
  }

  function end() {
    leave();
    clearTimers();
    // The screens stay as the visitor left them (a canvas shared in the tour stays shared): a reload
    // starts everything again (main.js).
    blocked = false;
    view = null;
    cur = null;
    app.guiding = false;
    hideStep();
    showPanel(null);
    layer.hidden = true;
    tell(null);
    post({ area: null });
  }

  /** The areas that have features written (GRID_FEATURES), each a walkthrough. */
  const AREAS = W.areas.filter((a) => a.features?.length);
  /** Area n's features, from the first (a number beside the kiosk, or Help). */
  function openArea(n) {
    const a = AREAS.find((x) => x.n === Number(n));
    if (!a) return;
    paused = false;
    closeMenus();
    area = a;
    steps = a.features.map((f) => ({ ...FEATURES[f.id], id: f.id, explain: !!f.explain, words: f }));
    post({ area: a.n });
    show(0);
  }
  app.openArea = openArea;

  /** Help (?): the areas, or the Grid's own site. */
  app.tourMenu = (anchor) => app.dropdown(anchor, `<div class="dd-label">${esc(W.menu.title)}</div>
    ${AREAS.map((a) => `<button data-area="${a.n}"><span class="pg-n">${a.n}</span><span class="pg-mt"><b>${esc(a.title)}</b><small>${esc(a.short)}</small></span></button>`).join('')}
    <hr><button data-site>${icon('ExternalLink', 'ico sm')} ${esc(W.menu.site)}</button>`, {
    align: 'end', width: 270,
    onMount(menu, close) {
      menu.classList.add('tour-menu');
      menu.addEventListener('click', (e) => {
        const n = e.target.closest('[data-area]')?.dataset.area;
        if (n != null) { close(); openArea(n); return; }
        if (e.target.closest('[data-site]')) { close(); window.open(SITE, '_blank', 'noopener,noreferrer'); }
      });
    },
  });

  panel.addEventListener('click', (e) => {
    const g = e.target.closest('[data-g]')?.dataset.g;
    if (g === 'back') prev();
    if (g === 'skip') next();
    if (g === 'end') end();
  });

  // The real thing done finishes the step.
  app.onEvent((ev) => {
    if (view !== 'step' || !armed || blocked || phase === 'select' || !cur?.done?.event) return;
    if ([].concat(cur.done.event).includes(ev.name) && (!cur.done.test || cur.done.test(ev))) success();
  });
  document.addEventListener('click', (e) => {
    if (view !== 'step' || !armed || blocked || phase === 'select' || !cur?.done?.click) return;
    if (e.target.closest?.(cur.done.click)) success();
  }, true);
  // Esc ends the tour, once any menu, dialog or sheet over it has gone.
  addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || e.defaultPrevented || !view || paused) return;
    if (overlayOpen()) return;
    end();
  });

  /* ---------------------------------------------------------------- the kiosk */

  function pause() {
    if (paused) return;
    paused = true;
    layer.hidden = true;
    stopAnim();
    sendAnchor(null);
    if (view) showPanel(null);
  }
  function resume() {
    if (!paused) return;
    paused = false;
    if (!view) return;
    if (view === 'finish') { end(); return; }   // it would only have faded away
    layer.hidden = false;
    drawPanel();
    startAnim();
    layout();
    tell(cur.id);
  }

  if (embedded) {
    // On the kiosk: the room says when it's in use (CmsZone.useKiosk / leaveKiosk), which area a
    // number beside it asked for, and what the room's pop-up's Back, Next and Close were.
    addEventListener('message', (e) => {
      if (e.origin !== location.origin || e.source !== window.parent || e.data?.source !== 'nex-zone') return;
      if (e.data.type === 'kiosk') { if (e.data.on) resume(); else pause(); }
      if (e.data.type === 'feature') openArea(e.data.area);
      if (e.data.type === 'guide' && !paused) {
        if (e.data.action === 'back') prev();
        if (e.data.action === 'skip') next();
        if (e.data.action === 'end') end();
      }
    });
    try { window.parent.postMessage({ source: 'grid-guide', ready: true }, location.origin); } catch { /* not in the room */ }
  }

  return { render: layout };
}
