// What the Grid's screens show that isn't one plain picture, drawn on a 2D canvas: a split
// screen (each part its own media or whiteboard), a whiteboard, a picture with pen notes, and the shared canvas itself (the
// console's canvas as it is now: its cards, notes and whiteboards, what plays on them, the ink).
// drawItem() also draws the console's Save as PDF and card snapshots. Registered with
// ../shared/render.js, so the walls in the 3D room (WallDisplay) and the display page draw it
// like any other content. setPushState() hands it the latest state.

import { corsUrl, drawContent, setPushRenderer } from '../shared/render.js';
import { mediaContent } from '../shared/state.js';
import { boardOf, layoutOf } from './state.js';

let state = null;
// The state's version (one more on every setPushState), and whether the last picture drawn still
// moves (a video in it, or a picture or font not loaded yet): what's drawn is drawn again only when
// either says so (pushStatus, ../shared/render.js frameNeed), not every frame.
let version = 0;
let live = false;
export const setPushState = (s) => { state = s; version++; };
// How the pictures are drawn where they're shown. line: how many times thicker the canvas's grid
// lines are than the console's. A wall across a room shrinks its picture as it's seen, and 1 px lines
// fade out; the 3D rooms draw them at 2 so they read as on the kiosk. A display page shows 1:1.
const look = { line: 1 };
export const setPushLook = (o) => { Object.assign(look, o); version++; };
const pushStatus = () => ({ version, live });

const GAP = 6;           // between a split screen's parts, at 1080 px tall

/* ---------------------------------------------------------------- pictures */

const images = new Map();
const videos = new Map();

/** An image or video element for media m, loading or playing (muted) in the background. */
function element(m) {
  if (m.type === 'image') {
    let img = images.get(m.url);
    if (!img) { img = Object.assign(new Image(), { crossOrigin: 'anonymous', src: corsUrl(m.url) }); images.set(m.url, img); }
    return img.complete && img.naturalWidth ? { el: img, w: img.naturalWidth, h: img.naturalHeight } : null;
  }
  if (m.type === 'video') {
    let v = videos.get(m.url);
    if (!v) {
      v = Object.assign(document.createElement('video'), { src: corsUrl(m.url), muted: true, loop: true, playsInline: true, crossOrigin: 'anonymous', preload: 'auto' });
      v.play().catch(() => {});
      videos.set(m.url, v);
    }
    if (v.paused) v.play().catch(() => {});
    return v.readyState >= 2 ? { el: v, w: v.videoWidth, h: v.videoHeight } : null;
  }
  return null;
}

/** Media m in the box x, y, w, h: images and video fitted inside it, anything else as its card. Returns where the picture went. */
export function drawMedia(ctx, m, x, y, w, h, t = 0) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.fillStyle = '#000';
  ctx.fillRect(x, y, w, h);
  let at = { x, y, w, h };
  if (m.type === 'image' || m.type === 'video') {
    const p = element(m);
    if (m.type === 'video' || !p) live = true;   // it plays, or it isn't in yet: draw it again
    if (p) {
      const k = Math.min(w / p.w, h / p.h);
      at = { x: x + (w - p.w * k) / 2, y: y + (h - p.h * k) / 2, w: p.w * k, h: p.h * k };
      ctx.drawImage(p.el, at.x, at.y, at.w, at.h);
    }
  } else {
    ctx.translate(x, y);
    drawContent(ctx, w, h, mediaContent(m), t);
  }
  ctx.restore();
  return at;
}

/** Pen strokes; to(x, y) maps a stroke's points onto the canvas, k its widths. */
export function drawStrokes(ctx, strokes, to, k) {
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const s of strokes ?? []) {
    if (!s.points?.length) continue;
    ctx.strokeStyle = s.color;
    ctx.lineWidth = Math.max(1, s.width * k);
    ctx.beginPath();
    s.points.forEach(([px, py], i) => { const [x, y] = to(px, py); if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); });
    if (s.points.length === 1) { const [x, y] = to(...s.points[0]); ctx.lineTo(x + 0.01, y); }
    ctx.stroke();
  }
  ctx.restore();
}

