// The Grid's walkthrough: a coach for visitors who've never seen the Grid. No popups: it works on
// the real console. One step at a time, a small hand shows the move on the real controls (a tap, a
// drag, a throw, a hold, writing, rubbing out) with a pulsing outline round what to use and labels
// on its parts, again and again until the visitor does it. Doing it is what finishes the step (a
// card on the canvas, a push to a screen, ink, a tap on the button…): a quick "Done" and the next
// step starts by itself. What to do is written in one panel in the bottom left corner: on the
// kiosk in the room, the room page's own corner (sent to it, Hud.coach); on this page alone, the
// canvas's, above Save as PDF.
//
// Five steps in two chapters: put something on the wall (drag, throw); draw, share and set the
// room (pen, share the canvas, lights). It starts by itself once a visit; finished or skipped, it
// stays away until the page is loaded again (in memory only, so any reload starts it again, with
// the whole Grid back at the start: main.js). Ending it leaves the screens as they are. The
// panel always has Skip tour (and Skip step); Esc skips it too. Help (?) in the top bar replays the
// whole tour or one chapter. Left out: what needs the internet (Browser, YouTube, Mail, the
// drives) and the meeting features (Invite, Cast, Scan to send files).
//
// Everything sits on one layer that lets the pointer through (only the panel takes clicks), so the
// real drags and taps work under it. On the kiosk in the room (this page in an iframe) it waits for
// the room to say the kiosk is in use, pauses when it's put away, and tells the room which step
// it's on (the wall tags in CmsZone.js). Words: ../script.js, GRID_TOUR.

import './guide.css';
import { COACH } from '../../../config.js';
import { esc, h, icon } from '../app/ui.js';
import { GRID_TOUR as W } from '../script.js';
import { isLocal } from './state.js';

