// The Grid's top bar and the windows it opens, as in drava-grid (desktop-title-bar.tsx,
// settings-dialog.tsx, account-menu.tsx, canvases-library.tsx, invite-dialog.tsx):
//  - the bar: the drava grid logo, the canvas open now as a tab (✓ once saved, × for a new
//    one, + to open or start another), the connection ("Server 12 ms"), then Help (the
//    walkthrough, guide.js), Settings and the account. The desktop app's window buttons are left
//    out: in a browser, and on the kiosk, they'd do nothing.
//  - Settings: Account (who, the plan), General (theme), Canvas (the screen box, pen and touch,
//    which apps the side rails show)
//  - the account menu: the account and workspace ids, End session (back to the start)
//  - Canvases (Open, + and Duplicate): the saved canvases as tiles; open one, save this one
//  - Share: the canvas's link and PIN, and who's on it.
// A replica to show the Grid: what needs the Grid's server (sign-in, mail accounts, guests)
// is shown as it looks there and kept in this browser.

import { esc, icon } from '../app/ui.js';
import { url } from '../../../util/base.js';

const initials = (name) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('');
const when = (iso) => new Date(iso).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

export function initBar(app, bar) {
  let ping = 8 + Math.round(Math.random() * 14);

  bar.innerHTML = `
    <span class="gt-logo" role="img" aria-label="drava grid"><img class="on-dark" src="${url('push/drava-grid-logo.png')}" alt="" width="407" height="136"><img class="on-light" src="${url('push/drava-grid-logo-light.png')}" alt="" width="407" height="136"></span>
    <div class="gt-slot" role="tablist" aria-label="Canvases"></div>
    <div class="gt-conn" title="Round trip to the Grid server"><span><i></i><b class="gt-ping"></b></span></div>
    <div class="gt-end">
      <button type="button" class="gt-btn" data-bar="help" aria-label="Help" title="Help: how to use the Grid">${icon('CircleHelp')}</button>
      <button type="button" class="gt-btn" data-bar="settings" aria-label="Settings" title="Settings">${icon('Settings')}</button>
      <button type="button" class="gt-me" data-bar="me" aria-label="Account" title="Your account and session"><span class="gt-av">${esc(initials(app.user.name).slice(0, 1))}</span>${icon('ChevronDown', 'ico sm')}</button>
    </div>`;

  const showPing = () => { bar.querySelector('.gt-ping').textContent = `Server ${ping} ms`; };
  showPing();
  setInterval(() => { ping = Math.max(4, Math.min(40, ping + Math.round((Math.random() - 0.5) * 8))); showPing(); }, 5000);

  function render() {
    const { state } = app;
    const open = state.canvases.find((c) => c.id === state.openCanvas);
    const unsaved = !open && state.items.length > 0;
    bar.querySelector('.gt-slot').innerHTML = `<span class="gt-label">Canvas</span>
      <div class="gt-tab" role="tab" aria-selected="true">
        <button type="button" data-bar="${open ? 'tab' : 'name'}" title="${open ? esc(open.name) : 'Save this canvas to name it'}">${icon(open ? (open.locked ? 'Lock' : 'FolderOpen') : 'FileText', 'ico sm')}<span>${esc(open?.name ?? 'New canvas')}</span>${unsaved ? '<i class="gt-unsaved" title="Not saved"></i>' : open ? `<i class="gt-saved" title="Saved">${icon('Check', 'ico xs')}</i>` : ''}</button>
        ${open ? `<button type="button" class="gt-x" data-bar="close" aria-label="Close “${esc(open.name)}”" title="Close tab">${icon('X', 'ico xs')}</button>` : ''}
      </div>
      <button type="button" class="gt-btn plain" data-bar="new" aria-label="Open or new canvas" title="Open or new canvas">${icon('Plus')}</button>`;
  }

  bar.addEventListener('click', (e) => {
    const b = e.target.closest('[data-bar]');
    if (!b) return;
    const a = b.dataset.bar;
    if (a === 'help') app.tourMenu(b);
    if (a === 'settings') openSettings();
    if (a === 'me') accountMenu(b);
    if (a === 'new' || a === 'tab') openCanvases();
    if (a === 'name') saveAs({ title: 'Save canvas', description: 'Name this canvas to open it again later, on any device.' });
    if (a === 'close') { app.act.newCanvas(); app.notify('A new canvas', { description: 'The one you closed is still in Open.' }); }
  });

  /* ---------------------------------------------------------------- the account */

  function accountMenu(anchor) {
    const w = app.user.workspace;
    app.dropdown(anchor, `<div class="dd-who"><span>${esc(app.user.name)}</span><span>${esc(app.user.email)}</span></div><hr>
      <button data-copy="${esc(app.user.accountCode)}" data-what="Account ID" class="dd-copy"><span class="dd-k">Account</span><code>${esc(app.user.accountCode)}</code>${icon('Copy', 'ico sm')}</button>
      <button data-copy="${esc(w.code)}" data-what="Workspace ID" class="dd-copy"><span class="dd-k">Workspace</span><code>${esc(w.code)}</code>${icon('Copy', 'ico sm')}</button>
      <div class="dd-kv"><span>Name</span><span>${esc(w.name)}</span></div>
      <div class="dd-label">Plan: ${esc(w.plan)}</div><hr>
      <button data-m="end">${icon('LogOut', 'ico sm')} End session</button>`, {
      align: 'end', width: 256,
      onMount(menu, close) {
        menu.addEventListener('click', (e) => {
          const c = e.target.closest('[data-copy]');
          if (c) { close(); app.copy(c.dataset.copy, `${c.dataset.what} copied`); return; }
          if (e.target.closest('[data-m="end"]')) {
            close();
            app.confirm('End this session?', 'The canvas, its writing and what the screens show go back to the start, ready for the next people in the room. Files in Media stay.', 'End session', () => app.act.endSession());
          }
        });
      },
    });
  }

  /* ---------------------------------------------------------------- settings */

  const TABS = [['account', 'Account'], ['general', 'General'], ['canvas', 'Canvas']];
  const sw = (on, key) => `<button type="button" class="sw ${on ? 'on' : ''}" role="switch" aria-checked="${on}" data-set="${key}"><i></i></button>`;
  const row = (title, text, control) => `<div class="st-row"><div><b>${title}</b>${text ? `<p>${text}</p>` : ''}</div>${control}</div>`;

  function openSettings(tab = 'account') {
    app.dialog({
      cls: 'settings', raw: true,
      body: `<nav class="st-nav" aria-label="Settings"><h2>${icon('Settings')}Settings</h2>${TABS.map(([id, label]) => `<button type="button" data-tab="${id}">${label}</button>`).join('')}</nav>
        <div class="st-body"></div><button type="button" class="pd-x" data-close aria-label="Close">${icon('X', 'ico sm')}</button>`,
      onMount(el) {
        const draw = () => {
          el.querySelectorAll('[data-tab]').forEach((b) => b.classList.toggle('on', b.dataset.tab === tab));
          el.querySelector('.st-body').innerHTML = pane(tab);
        };
        draw();
        el.addEventListener('click', (e) => {
          const t = e.target.closest('[data-tab]')?.dataset.tab;
          if (t) { tab = t; draw(); return; }
          const th = e.target.closest('[data-theme]')?.dataset.theme;
          if (th) { app.setTheme(th); draw(); return; }
          const key = e.target.closest('[data-set]')?.dataset.set;
          if (key) { app.setSetting(key, !app.setting(key)); draw(); }
        });
      },
    });
  }
  app.openSettings = openSettings;

  function pane(tab) {
    const u = app.user, w = u.workspace;
    if (tab === 'account') {
      return `<div class="st-card"><span class="st-avatar">${esc(initials(u.name))}</span><div><h3>${esc(u.name)}</h3><p>${esc(u.email)}</p>
          <p><b>Admin · ${esc(w.name)}</b> (${esc(w.code)})</p></div></div>
        <section class="st-plan" aria-label="Plan"><b>Plan</b><dl><dt>Plan</dt><dd>Active</dd><dt>Canvases used</dt><dd>${app.state.canvases.length} of unlimited</dd><dt>Screens allowed</dt><dd>Unlimited</dd></dl></section>`;
    }
    if (tab === 'general') {
      return row('Theme', 'Choose light, dark, or the same as your device.',
        `<div class="st-seg" role="radiogroup" aria-label="Theme">${[['light', 'Light'], ['dark', 'Dark'], ['system', 'Auto']].map(([v, l]) => `<button type="button" role="radio" aria-checked="${app.theme === v}" class="${app.theme === v ? 'on' : ''}" data-theme="${v}">${l}</button>`).join('')}</div>`);
    }
    return `${row('Show the screen box', 'A coloured box in the middle of the canvas that shows how much fits on one screen.', sw(app.setting('frame'), 'frame'))}
      <h3 class="st-head">Pen and touch</h3>
      ${row('My pen has no battery', 'Turn this on if you use a simple pen with no battery. Turn it off if your fingers draw by mistake.', sw(app.setting('passivePen'), 'passivePen'))}
      ${row('Let several pens write at once', 'More than one person can write at the same time. Off: one pen at a time.', sw(app.setting('pens'), 'pens'))}
      ${row('Rub out with my hand', 'Rub your palm, or three or more fingers, over the writing to erase it. Off: your hand moves the canvas.', sw(app.setting('palm'), 'palm'))}
      ${row('Let several people rub out at once', 'Each hand gets its own eraser. Off: one hand at a time.', sw(app.setting('hands'), 'hands'))}
      <h3 class="st-head">Integrations</h3>
      ${row('Show on the side bar', 'Choose which apps appear on the side of the canvas.', '')}
      <div class="st-tray">
        ${row('Mail', 'Gmail or Outlook: open a message and drag its attachment onto the canvas.', sw(app.setting('trayMail'), 'trayMail'))}
        ${row('OneDrive', 'Files from the room’s Microsoft account.', sw(app.setting('trayOnedrive'), 'trayOnedrive'))}
        ${row('Google Drive', 'Files from the room’s Google account.', sw(app.setting('trayGoogle'), 'trayGoogle'))}
      </div>`;
  }

  /* ---------------------------------------------------------------- canvases */

  function openCanvases() {
    app.dialog({
      cls: 'canvases', raw: true,
      body: `<div class="cv-head"><h2>${icon('FolderOpen')}Canvases</h2><button type="button" class="pb" data-save>${icon('Save', 'ico sm')}Save canvas</button></div>
        <button type="button" class="pd-x" data-close aria-label="Close">${icon('X', 'ico sm')}</button><div class="cv-grid"></div>`,
      onMount(el, close) {
        const draw = () => {
          const list = app.state.canvases;
          el.querySelector('.cv-grid').innerHTML = `<button type="button" class="cv-tile new" data-new>${icon('Plus', 'ico sm')}New canvas</button>
            ${list.map((c) => `<button type="button" class="cv-tile ${c.id === app.state.openCanvas ? 'on' : ''}" data-open="${esc(c.id)}" title="${esc(c.name)}">
              <b>${c.locked ? icon('Lock') : ''}<span>${esc(c.name)}</span></b><small>${c.items.length} ${c.items.length === 1 ? 'card' : 'cards'} · ${esc(when(c.updatedAt))}</small>
              <span class="pc-ib" data-del="${esc(c.id)}" role="button" aria-label="Delete “${esc(c.name)}”" title="Delete">${icon('Trash2', 'ico xs')}</span></button>`).join('')}`;
        };
        draw();
        el.addEventListener('click', (e) => {
          const del = e.target.closest('[data-del]')?.dataset.del;
          if (del) {
            e.stopPropagation();
            const c = app.state.canvases.find((x) => x.id === del);
            app.confirm(`Delete “${c.name}”?`, 'The canvas and its notes are deleted for everyone. Files in Media stay.', 'Delete', () => { app.act.deleteCanvas(del); draw(); });
            return;
          }
          const id = e.target.closest('[data-open]')?.dataset.open;
          if (id) { close(); if (id !== app.state.openCanvas) app.act.openCanvas(id); return; }
          if (e.target.closest('[data-new]')) { close(); app.act.newCanvas(); return; }
          if (e.target.closest('[data-save]')) { close(); saveAs({ title: 'Save canvas', description: 'Name this canvas to open it again later, on any device.' }); }
        });
      },
    });
  }
  app.openCanvases = openCanvases;

  /** Save the canvas under a name (Save canvas, Duplicate…). */
  function saveAs({ title, description, start = '' }) {
    app.dialog({
      title, description, cls: 'narrow',
      body: `<form class="pd-form" id="pd-canvas"><label>Name<input class="pd-input" name="name" maxlength="80" placeholder="Quarterly review" value="${esc(start)}" required autocomplete="off"></label>
        <small>What the meeting was about, so anyone can find it.</small>
        <div class="st-row"><div><b>Lock it</b><p>Its cards stay where they are until someone unlocks it.</p></div><button type="button" class="sw" role="switch" aria-checked="false" data-lock><i></i></button></div><p class="pd-err" hidden></p></form>`,
      footer: `<button type="button" class="pb outline lg" data-close>Cancel</button><button type="submit" form="pd-canvas" class="pb lg">Save</button>`,
      onMount(el, close) {
        const f = el.querySelector('form');
        const lock = el.querySelector('[data-lock]');
        lock.addEventListener('click', () => { const on = !lock.classList.contains('on'); lock.classList.toggle('on', on); lock.setAttribute('aria-checked', String(on)); });
        f.name.focus();
        f.name.select();
        f.addEventListener('submit', (e) => {
          e.preventDefault();
          const name = f.name.value.trim();
          if (!name) { const p = el.querySelector('.pd-err'); p.hidden = false; p.textContent = 'Name is required'; return; }
          close();
          app.act.saveCanvas(name, { locked: lock.classList.contains('on') });
        });
      },
    });
  }
  app.saveAs = saveAs;

  /* ---------------------------------------------------------------- share */

  function openShare() {
    const code = (app.state.openCanvas ?? 'new').replace(/[^a-z0-9]/gi, '').slice(-6).toUpperCase().padStart(6, 'G');
    const link = `${location.origin}/join/${code}`;
    const pin = String(1000 + ((code.charCodeAt(0) * 37 + code.charCodeAt(5) * 11) % 9000));
    app.dialog({
      title: 'Share', cls: 'narrow', description: 'People join this canvas from their own browser with the link and the PIN.',
      body: `<div class="sh-row"><input class="pd-input mono" readonly value="${esc(link)}" aria-label="Canvas link"><button type="button" class="pb outline lg" data-copy>${icon('Copy', 'ico sm')}Copy</button></div>
        <div class="sh-pin"><span class="dim">PIN</span><b>${pin}</b></div>
        <div class="sh-row"><input class="pd-input" placeholder="Add Email" aria-label="Add email"><button type="button" class="pb outline lg" data-invite>Invite</button></div>
        <div class="sh-people" aria-label="People on this canvas"><span class="dim">People</span>
          <div class="sh-person"><span class="gt-av">${esc(initials(app.user.name))}</span>${esc(app.user.name)}<small>Owner</small></div></div>`,
      footer: '<button type="button" class="pb lg" data-close>Done</button>',
      onMount(el) {
        el.querySelector('[data-copy]').addEventListener('click', () => app.copy(link, 'Link copied', `PIN ${pin}`));
        el.querySelector('[data-invite]').addEventListener('click', () => {
          const input = el.querySelector('[aria-label="Add email"]');
          if (!input.value.trim()) { input.focus(); return; }
          app.notify(`Invite sent to ${input.value.trim()}`, { description: 'They join with the link and the PIN.' });
          input.value = '';
        });
      },
    });
  }
  app.openShare = openShare;

  return { render };
}