/** A sticky note's text, wrapped to its width (the console's note: 26 px type, 16 px × 18 px padding). */
function drawNoteText(ctx, text, x, y, w, h, k) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.fillStyle = '#1f2937';
  ctx.font = `400 ${26 * k}px 'Inter Variable', Inter, system-ui, sans-serif`;
  ctx.textBaseline = 'top';
  const max = w - 36 * k;
  let ly = y + 16 * k;
  for (const para of String(text ?? '').split('\n')) {
    let line = '';
    for (const word of para.split(' ')) {
      const next = line ? `${line} ${word}` : word;
      if (line && ctx.measureText(next).width > max) { ctx.fillText(line, x + 18 * k, ly); ly += 35 * k; line = word; } else line = next;
    }
    ctx.fillText(line, x + 18 * k, ly);
    ly += 35 * k;
  }
  ctx.restore();
}

/**
 * A card of the canvas in the box x, y, w, h (k: canvas units to pixels): its media, or a note's
 * paper and text, or a whiteboard, then the ink written on it.
 */
export function drawItem(ctx, st, it, x, y, w, h, k, t = 0) {
  if (it.kind === 'note' || it.kind === 'board') {
    ctx.fillStyle = it.color;
    ctx.fillRect(x, y, w, h);
    if (it.kind === 'note') drawNoteText(ctx, it.text, x, y, w, h, k);
  } else {
    const m = st.media.find((z) => z.id === it.mediaId);
    if (!m) return;
    drawMedia(ctx, m, x, y, w, h, t);
  }
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  drawStrokes(ctx, st.ink.cards[it.id], (px, py) => [x + px * w, y + py * h], w);
  ctx.restore();
}

/**
 * A whiteboard pushed to a screen (or a part of one), in the box x, y, w, h: the box in the board's
 * colour, and the board fitted inside it (it may not be 16:9: it stretches), so its writing keeps
 * its shape.
 */
function drawBoardIn(ctx, card, x, y, w, h, t) {
  const k = Math.min(w / card.w, h / card.h);
  const cw = card.w * k, ch = card.h * k;
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.fillStyle = card.color;
  ctx.fillRect(x, y, w, h);
  drawItem(ctx, state, card, x + (w - cw) / 2, y + (h - ch) / 2, cw, ch, k, t);
  ctx.restore();
}

/* ---------------------------------------------------------------- the kinds */

/** "65fr 35fr" → the start of each track, as fractions, and 1 at the end. */
function tracks(spec) {
  const fr = spec.split(/\s+/).map((x) => parseFloat(x) || 1);
  const sum = fr.reduce((a, b) => a + b, 0);
  const at = [0];
  for (const f of fr) at.push(at[at.length - 1] + f / sum);
  return at;
}

