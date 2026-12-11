// The Grid's Library, along the foot of the console (bottom-panel.tsx, media-library.tsx): Media
// alone, open from the start. Its header: "Media", how much is stored and how much is left, the
// Online / Local filter, and expand (the whole library in a sheet). Below it, the files as a strip
// you scroll sideways: drag one onto the canvas (a card) or a screen (shown there, and a card for
// it); click one to preview or delete it. "Hide library" folds it away; "Show library" brings it
// back. Files come in from Open (+) on the canvas's rails, Mail, and the canvas itself (snapshots
// and PDFs).
// The screens' menus and dialogs (place on an edge, layout, pair a display, rename, delete) live
// here too, opened from the canvas's Screens button; the shared ones (dialog, confirm, copy) are
// main.js's.

import { bytes, dropdown, esc, h, icon } from '../app/ui.js';
import { justDragged, mark, startDrag } from './drag.js';
import { EDGES, EDGE_LABELS, LAYOUTS, MAILBOX, layoutOf } from './state.js';

const PLACES = [['online', 'Online'], ['local', 'Local']];
const SOURCES = [['all', 'All media'], ['upload', 'Uploads'], ['email', 'Mail'], ['download', 'Saved here']];
const TYPE_ICON = { image: 'Image', video: 'Video', document: 'FileText', sheet: 'FileSpreadsheet', presentation: 'Presentation', word: 'FileText', link: 'Link' };
const TYPE_LABEL = { image: 'Image', video: 'Video', document: 'PDF', sheet: 'Spreadsheet', presentation: 'Slides', word: 'Document', link: 'Link' };
const ACCEPT = '.png,.jpg,.jpeg,.gif,.webp,.avif,.mp4,.m4v,.webm,.ogg,.mov,.pdf,.xlsx,.csv,.pptx,.docx';
const LIMIT = 500 * 1024 * 1024;   // the workspace's storage, as the Grid's plan has it
const NEW_MS = 5 * 60e3;
const STATUS = { queued: 'Waiting…', preparing: 'Preparing…', uploading: 'Uploading', saving: 'Saving…', done: 'Uploaded', error: 'Failed', cancelled: 'Cancelled' };

/** The Grid's layout thumbnail: its parts as little blocks. */
export const layoutThumb = (id, cls = '') => {
  const L = layoutOf(id);
  return `<span class="pl-lt ${cls}" style="grid-template-columns:${L.columns};grid-template-rows:${L.rows}" aria-label="${esc(L.label)}">${L.zones.map((z) => `<i style="grid-area:${z.area}"></i>`).join('')}</span>`;
};
const fmtSize = (n) => (n == null ? '—' : n < 1024 ? `${n} B` : bytes(n).replace(/\.0 /, ' '));
/** "43 MB", "0.8 MB": the storage line's sizes. */
const mb = (n) => { const v = n / 1048576; return `${v >= 10 ? Math.round(v) : v.toFixed(1).replace(/\.0$/, '')} MB`; };