/** A tiny picture of the Grid's brand marks for the rails (YouTube, OneDrive, Google Drive), as drava-grid draws them. */
export const MARKS = {
  youtube: '<svg class="brand-mark" viewBox="0 0 24 24" aria-hidden="true"><path fill="#FF0000" d="M23.5 6.2a3 3 0 0 0-2.1-2.1C19.5 3.6 12 3.6 12 3.6s-7.5 0-9.4.5A3 3 0 0 0 .5 6.2 31 31 0 0 0 0 12a31 31 0 0 0 .5 5.8 3 3 0 0 0 2.1 2.1c1.9.5 9.4.5 9.4.5s7.5 0 9.4-.5a3 3 0 0 0 2.1-2.1A31 31 0 0 0 24 12a31 31 0 0 0-.5-5.8Z"/><path fill="#fff" d="m9.6 15.6 6.2-3.6-6.2-3.6z"/></svg>',
  onedrive: '<svg class="brand-mark" viewBox="0 0 24 24" aria-hidden="true"><path fill="#0364B8" d="M9.6 7.2a5.4 5.4 0 0 1 8.9 2.3 3.9 3.9 0 0 1 1.7 7.4H8.4z"/><path fill="#1490DF" d="M9.6 7.2 8.4 16.9H4.3A3.6 3.6 0 0 1 4.4 9.7a5.4 5.4 0 0 1 5.2-2.5Z"/><path fill="#28A8EA" d="M20.2 16.9a3.9 3.9 0 0 1-2.4 1.6H6.1a3.6 3.6 0 0 1-1.8-1.6l6.1-5.3z"/></svg>',
  google: '<svg class="brand-mark" viewBox="0 0 87.3 78" aria-hidden="true"><path fill="#0066da" d="m6.6 66.85 3.85 6.65c.8 1.4 1.95 2.5 3.3 3.3l13.75-23.8h-27.5c0 1.55.4 3.1 1.2 4.5z"/><path fill="#00ac47" d="m43.65 25-13.75-23.8c-1.35.8-2.5 1.9-3.3 3.3l-25.4 44a9.06 9.06 0 0 0-1.2 4.5h27.5z"/><path fill="#ea4335" d="m73.55 76.8c1.35-.8 2.5-1.9 3.3-3.3l1.6-2.75 7.65-13.25c.8-1.4 1.2-2.95 1.2-4.5h-27.502l5.852 11.5z"/><path fill="#00832d" d="m43.65 25 13.75-23.8c-1.35-.8-2.9-1.2-4.5-1.2h-18.5c-1.6 0-3.15.45-4.5 1.2z"/><path fill="#2684fc" d="m59.8 53h-32.3l-13.75 23.8c1.35.8 2.9 1.2 4.5 1.2h50.8c1.6 0 3.15-.45 4.5-1.2z"/><path fill="#ffba00" d="m73.4 26.5-12.7-22c-.8-1.4-1.95-2.5-3.3-3.3l-13.75 23.8 16.15 28h27.45c0-1.55-.4-3.1-1.2-4.5z"/></svg>',
};