function drawSplit(ctx, w, h, screen, t) {
  const L = layoutOf(screen.layout);
  const cols = tracks(L.columns), rows = tracks(L.rows);
  const g = (GAP * h) / 1080;
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, w, h);
  for (const z of L.zones) {
    const [r1, c1, r2, c2] = z.area.split('/').map((n) => parseInt(n, 10) - 1);
    const x = cols[c1] * w + (c1 ? g / 2 : 0), y = rows[r1] * h + (r1 ? g / 2 : 0);
    const x2 = cols[c2] * w - (c2 < cols.length - 1 ? g / 2 : 0), y2 = rows[r2] * h - (r2 < rows.length - 1 ? g / 2 : 0);
    const board = boardOf(state, screen, z.id);
    const m = state.media.find((x) => x.id === screen.zoneMedia?.[z.id]);
    if (board) drawBoardIn(ctx, board, x, y, x2 - x, y2 - y, t);
    else if (m) drawMedia(ctx, m, x, y, x2 - x, y2 - y, t);
    else {
      ctx.fillStyle = '#0b0b0b';
      ctx.fillRect(x, y, x2 - x, y2 - y);
      ctx.fillStyle = 'rgba(255,255,255,0.18)';
      ctx.font = `500 ${Math.max(10, h * 0.03)}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(z.label, (x + x2) / 2, (y + y2) / 2);
    }
  }
}

function drawInked(ctx, w, h, card, t) {
  const m = state.media.find((x) => x.id === card.mediaId);
  if (!m) return;
  drawMedia(ctx, m, 0, 0, w, h, t);
  // Notes are kept as fractions of the card's picture: the screen's whole picture here.
  drawStrokes(ctx, state.ink.cards[card.id], (x, y) => [x * w, y * h], w);
}

/**
 * The canvas's grid as the console draws it (canvas.js applyView, .pc-grid in push.css): squares of
 * 24 canvas units, five times bigger each time the console's zoom s takes them under 12 px, the
 * fine lines fading as they close up, every fifth line stronger. Its 1 px lines are drawn k / s
 * thick: as much bigger as this screen shows the canvas than the console does (times look.line).
 */
function drawGrid(ctx, w, h, ox, oy, k, s) {
  const unit = 24 * 5 ** Math.max(0, Math.ceil(Math.log(12 / (24 * s)) / Math.log(5)));
  const lw = Math.max(1, k / s) * look.line;
  const lines = (step, color, alpha) => {
    const px = step * k;
    if (px < 4 || alpha <= 0) return;
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = color;
    ctx.lineWidth = lw;
    ctx.beginPath();
    for (let x = ((ox % px) + px) % px; x < w; x += px) { ctx.moveTo(x + lw / 2, 0); ctx.lineTo(x + lw / 2, h); }
    for (let y = ((oy % px) + px) % px; y < h; y += px) { ctx.moveTo(0, y + lw / 2); ctx.lineTo(w, y + lw / 2); }
    ctx.stroke();
    ctx.globalAlpha = 1;
  };
  lines(unit, '#2a2c2f', Math.min(1, Math.max(0, (unit * s - 12) / 12)));   // --border
  lines(unit * 5, 'rgba(241,244,245,0.06)', 1);                              // --fg at 6%
}

/** The shared canvas: the part of the console's canvas it shows (shareView), fitted to the screen. */
function drawShared(ctx, w, h, t) {
  const v = state.shareView;
  const k = Math.min(w / v.w, h / v.h);
  const ox = w / 2 - v.cx * k, oy = h / 2 - v.cy * k;
  const to = (x, y) => [ox + x * k, oy + y * k];
  ctx.fillStyle = '#131416';                  // the canvas's --bg (push.css)
  ctx.fillRect(0, 0, w, h);
  drawGrid(ctx, w, h, ox, oy, k, v.s || 1);
  for (const it of state.items) {
    const [x, y] = to(it.x, it.y), cw = it.w * k, ch = it.h * k;
    drawItem(ctx, state, it, x, y, cw, ch, k, t);
    if (it.liveOn) {
      ctx.strokeStyle = 'rgba(146,255,95,0.7)';
      ctx.lineWidth = Math.max(1, k);
      ctx.strokeRect(x, y, cw, ch);
    }
  }
  drawStrokes(ctx, state.ink.canvas, to, k);
}

function drawPush(ctx, w, h, r, t) {
  // Text (notes, split-screen labels) waits for its font: drawn again once it's in.
  live = typeof document !== 'undefined' && document.fonts?.status === 'loading';
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, w, h);
  if (!state) return;
  const [id, extra] = r.screenId.split(':');
  if (r.kind === 'push-board') drawShared(ctx, w, h, t);
  if (r.kind === 'push-split') { const s = state.screens.find((x) => x.id === id); if (s) drawSplit(ctx, w, h, s, t); }
  if (r.kind === 'push-ink') { const c = state.items.find((x) => x.id === extra); if (c) drawInked(ctx, w, h, c, t); }
  if (r.kind === 'push-card') { const c = state.items.find((x) => x.id === extra && x.kind === 'board'); if (c) drawBoardIn(ctx, c, 0, 0, w, h, t); }
}

setPushRenderer(drawPush, pushStatus);