export function initLibrary(app, lib) {
  const ui = {
    collapsed: false,              // open on every visit, as the console starts
    place: 'online',               // Online: the workspace's Media | Local: this device's files (the Grid app only)
    source: 'all',                 // the sheet's filter: all | upload | email | download
  };
  const fileInput = h(`<input type="file" accept="${ACCEPT}" multiple hidden>`);
  document.body.append(fileInput);
  fileInput.addEventListener('change', () => { app.act.upload([...fileInput.files]); fileInput.value = ''; });
  app.pickFiles = () => fileInput.click();

  const pending = () => app.uploads.filter((t) => !['done', 'error', 'cancelled'].includes(t.status)).length;

  /* ---------------------------------------------------------------- render */

  let last = '';
  function render() {
    lib.classList.toggle('collapsed', ui.collapsed);
    if (ui.collapsed) {
      const n = pending();
      last = '';
      lib.innerHTML = `<button type="button" class="pl-show" data-act="expand" aria-expanded="false" aria-controls="library-body">${icon('ChevronUp', 'ico sm')} Show library${n ? ` <b>· ${n} uploading</b>` : ''}</button>${uploadsPanel()}`;
      return;
    }
    const used = app.state.media.reduce((t, m) => t + (m.sizeBytes ?? 0), 0);
    const html = `
      <button type="button" class="pc-hide" data-act="collapse" aria-expanded="true" aria-controls="library-body">${icon('ChevronDown', 'ico xs')} Hide library</button>
      ${uploadsPanel()}
      <div class="pl-body" id="library-body">
        <div class="pl-head"><b class="pl-title">Media</b><span class="pl-quota">${mb(used)} stored · ${mb(Math.max(0, LIMIT - used))} left of ${mb(LIMIT)}</span>
          <div class="pl-actions">
            <button type="button" class="pb outline sm" data-act="place" aria-label="Where the files are">${icon('ListFilter', 'ico xs')}${PLACES.find(([v]) => v === ui.place)[1]}${icon('ChevronDown', 'ico xs')}</button>
            <button type="button" class="pb outline sm icon" data-act="sheet" aria-label="Expand media library" title="Expand media library">${icon('Maximize2', 'ico xs')}</button>
          </div></div>
        <div class="pl-content">${content()}</div>
      </div>`;
    // Nothing changed: keep what's there (its thumbnails, videos and scroll position).
    if (html === last) return;
    last = html;
    const scroll = lib.querySelector('.pl-strip')?.scrollLeft ?? 0;
    lib.innerHTML = html;
    const strip = lib.querySelector('.pl-strip');
    if (strip) strip.scrollLeft = scroll;
  }

  const isNew = (m) => app.fresh.has(m.id) || (m.source === 'email' && Date.now() - Date.parse(m.createdAt) < NEW_MS);
  const thumb = (m) => (m.type === 'image' ? `<span class="pl-pic"><img src="${esc(m.url)}" alt="" loading="lazy" decoding="async" draggable="false">${badges(m)}</span>`
    : m.type === 'video' ? `<span class="pl-pic"><video src="${esc(m.url)}#t=1" preload="metadata" muted playsinline></video>${badges(m)}</span>`
      : `<span class="pl-pic file"><span class="pl-ico ${esc(m.type)}">${icon(TYPE_ICON[m.type] ?? 'FileText', 'ico')}</span>${badges(m)}</span>`);
  const badges = (m) => `${m.source === 'email' ? `<span class="pl-badge" title="From Mail">${icon('Mail', 'ico xs')}</span>` : ''}${m.source === 'download' ? `<span class="pl-badge" title="Saved here">${icon('Download', 'ico xs')}</span>` : ''}${isNew(m) ? '<span class="pl-new">New</span>' : ''}`;
  const visibleMedia = () => app.state.media.filter((m) => ui.source === 'all' || (m.source ?? 'upload') === ui.source || (ui.source === 'upload' && !['email', 'download'].includes(m.source)));
  const tile = (m) => `<button type="button" class="pl-m" data-media="${esc(m.id)}" title="${esc(m.name)}: drag onto the canvas or a screen" aria-label="Preview ${esc(m.name)}">${thumb(m)}<span class="pl-cap">${esc(m.name)}</span></button>`;

  function content() {
    if (ui.place === 'local') return '<div class="pl-strip"><p class="pl-empty">Files on this device open in the Grid app in the room. Here, add them with Open (+) on the side of the canvas.</p></div>';
    const list = app.state.media;
    return `<div class="pl-strip media" data-drop="files">${list.length ? list.map(tile).join('') : '<p class="pl-empty">Nothing here yet. Add files with Open (+) on the side of the canvas.</p>'}</div>`;
  }

  function uploadsPanel() {
    if (!app.uploads.length) return '';
    const done = app.uploads.filter((t) => ['done', 'error', 'cancelled'].includes(t.status)).length;
    return `<div class="pl-uploads" aria-label="Uploads">
      <div class="pu-head"><b>Uploads · ${done}/${app.uploads.length} finished</b>${done ? '<button type="button" class="pb ghost" data-act="clear-uploads">Clear finished</button>' : ''}</div>
      ${app.uploads.map((t) => `<div class="pu-row">
        <div class="pu-line">${t.status === 'done' ? icon('CircleCheck', 'ico sm ok') : t.status === 'error' || t.status === 'cancelled' ? icon('CircleX', 'ico sm err') : icon('LoaderCircle', 'ico sm spin')}
          <span class="pu-name">${esc(t.file.name)}</span><span class="pu-st">${t.status === 'uploading' ? `${t.progress}%` : STATUS[t.status]}</span>
          ${['queued', 'preparing', 'uploading'].includes(t.status) ? `<button type="button" class="pc-ib" data-cancel="${esc(t.id)}" aria-label="Cancel ${esc(t.file.name)}">${icon('X', 'ico xs')}</button>` : ''}</div>
        <div class="pu-bar"><i style="width:${t.status === 'done' ? 100 : t.progress}%"></i></div></div>`).join('')}</div>`;
  }

  /* ---------------------------------------------------------------- clicks */

  lib.addEventListener('click', (e) => {
    if (justDragged()) return;
    const cancel = e.target.closest('[data-cancel]')?.dataset.cancel;
    if (cancel) { const t = app.uploads.find((x) => x.id === cancel); if (t) t.status = 'cancelled'; render(); return; }
    const m = e.target.closest('[data-media]')?.dataset.media;
    const b = e.target.closest('[data-act]');
    if (!b && m) { preview(app.media(m)); return; }
    if (!b) return;
    const a = b.dataset.act;
    if (a === 'collapse' || a === 'expand') { ui.collapsed = a === 'collapse'; render(); app.signal({ name: 'library', open: !ui.collapsed }); }
    if (a === 'sheet') librarySheet();
    if (a === 'place') choose(b, PLACES, ui.place, (v) => { ui.place = v; render(); });
    if (a === 'clear-uploads') { app.uploads = app.uploads.filter((t) => !['done', 'error', 'cancelled'].includes(t.status)); render(); }
  });

  /* ---- files dropped on the library ---- */
  lib.addEventListener('dragover', (e) => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); lib.classList.add('dropping'); } });
  lib.addEventListener('dragleave', (e) => { if (e.target === lib) lib.classList.remove('dropping'); });
  lib.addEventListener('drop', (e) => {
    lib.classList.remove('dropping');
    if (!e.dataTransfer.files.length) return;
    e.preventDefault();
    app.act.upload([...e.dataTransfer.files]);
  });

  /* ---- dragging a file out of the library: onto the canvas (a card) or a screen ---- */
  lib.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button.pc-ib')) return;
    const canvas = document.querySelector('.pc-canvas');
    const mt = e.target.closest('[data-media]');
    if (!mt) return;
    const id = mt.dataset.media;
    const slotOf = (el) => el?.closest('.pc-slot');
    startDrag(e, mt, {
      over(el) { const s = slotOf(el); mark('drop', s?.classList.contains('on') && !s.classList.contains('sharing') ? s : null); canvas.classList.toggle('drop', !!el?.closest('.pc-canvas') && !s); },
      drop(el, x, y) {
        canvas.classList.remove('drop');
        const s = slotOf(el);
        if (s?.classList.contains('on')) app.act.push(s.dataset.screen, id, { zoneId: s.dataset.zone || null, keep: true, via: 'library' });
        else if (el?.closest('.pc-canvas')) app.act.addCard(id, app.canvas.toWorld(x, y));
      },
    });
  });

  /* ---------------------------------------------------------------- menus */

  function choose(anchor, options, value, onChange) {
    dropdown(anchor, options.map(([v, l]) => `<button data-v="${v}" class="ind">${v === value ? icon('Check', 'ico sm') : '<i class="ico-sp"></i>'}${esc(l)}</button>`).join(''), {
      align: 'end', width: 170,
      onMount(menu, close) { menu.addEventListener('click', (e) => { const v = e.target.closest('[data-v]')?.dataset.v; if (v) { close(); onChange(v); } }); },
    });
  }

  function screenMenu(anchor, id) {
    const s = app.screen(id), edge = app.edgeOf(id);
    const splitEdge = (e) => app.state.slots[e].some((x) => x?.includes('#') && baseId(x) !== id);
    dropdown(anchor, `<div class="dd-label">Place on the canvas</div>
      ${EDGES.map((e) => `<button data-place="${e}" ${e === edge || splitEdge(e) ? 'disabled' : ''}>${icon('Monitor', 'ico sm')} ${EDGE_LABELS[e]}${e === edge ? '<small class="dd-side">here</small>' : ''}</button>`).join('')}
      ${edge ? `<button data-m="off">${icon('X', 'ico sm')} Remove from canvas</button>` : ''}
      <button data-m="layout">${icon('LayoutGrid', 'ico sm')} Layout…</button><hr>
      <button data-m="pair">${icon('Link', 'ico sm')} ${s.paired ? 'Pair again' : 'Pair display'}</button>
      <button data-m="link">${icon('Copy', 'ico sm')} Copy display link</button>
      ${s.paired ? `<button data-m="unpair">${icon('Unplug', 'ico sm')} Unpair</button>` : ''}
      <button data-m="rename">${icon('Pencil', 'ico sm')} Rename</button>
      <button data-m="delete" class="danger">${icon('Trash2', 'ico sm')} Delete</button>`, {
      align: 'end', width: 210,
      onMount(menu, close) {
        menu.addEventListener('click', (e) => {
          const b = e.target.closest('button');
          if (!b || b.disabled) return;
          close();
          if (b.dataset.place) app.act.place(id, b.dataset.place);
          const m = b.dataset.m;
          if (m === 'off') app.act.unplace(id);
          if (m === 'layout') layoutDialog(id);
          if (m === 'pair') pairDialog(id);
          if (m === 'link') copy(app.act.displayLink(id), `Display link for “${s.name}” copied`, s.paired ? 'The display paired with a code was signed out: open this link on it.' : 'Open it on the display: it shows this screen.');
          if (m === 'unpair') confirm(`Unpair “${s.name}”?`, 'The display stops receiving content. Pair it again to use it.', 'Unpair', () => app.act.unpair(id));
          if (m === 'rename') screenDialog(s);
          if (m === 'delete') confirm(`Delete “${s.name}”?`, 'The display is unpaired and stops receiving content. To use it again you will add it and pair it from scratch.', 'Delete screen', () => app.act.deleteScreen(id));
        });
      },
    });
  }

  const copy = (...a) => app.copy(...a);
  const confirm = (...a) => app.confirm(...a);
  const dialog = (o) => app.dialog(o);

  /** fn() on every change while el is on the page. */
  function watch(el, fn) {
    const off = app.onChange(() => (el.isConnected ? fn() : off()));
  }

  function preview(m) {
    if (!m) return;
    const email = m.source === 'email' ? `<div class="pd-mail"><p><span>From: </span>${esc(m.emailFrom || 'Unknown sender')}</p><p><span>Subject: </span>${esc(m.emailSubject || 'No subject')}</p>
      ${m.emailReceivedAt ? `<p class="dim">Received ${esc(new Date(m.emailReceivedAt).toLocaleString())}</p>` : ''}</div>` : '';
    const pic = m.type === 'image' ? `<img src="${esc(m.url)}" alt="${esc(m.name)}">`
      : m.type === 'video' ? `<video src="${esc(m.url)}" controls autoplay muted playsinline></video>`
        : m.type === 'document' ? `<iframe src="${esc(m.url)}" title="${esc(m.name)}"></iframe>`
          : `<div class="pd-file">${icon(TYPE_ICON[m.type] ?? 'FileText', 'ico xl')}<p>${m.type === 'link' ? esc(m.url) : 'This file renders full-screen on a display. Open it to check the contents.'}</p>
            <a class="pb outline" href="${esc(m.url)}" target="_blank" rel="noreferrer">${icon('ExternalLink', 'ico xs')}Open</a></div>`;
    dialog({
      title: esc(m.name), cls: 'wide',
      description: `${TYPE_LABEL[m.type] ?? m.type}${m.sizeBytes != null ? ` · ${fmtSize(m.sizeBytes)}` : ''} · added ${esc(new Date(m.createdAt).toLocaleString())}`,
      body: `${email}<div class="pd-pic">${pic}</div>`,
      footer: `<button type="button" class="pb outline lg" data-add>${icon('Plus', 'ico xs')}Add to canvas</button><button type="button" class="pb danger lg" data-del>${icon('Trash2', 'ico xs')}Delete</button>`,
      onMount(el, close) {
        el.querySelector('[data-add]').addEventListener('click', () => { close(); app.act.showCard(m.id); });
        el.querySelector('[data-del]').addEventListener('click', () => confirm(`Delete “${m.name}”?`, 'It comes off the canvas and every screen showing it.', 'Delete', () => { close(); app.act.deleteMedia(m.id); }));
      },
    });
  }

  function librarySheet() {
    let close = null;
    const draw = (el) => {
      const list = visibleMedia();
      el.querySelector('.ps-grid').innerHTML = list.length ? list.map((m) => `<div class="ps-item"><button type="button" class="pl-m wide" data-media="${esc(m.id)}" aria-label="Preview ${esc(m.name)}">
          ${thumb(m)}<span class="pl-cap">${esc(m.name)}</span></button>
        <button type="button" class="pb outline sm full" data-add="${esc(m.id)}">${icon('Plus', 'ico xs')}Add<span class="sr-only"> to canvas: ${esc(m.name)}</span></button></div>`).join('')
        : '<p class="pl-empty center">No media yet.</p>';
    };
    close = dialog({
      title: 'Media library', description: 'Preview a file or add it to your canvas.', cls: 'sheet bottom',
      body: `<div class="ps-bar"><button type="button" class="pb outline" data-src>${icon('ListFilter', 'ico xs')}<span></span>${icon('ChevronDown', 'ico xs')}</button>
        <button type="button" class="pb" data-up>${icon('Upload', 'ico xs')}Upload</button></div><div class="ps-grid"></div>`,
      onMount(el, closeIt) {
        const label = () => { el.querySelector('[data-src] span').textContent = SOURCES.find(([v]) => v === ui.source)[1]; };
        label();
        draw(el);
        watch(el, () => draw(el));
        el.addEventListener('click', (e) => {
          const add = e.target.closest('[data-add]')?.dataset.add;
          if (add) { closeIt(); app.act.showCard(add); return; }
          const m = e.target.closest('[data-media]')?.dataset.media;
          if (m) { preview(app.media(m)); return; }
          if (e.target.closest('[data-up]')) fileInput.click();
          const src = e.target.closest('[data-src]');
          if (src) choose(src, SOURCES, ui.source, (v) => { ui.source = v; label(); draw(el); render(); });
        });
      },
    });
    return close;
  }

  function emailSheet() {
    dialog({
      title: 'Mail', description: 'The room’s mailbox and what came in from it.', cls: 'sheet right',
      body: `<div class="pe">
        <div class="pe-box"><small>Import mailbox</small>
          <div class="pe-addr"><b>${MAILBOX}</b><button type="button" class="pb outline icon" data-copy aria-label="Copy mailbox address">${icon('Copy', 'ico xs')}</button></div>
          <p>Send files to this address, then press Mail in the library.</p><p class="pe-ok">Configured · access is verified when loading</p></div>
        <div class="pe-act"><b>Import activity</b><div class="pe-list"></div>
          <div class="row"><button type="button" class="pb outline" data-retry>Check again</button></div></div>
        <p class="pe-note">Attachments keep their names. Files must be ones a screen can show: images, video, PDF, sheets, slides and documents.</p></div>`,
      onMount(el) {
        const draw = () => {
          const list = app.state.imports;
          el.querySelector('.pe-list').innerHTML = list.length ? list.map((x) => `<div class="pe-item"><b>${esc(x.subject || 'Email import')}</b><small>${esc(new Date(x.at).toLocaleString())} · ${x.added} ${x.added === 1 ? 'file' : 'files'} added</small></div>`).join('')
            : '<p class="dim">Nothing yet. Mail brings in what has arrived.</p>';
        };
        draw();
        watch(el, draw);
        el.querySelector('[data-copy]').addEventListener('click', () => copy(MAILBOX, 'Mailbox address copied'));
        el.querySelector('[data-retry]').addEventListener('click', () => app.act.loadEmail());
      },
    });
  }
  app.openEmail = emailSheet;
  app.preview = preview;
  app.showLibrary = () => { ui.collapsed = false; ui.place = 'online'; render(); };

  /** Send to room: how people send files to this room from their phone (by email, or the room's upload page). */
  function roomDialog() {
    const link = `${location.origin}/push/?room=${encodeURIComponent(app.user.workspace.code)}`;
    dialog({
      title: 'Send to room', cls: 'narrow',
      description: 'Anyone in the meeting can send files to this room. They land in Media, ready to drag onto the canvas.',
      body: `<div class="pe-box"><small>Email them to</small><div class="pe-addr"><b>${MAILBOX}</b><button type="button" class="pb outline icon" data-copy="mail" aria-label="Copy the address">${icon('Copy', 'ico xs')}</button></div>
          <p>Then press Mail in the library.</p></div>
        <div class="pe-box"><small>Or upload them from a phone</small><div class="pe-addr"><b class="mono">${esc(link)}</b><button type="button" class="pb outline icon" data-copy="link" aria-label="Copy the link">${icon('Copy', 'ico xs')}</button></div></div>`,
      footer: '<button type="button" class="pb lg" data-close>Done</button>',
      onMount(el) {
        el.addEventListener('click', (e) => {
          const c = e.target.closest('[data-copy]')?.dataset.copy;
          if (c === 'mail') copy(MAILBOX, 'Address copied');
          if (c === 'link') copy(link, 'Link copied');
        });
      },
    });
  }

  /** Add screen, or Rename (s given). */
  function screenDialog(s = null) {
    dialog({
      title: s ? 'Rename screen' : 'Add screen', cls: 'narrow',
      description: s ? 'The new name shows up everywhere immediately.' : 'Create the screen here, then pair the physical display with a code.',
      body: `<form class="pd-form" id="pd-screen"><label>Name<input class="pd-input" name="name" maxlength="80" placeholder="Lobby wall" value="${esc(s?.name ?? '')}" required autocomplete="off"></label>
        <small>Where it is, so anyone can find it.</small><p class="pd-err" hidden></p></form>`,
      footer: `<button type="button" class="pb outline lg" data-close>Cancel</button><button type="submit" form="pd-screen" class="pb lg">${s ? 'Save' : 'Add screen'}</button>`,
      onMount(el, close) {
        const f = el.querySelector('form');
        f.name.focus();
        f.name.select();
        f.addEventListener('submit', (e) => {
          e.preventDefault();
          const name = f.name.value.trim();
          if (!name) { const p = el.querySelector('.pd-err'); p.hidden = false; p.textContent = 'Name is required'; return; }
          close();
          if (s) app.act.rename(s.id, name);
          else { const id = app.act.addScreen(name); pairDialog(id); }
        });
      },
    });
  }

  function layoutDialog(id) {
    const s = app.screen(id);
    dialog({
      title: `Layout for “${esc(s.name)}”`, cls: 'mid',
      description: 'Split the screen into parts; each part shows its own media. A split screen is never linked: splitting unlinks it.',
      body: `<div class="pd-layouts">${Object.values(LAYOUTS).map((L) => `<button type="button" class="pd-lay ${s.layout === L.id ? 'on' : ''}" data-l="${L.id}">${layoutThumb(L.id)}<span>${esc(L.label)}</span></button>`).join('')}</div>`,
      onMount(el, close) { el.addEventListener('click', (e) => { const l = e.target.closest('[data-l]')?.dataset.l; if (l) { close(); app.act.setLayout(id, l); } }); },
    });
  }

  function pairDialog(id) {
    const s = app.screen(id);
    app.act.newCode(id);
    let timer = 0;
    dialog({
      title: `Pair a display with “${esc(s.name)}”`, cls: 'narrow',
      description: `On the display, open the desktop player (server: <code>${esc(location.origin)}</code>) and type this code. Or open the display address below on it.`,
      body: '<div class="pp"></div>',
      footer: `<button type="button" class="pb outline lg" data-new>${icon('RefreshCw', 'ico xs')}New code</button><button type="button" class="pb lg" data-close data-done>Close</button>`,
      // Closed: the code stops working.
      onClose() { clearInterval(timer); if (!app.state.pairing?.done) app.act.endPairing(); },
      onMount(el) {
        const box = el.querySelector('.pp');
        const draw = () => {
          const p = app.state.pairing;
          if (p?.done && p.screenId === id) {
            box.innerHTML = `<div class="pp-done">${icon('CircleCheck', 'ico xl ok')}<b>Paired</b><p>The display can now receive content.</p></div>`;
            el.querySelector('[data-new]').hidden = true;
            el.querySelector('[data-done]').textContent = 'Done';
            return;
          }
          const left = p ? Math.max(0, Math.round((p.expiresAt - Date.now()) / 1000)) : 0;
          box.innerHTML = `<div class="pp-addr"><input class="pd-input mono" readonly value="${esc(`${location.origin}/push/display.html`)}" aria-label="Display address">
              <button type="button" class="pb outline icon" data-copy aria-label="Copy address">${icon('Copy', 'ico xs')}</button></div>
            <div class="pp-code">${p ? `<b>${esc(p.code)}</b><small>${left ? `Expires in ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')} · waiting for the display…` : 'This code has expired.'}</small>` : '<small>Generating…</small>'}</div>`;
          box.querySelector('[data-copy]').addEventListener('click', () => copy(`${location.origin}/push/display.html`, 'Copied'));
        };
        draw();
        timer = setInterval(draw, 1000);
        watch(el, draw);
        el.querySelector('[data-new]').addEventListener('click', () => { app.act.newCode(id); draw(); });
      },
    });
  }

  app.screenMenu = screenMenu;
  app.addScreen = () => screenDialog();
  app.openRoom = roomDialog;
  app.onChange(() => { if (app.uploads.length || ui.collapsed) render(); });
  return { render };
}
