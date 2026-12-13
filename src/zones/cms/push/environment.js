// The Grid's Environment (the canvas's bottom right opens it, in a sheet: envsheet.js): the room's lights,
// as the Nex's Environment page has them (app/pages/environment.js, Lighting) and nothing else.
// Down the list, each light group: reachable or not, on/off, Identify, a dimmer, warm white or
// colour (the swatches, a custom colour), and its separate drivers when it has several. Below
// them, the whole-room modes (Pre-entry, Entry, Meeting, Presentation): tap one to set it, the
// pencil to change what it sets. At the top, every light on or off.
//
// The lights are the Nex's: its state (shared/state.js, environment) on its channel, so the room
// (CmsZone, RoomDevices) and an open Nex follow a change made here, and this follows theirs. The
// Grid joins that channel as one more page that changes the state, the way the Nex's own pages do.

import { esc, icon } from '../app/ui.js';
import { groupLights, isWarm } from '../app/pages/environment.js';
import { LIGHT_PRESETS, WARM_WHITE_HEX } from '../shared/seed.js';
import { loadState, openChannel, saveState } from '../shared/state.js';

const same = (a, b) => String(a).toUpperCase() === String(b).toUpperCase();
const ids = (s) => String(s ?? '').split(',').filter(Boolean);
const COLOR_EVERY_MS = 32;   // a custom colour being picked goes to the lights at most this often

/**
 * render(): draw the sheet again. Returns what the sheet needs: actions() and content()
 * (its HTML), and click(e) / input(e) / change(e), each true when it was one of its own.
 */