const SITE = 'https://drava.technology';
const FINE = matchMedia('(pointer: fine)');
const REDUCED = matchMedia('(prefers-reduced-motion: reduce)');
const EDGE_ORDER = ['top', 'left', 'right'];
const OK_MS = 900;               // how long "Done" shows before the next step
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
      <span class="pg-h point">${icon('Pointer')}</span><span class="pg-h grab">${icon('HandGrab')}</span>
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
  /** The screens on the edges that show, top first. */
  const slots = () => EDGE_ORDER.flatMap((e) => [...document.querySelectorAll(`.pc-edge.${e}:not([hidden]) .pc-slot.on:not(.sharing)`)]);
  const overlayOpen = () => !!document.querySelector(OVERLAY);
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
  /** The labels on the screens to throw at: up for the top edge, left and right for the sides. */
  const throwTags = () => slots().map((s) => [s, T.throw[s.dataset.edge], { top: 'bottom', left: 'right', right: 'left' }[s.dataset.edge]]);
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

  /* ---------------------------------------------------------------- the steps */

  // Each step: what to point at (target), the hand's move (anim), labels on its parts (tags), and
  // what finishes it (done: an event from the console, or a click on something).
  const S = W.steps, T = W.tags;
  const STEPS = [
    // 1 · Put something on the wall
    {
      id: 'drag', ch: 0, prep: () => app.showLibrary(), target: () => tile(), zone: dropZone,
      anim: () => { const a = rectOf(tile()); return a && drag(mid(a), mid(dropZone()), tileLook()); },
      done: { event: 'card' },
    },
    {
      id: 'throw', ch: 0, needs: 'select', prep: ensureCard, target: () => cardEl(mediaCard()),
      tags: throwTags,
      anim: (n) => {
        const it = mediaCard(), c = rectOf(cardEl(it)), list = slots();
        const s = list[n % Math.max(1, list.length)], r = rectOf(s);
        return c && r && toss(mid(c), mid(r), s, lookOf(app.media(it.mediaId)));
      },
      done: { event: 'push' },
    },
    // 2 · Draw, share and set the room
    {
      id: 'pen', ch: 1, phase: () => (app.ui.mode === 'pen' ? 'draw' : 'main'),
      target: (ph) => (ph === 'draw' ? canvasEl() : $('[data-mode="pen"]')),
      anim: (n, ph) => (ph === 'draw' ? scribble(emptySpot()) : tapAt($('[data-mode="pen"]'))),
      done: { event: 'ink' },
    },
    {
      // Add, write, send. No whiteboard yet: open one from the rail (it opens with the pen on).
      // Nothing written on it: the pen if it's off, then write on the board. Then pick Select (the
      // shared 'select' phase) and throw it at a screen as the card was, or send it from its screen
      // button. Sending it at any point finishes the step.
      id: 'board', ch: 1,
      phase: () => {
        const b = boardCard();
        if (!b) return 'main';
        if (!app.state.ink.cards[b.id]?.length) return app.ui.mode === 'pen' ? 'write' : 'pen';
        return app.ui.mode !== 'select' ? 'select' : 'throw';
      },
      prep: () => intoView(boardCard()),
      target: (ph) => (ph === 'main' ? boardBtn() : ph === 'pen' ? $('[data-mode="pen"]') : cardEl(boardCard())),
      tags: (ph) => (ph === 'throw' ? throwTags() : []),
      anim: (n, ph) => {
        if (ph === 'main') return tapAt(boardBtn());
        if (ph === 'pen') return tapAt($('[data-mode="pen"]'));
        const c = rectOf(cardEl(boardCard()));
        if (ph === 'write') return c && scribble(mid(c), Math.min(180, c.width * 0.6));
        const list = slots(), s = list[n % Math.max(1, list.length)], r = rectOf(s);
        return c && r && toss(mid(c), mid(r), s, { kind: 'board' });
      },
      done: { event: 'push', test: (ev) => !!ev.board },
    },
    {
      id: 'share', ch: 1, needs: 'select', target: () => canvasEl(),
      anim: () => {
        const s = slots()[0], r = rectOf(s);
        return r && toss(emptySpot(), mid(r), s, { kind: 'canvas' }, { hold: true });
      },
      done: { event: 'share' },
    },
    { id: 'env', ch: 1, target: () => $('.pc-nav [data-act="env"]'), anim: () => tapAt($('.pc-nav [data-act="env"]')), done: { event: 'env-open' } },
  ];
  for (const s of STEPS) s.words = S[s.id];
  const firstOf = (ch) => STEPS.findIndex((s) => s.ch === ch);
  const lastOf = (ch) => STEPS.length - 1 - [...STEPS].reverse().findIndex((s) => s.ch === ch);

  /* ---------------------------------------------------------------- state */

  let view = null;                 // null | 'step' | 'finish'
  let run = { from: 0, to: STEPS.length - 1, i: 0 };
  let cur = null, phase = null, armed = false, okTimer = 0, finishTimer = 0, paused = false, started = false;
  let blocked = false;             // a dialog, menu or sheet from the last step is still open: the hand waits

  const embedded = (() => { try { return window.parent !== window; } catch { return true; } })();
  /** Tell the room which step this is (the wall tags), or null when the tour isn't showing. */
  const tell = (step) => { if (embedded) try { window.parent.postMessage({ source: 'grid-guide', step }, location.origin); } catch { /* the room has gone */ } };

  const phaseOf = (s) => (s.needs === 'select' && app.ui.mode !== 'select' ? 'select' : s.phase?.() ?? 'main');
  const targetOf = (s, ph) => (ph === 'select' ? $('[data-mode="select"]') : s.target?.(ph));
  const wordsOf = (s, ph) => (ph === 'select' ? W.needSelect : (ph !== 'main' && s.words[ph]) || s.words);

  /* ---------------------------------------------------------------- the panel, bottom left */

  // What the panel says, as data: { kind: 'step' | 'finish', … } or null for none. On the
  // kiosk in the room (embedded) it's sent to the room, which shows it in the page's own bottom left
  // corner (Hud.coach), where it's big enough to read; on this page alone it's drawn here, bottom left.
  const post = (msg) => { try { window.parent.postMessage({ source: 'grid-guide', ...msg }, location.origin); } catch { /* the room has gone */ } };

  function stepPanel(ok = false) {
    const w = wordsOf(cur, phase);
    const n = run.i + 1, total = STEPS.length;
    return {
      kind: 'step', chapter: W.chapters[cur.ch].title, step: `${W.labels.step} ${n} ${W.labels.of} ${total}`, k: n / total,
      title: say(w.title), body: say(blocked ? W.labels.closeFirst : w.body), closeFirst: blocked, ok,
      labels: { done: W.labels.done, skip: W.labels.skipStep, end: W.labels.end },
    };
  }
  const drawPanel = () => showPanel(stepPanel());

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
        <div class="pg-links"><button type="button" class="pg-end" data-g="end">${esc(c.labels.end)}</button><button type="button" data-g="skip">${esc(c.labels.skip)}</button></div>`;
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
      if (ph !== phase) { phase = ph; drawPanel(); startAnim(); }
    }
    // Measure.
    const quiet = blocked || okTimer || phase === 'select';
    const list = quiet ? [] : cur.tags?.(phase) ?? [];
    const r = blocked ? null : box(targetOf(cur, phase));
    const z = quiet ? null : box(cur.zone?.());
    const tagRects = list.map(([el]) => rectOf(el));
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
      const w = Math.round(r.width + pad * 2), hh = Math.round(r.height + pad * 2);
      // The pulse grows 12px each way whatever the outline's size (guide.css).
      const grow = (n) => (1 + 24 / Math.max(24, n)).toFixed(3);
      setStyle(ring, { left: px(r.left - pad), top: px(r.top - pad), width: `${w}px`, height: `${hh}px`, '--grow': `${grow(w)}, ${grow(hh)}` });
    }
    setShown(ring, !!r && !okTimer);
    setShown(zone, !!z);
    if (z) setStyle(zone, { left: px(z.left), top: px(z.top), width: px(z.width), height: px(z.height) });
    [...tagsEl.children].forEach((tag, i) => {
      const s = spots[i];
      if (!s) return;
      setStyle(tag, { left: s.left, top: s.top });
      if (tag.dataset.side !== s.side) tag.dataset.side = s.side;
    });
    if (at) setStyle(panel, at);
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
    if (!beats) { hand.hidden = ghost.hidden = true; cancelAnimationFrame(raf); raf = 0; if (view === 'step') again = setTimeout(() => { if (showing()) nextCycle(); }, 1200); return; }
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

  function show(i) {
    clearTimers();
    run.i = i;
    cur = STEPS[i];
    view = 'step';
    armed = false;
    layer.hidden = false;
    tagsEl.innerHTML = '';
    tagKey = '';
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
    if (run.i >= run.to) { finish(); return; }
    show(run.i + 1);
  }
  /** The real thing was done: "Done", then on to the next step by itself. */
  function success() {
    if (okTimer || view !== 'step') return;
    showPanel(stepPanel(true));
    stopAnim();
    const at = run.i;
    okTimer = setTimeout(() => { okTimer = 0; if (run.i === at && view === 'step') next(); }, OK_MS);
    layout();
  }

  function hideStep() {
    stopAnim();
    ring.hidden = zone.hidden = true;
    tagsEl.innerHTML = '';
    tagKey = '';
  }

  /** The last step done: "You're ready" in the panel for a few seconds, then it goes. */
  function finish() {
    clearTimers();
    view = 'finish';
    cur = null;
    hideStep();
    showPanel({ kind: 'finish', title: W.finish.title, body: say(W.finish.body) });
    tell(null);
    finishTimer = setTimeout(end, FINISH_MS);
  }

  function end() {
    clearTimers();
    // The screens stay as the visitor left them (a canvas shared in the tour stays shared): a reload
    // starts everything again (main.js).
    blocked = false;
    view = null;
    cur = null;
    hideStep();
    showPanel(null);
    layer.hidden = true;
    tell(null);
  }

  /** The whole tour from its first step (Help), or one chapter. */
  function openTour(ch = null) {
    started = true;
    paused = false;
    document.querySelectorAll('.menu.dd').forEach((m) => m.__close?.());
    run = ch == null ? { from: 0, to: STEPS.length - 1, i: 0 } : { from: firstOf(ch), to: lastOf(ch), i: firstOf(ch) };
    show(run.from);
  }
  app.openTour = openTour;

  /** Help (?): the whole tour, a chapter, or the Grid's own site. */
  app.tourMenu = (anchor) => app.dropdown(anchor, `<div class="dd-label">${esc(W.menu.title)}</div>
    <button data-tour="all">${icon('Play', 'ico sm')} ${esc(W.menu.all)}</button><hr>
    ${W.chapters.map((c, i) => `<button data-tour="${i}"><span class="pg-n">${i + 1}</span><span class="pg-mt"><b>${esc(c.title)}</b><small>${esc(c.short)}</small></span></button>`).join('')}
    <hr><button data-site>${icon('ExternalLink', 'ico sm')} ${esc(W.menu.site)}</button>`, {
    align: 'end', width: 270,
    onMount(menu, close) {
      menu.classList.add('tour-menu');
      menu.addEventListener('click', (e) => {
        const t = e.target.closest('[data-tour]')?.dataset.tour;
        if (t != null) { close(); openTour(t === 'all' ? null : Number(t)); return; }
        if (e.target.closest('[data-site]')) { close(); window.open(SITE, '_blank', 'noopener,noreferrer'); }
      });
    },
  });

  panel.addEventListener('click', (e) => {
    const g = e.target.closest('[data-g]')?.dataset.g;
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

  /* ---------------------------------------------------------------- starting */

  function pause() {
    if (paused) return;
    paused = true;
    layer.hidden = true;
    stopAnim();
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
  /** Once a visit (a reload starts it again). */
  function begin() {
    if (started || !COACH) return;
    openTour();
  }

  if (embedded) {
    // On the kiosk: the room says when it's in use (CmsZone.useKiosk / leaveKiosk). Ask now, in
    // case it already is (this page loaded after the visitor stepped up).
    // The room's panel has Skip tour and Skip step, sent back here.
    addEventListener('message', (e) => {
      if (e.origin !== location.origin || e.source !== window.parent || e.data?.source !== 'nex-zone') return;
      if (e.data.type === 'kiosk') { if (e.data.on) { if (!started) { paused = false; begin(); } else resume(); } else pause(); }
      if (e.data.type === 'guide' && !paused) {
        if (e.data.action === 'skip') next();
        if (e.data.action === 'end') end();
      }
    });
    try { window.parent.postMessage({ source: 'grid-guide', ready: true }, location.origin); } catch { /* not in the room */ }
  } else setTimeout(begin, 700);

  return { render: layout };
}