export function initEnvironment(app, render) {
  const me = `grid-env-${Math.random().toString(36).slice(2, 10)}`;
  let state = loadState();
  const open = {};                        // groups opened to their separate drivers
  let busy = null;                        // the mode being set
  let lastColor = 0;

  const channel = openChannel((msg) => {
    if (msg?.type === 'state' && msg.from !== me && msg.state?.environment) { state = msg.state; render(); }
  });

  /** Change the lights: saved, sent to the room and the Nex; event: a word for TRAVIS. */
  function env(mutate, { draw = true, event = null } = {}) {
    mutate(state.environment);
    saveState(state);
    channel.post({ type: 'state', state, from: me });
    if (event) channel.post({ type: 'event', name: event });
    if (draw) render();
  }
  const lights = () => state.environment.lights;
  const setPower = (uuids, on) => env((e) => {
    for (const l of e.lights) if (uuids.includes(l.uuid)) { l.on = on; if (on && l.brightness <= 0) l.brightness = 100; }
  }, { event: 'env-light' });
  const setColor = (uuids, hex, opts) => env((e) => {
    for (const l of e.lights) if (uuids.includes(l.uuid)) { l.color = hex.toUpperCase(); l.on = true; if (l.brightness <= 0) l.brightness = 100; }
    e.activeMode = null;
  }, { event: 'env-light', ...opts });
  /** Flash fixtures one at a time, so a two-panel group can still be told apart. */
  const identify = (uuids) => uuids.forEach((uuid, i) => setTimeout(() => channel.post({ type: 'identify', uuids: [uuid] }), i * 4000));

  async function applyMode(key) {
    const mode = state.environment.ambientModes.find((m) => m.key === key);
    if (!mode || busy) return;
    busy = key;
    render();
    await new Promise((r) => setTimeout(r, 450));   // the scene recall settling, as in the real one
    busy = null;
    const warm = isWarm(mode.color);
    env((e) => {
      for (const g of groupLights(e.lights)) {
        if (g.name === 'Strip Light' && !mode.stripOn) { for (const m of g.members) e.lights.find((l) => l.uuid === m.uuid).on = false; continue; }
        e.groupMode[g.name] = warm ? 'warm' : 'colour';
        for (const m of g.members) Object.assign(e.lights.find((l) => l.uuid === m.uuid), { on: true, brightness: mode.brightness, ...(warm ? {} : { color: mode.color.toUpperCase() }) });
      }
      e.activeMode = key;
    }, { event: 'env-mode' });
    app.notify(`${mode.label} mode set`);
  }

  /* ---------------------------------------------------------------- html */

  const sw = (on, attrs) => `<button type="button" class="sw ${on ? 'on' : ''}" role="switch" aria-checked="${on}" ${attrs}><i></i></button>`;
  const dot = (members) => {
    const online = members.filter((m) => m.status === 'online').length;
    const tone = online === members.length ? 'ok' : online ? 'part' : 'off';
    const label = online === members.length ? 'Reachable' : online ? `Only ${online} of ${members.length} reachable` : 'Not reachable';
    return `<i class="pc-dot ${tone}" title="${label}" aria-label="${label}"></i>`;
  };
  const dimmer = (uuids, value) => `<label class="pv-dim"><span>Dim</span>
    <input type="range" min="0" max="100" step="1" value="${value}" data-dim="${esc(uuids.join(','))}" aria-label="Brightness" style="--v:${value}%"><b>${value}%</b></label>`;
  const colours = (mode, uuids, label, current) => {
    const list = esc(uuids.join(','));
    const custom = mode === 'colour' && current && !LIGHT_PRESETS.some((p) => same(p.hex, current));
    return `<div class="pv-col">
      <button type="button" class="pv-pill ${mode === 'warm' ? 'on' : ''}" data-light-mode="warm" data-ids="${list}" title="Warm white: the fixtures' own white LEDs">${icon('Flame', 'ico xs')}Warm</button>
      <button type="button" class="pv-pill ${mode === 'colour' ? 'on' : ''}" data-light-mode="colour" data-ids="${list}" title="Colour: unlocks the swatches">${icon('Palette', 'ico xs')}Colour</button>
      <span class="pv-sws ${mode === 'warm' ? 'locked' : ''}" ${mode === 'warm' ? 'title="Switch to Colour to use these"' : ''}>
        ${LIGHT_PRESETS.map((p) => `<button type="button" class="pv-sw ${mode === 'colour' && same(current, p.hex) ? 'ring' : ''}" data-light-color="${p.hex}" data-ids="${list}" title="${p.name}" aria-label="${p.name}" style="background:${p.hex}" ${mode === 'warm' ? 'tabindex="-1"' : ''}></button>`).join('')}
        <label class="pv-sw custom ${custom ? 'ring' : ''}" title="Custom colour for ${esc(label)}" ${custom ? `style="background:${esc(current)}"` : ''}>${icon('Pipette', 'ico xxs')}<input type="color" data-light-custom="${list}" value="${esc(String(current || '#ffffff').toLowerCase())}" ${mode === 'warm' ? 'tabindex="-1"' : ''}></label>
      </span></div>`;
  };
  function groupCard(g) {
    const e = state.environment;
    const uuids = g.members.map((m) => m.uuid);
    const on = g.members.some((m) => m.on);
    const many = g.members.length > 1;
    const mode = e.groupMode[g.name] ?? 'warm';
    const offline = g.members.every((m) => m.status === 'offline');
    const level = Math.max(0, ...g.members.map((m) => (m.on ? m.brightness : 0)));
    const card = `<div class="pv-light ${offline ? 'offline' : ''} ${on ? '' : 'dark'}">
      <div class="pv-row">${dot(g.members)}<b>${esc(g.name)}</b>
        ${many ? `<button type="button" class="pv-tiny" data-light-open="${esc(g.name)}" title="${open[g.name] ? 'Hide the separate drivers' : 'Control the drivers separately'}" aria-expanded="${!!open[g.name]}">${g.members.length}${icon('ChevronDown', `ico xxs ${open[g.name] ? 'flip' : ''}`)}</button>` : ''}
        <button type="button" class="pv-tiny" data-light-identify="${esc(uuids.join(','))}" title="Flash ${esc(g.name)} to see which fixture it is">${icon('Radar', 'ico xxs')}Identify</button>
        ${sw(on, `data-light-power="${esc(uuids.join(','))}" aria-label="${esc(g.name)} ${on ? 'on' : 'off'}"`)}</div>
      ${dimmer(uuids, level)}
      ${colours(mode, uuids, g.name, g.members[0]?.color)}
    </div>`;
    if (!many || !open[g.name]) return card;
    // Its drivers, each its own card beside it.
    return card + g.members.map((m) => `<div class="pv-light driver ${m.status === 'offline' ? 'offline' : ''} ${m.on ? '' : 'dark'}">
      <div class="pv-row">${dot([m])}<b class="muted">${esc(m.name)}</b>
        <button type="button" class="pv-tiny" data-light-identify="${m.uuid}" title="Flash ${esc(m.name)}">${icon('Radar', 'ico xxs')}ID</button>
        ${sw(m.on, `data-light-power="${m.uuid}" aria-label="${esc(m.name)} ${m.on ? 'on' : 'off'}"`)}</div>
      ${dimmer([m.uuid], m.on ? m.brightness : 0)}
      ${colours(mode, [m.uuid], m.name, m.color)}
    </div>`).join('');
  }

  function actions() {
    const groups = groupLights(lights());
    const onCount = groups.filter((g) => g.members.some((m) => m.on)).length;
    return `<span class="pv-count">${icon('Lightbulb', 'ico xs')}${groups.length ? `${onCount}/${groups.length} on` : 'No lights'}</span>
      ${sw(onCount > 0, `data-light-all aria-label="All lights ${onCount ? 'on' : 'off'}" title="All lights ${onCount ? 'off' : 'on'}"`)}`;
  }

  function content() {
    const e = state.environment;
    const groups = groupLights(e.lights);
    return `<div class="pl-screens pv">
      <div class="pl-strip pv-strip">${groups.length ? groups.map(groupCard).join('') : '<p class="pl-empty">No lights in this room.</p>'}</div>
      <div class="pl-layouts pv-modes" aria-label="Room modes">${e.ambientModes.map((m) => `<div class="pv-mode ${e.activeMode === m.key ? 'on' : ''}">
        <button type="button" class="pv-apply" data-mode-apply="${m.key}" ${busy ? 'disabled' : ''} aria-label="Set ${esc(m.label)} mode">
          <span class="pv-mrow"><i class="pv-dotc" style="background:${esc(m.color)}"></i><b>${busy === m.key ? 'Setting…' : esc(m.label)}</b></span>
          <small>${m.brightness}%${m.stripOn ? '' : ' · strip off'}</small></button>
        <button type="button" class="pc-ib pv-edit" data-mode-edit="${m.key}" title="Edit ${esc(m.label)}" aria-label="Edit ${esc(m.label)}">${icon('Pencil', 'ico xs')}</button></div>`).join('')}</div>
    </div>`;
  }

  /* ---------------------------------------------------------------- the mode editor */

  function editMode(key) {
    const m = state.environment.ambientModes.find((x) => x.key === key);
    if (!m) return;
    const d = { color: m.color, brightness: m.brightness, stripOn: m.stripOn };
    app.dialog({
      title: `Edit ${esc(m.label)}`, cls: 'narrow',
      description: 'What this mode sets every light to. Save it, then tap it to apply.',
      body: '<div class="pv-ed"></div>',
      footer: '<button type="button" class="pb outline lg" data-close>Cancel</button><button type="button" class="pb lg" data-save>Save</button>',
      onMount(el, close) {
        const box = el.querySelector('.pv-ed');
        const draw = () => {
          const preset = LIGHT_PRESETS.some((p) => same(p.hex, d.color));
          box.innerHTML = `<div class="pd-label">Colour</div>
            <div class="pv-sws">${LIGHT_PRESETS.map((p) => `<button type="button" class="pv-sw lg ${same(d.color, p.hex) ? 'ring' : ''}" data-c="${p.hex}" title="${p.name}" aria-label="${p.name}" style="background:${p.hex}"></button>`).join('')}
              <label class="pv-sw lg custom ${preset ? '' : 'ring'}" title="Custom colour" ${preset ? '' : `style="background:${esc(d.color)}"`}>${icon('Pipette', 'ico xxs')}<input type="color" data-cc value="${esc(d.color.toLowerCase())}"></label>
              <span class="pv-hex">${esc(d.color.toUpperCase())}${same(d.color, WARM_WHITE_HEX) ? ' · warm white' : ''}</span></div>
            <label class="pv-dim lg"><span>Brightness</span><input type="range" min="0" max="100" value="${d.brightness}" data-b style="--v:${d.brightness}%"><b>${d.brightness}%</b></label>
            <div class="pv-row spread"><span>Strip light on</span>${sw(d.stripOn, 'data-s aria-label="Strip light on"')}</div>`;
        };
        draw();
        box.addEventListener('click', (e) => {
          const c = e.target.closest('[data-c]');
          if (c) { d.color = c.dataset.c; draw(); }
          if (e.target.closest('[data-s]')) { d.stripOn = !d.stripOn; draw(); }
        });
        box.addEventListener('input', (e) => {
          if (e.target.matches('[data-b]')) { d.brightness = Number(e.target.value); e.target.style.setProperty('--v', `${d.brightness}%`); e.target.nextElementSibling.textContent = `${d.brightness}%`; }
          if (e.target.matches('[data-cc]')) d.color = e.target.value.toUpperCase();
        });
        box.addEventListener('change', (e) => { if (e.target.matches('[data-cc]')) draw(); });
        el.querySelector('[data-save]').addEventListener('click', () => {
          close();
          env((x) => { Object.assign(x.ambientModes.find((y) => y.key === key), d); });
          app.notify(`${m.label} saved`, { description: 'Tap it to apply.' });
        });
      },
    });
  }

  /* ---------------------------------------------------------------- events */

  function click(e) {
    const t = e.target.closest('button');
    if (!t) return false;
    const ds = t.dataset;
    if (ds.lightAll !== undefined) { setPower(lights().map((l) => l.uuid), !lights().some((l) => l.on)); return true; }
    if (ds.lightPower) { setPower(ids(ds.lightPower), !t.classList.contains('on')); return true; }
    if (ds.lightIdentify) { identify(ids(ds.lightIdentify)); app.notify('Flashing the light', { description: 'Watch the room to see which fixture it is.' }); return true; }
    if (ds.lightOpen) { open[ds.lightOpen] = !open[ds.lightOpen]; render(); return true; }
    if (ds.lightMode) {
      const uuids = ids(ds.ids);
      const group = groupLights(lights()).find((g) => g.members.some((m) => uuids.includes(m.uuid)));
      if (group) env((x) => {
        x.groupMode[group.name] = ds.lightMode;
        for (const l of x.lights) if (group.members.some((m) => m.uuid === l.uuid)) l.on = true;
        x.activeMode = null;
      }, { event: 'env-light' });
      return true;
    }
    if (ds.lightColor) { setColor(ids(ds.ids), ds.lightColor); return true; }
    if (ds.modeApply) { applyMode(ds.modeApply); return true; }
    if (ds.modeEdit) { editMode(ds.modeEdit); return true; }
    return false;
  }

  /** A dimmer moving, or a custom colour being picked: to the lights live, drawn again when let go. */
  function input(e) {
    const t = e.target;
    if (t.dataset?.dim) {
      const v = Number(t.value), uuids = ids(t.dataset.dim);
      t.style.setProperty('--v', `${v}%`);
      t.nextElementSibling.textContent = `${v}%`;
      env((x) => {
        for (const l of x.lights) if (uuids.includes(l.uuid)) { l.brightness = v; l.on = v > 0; }
        x.activeMode = null;
      }, { draw: false });
      return true;
    }
    if (t.dataset?.lightCustom) {
      const now = Date.now();
      if (now - lastColor > COLOR_EVERY_MS) { lastColor = now; setColor(ids(t.dataset.lightCustom), t.value, { draw: false, event: null }); }
      return true;
    }
    return false;
  }
  function change(e) {
    const t = e.target;
    if (t.dataset?.dim) { env(() => {}, { event: 'env-light' }); return true; }
    if (t.dataset?.lightCustom) { setColor(ids(t.dataset.lightCustom), t.value); return true; }
    return false;
  }

  return { actions, content, click, input, change };
}
