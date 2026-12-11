// Environment, from the canvas's bottom right: the room's lights (environment.js, the same controls
// the Library used to hold) in a sheet that slides out from the right over the canvas, so the
// screens and the canvas stay where they are. The lightbulb opens and closes it; so do × and Esc.

import { icon } from '../app/ui.js';
import { initEnvironment } from './environment.js';

export function initEnvSheet(app, host) {
  const sheet = document.createElement('aside');
  sheet.className = 'pe-sheet';
  sheet.setAttribute('aria-label', 'Environment');
  sheet.hidden = true;
  host.append(sheet);

  let open = false, last = '', hideTimer = 0;
  const env = initEnvironment(app, () => draw());

  /** Draw it again when it's open and something changed (a light, a mode). */
  function draw() {
    if (!open) return;
    const html = `<header class="pe-sheet-head"><h2>${icon('Lightbulb', 'ico sm')}Environment</h2>
        <div class="pe-sheet-acts">${env.actions()}</div>
        <button type="button" class="pd-x" data-env-close aria-label="Close Environment" title="Close">${icon('X', 'ico sm')}</button></header>
      <p class="pe-sheet-sub">The room’s lights. A change shows in the room straight away.</p>
      <div class="pe-sheet-body">${env.content()}</div>`;
    if (html === last) return;
    last = html;
    const scroll = sheet.querySelector('.pe-sheet-body')?.scrollTop ?? 0;
    sheet.innerHTML = html;
    sheet.querySelector('.pe-sheet-body').scrollTop = scroll;
  }

  function setOpen(on) {
    if (open === on) return;
    open = on;
    clearTimeout(hideTimer);
    app.canvas.el.querySelector('[data-act="env"]')?.classList.toggle('lit', on);
    if (on) {
      last = '';
      draw();
      sheet.hidden = false;
      requestAnimationFrame(() => sheet.classList.add('on'));
      app.signal({ name: 'env-open' });
    } else {
      sheet.classList.remove('on');
      hideTimer = setTimeout(() => { sheet.hidden = true; }, 220);
      app.signal({ name: 'env-close' });
    }
  }
  app.openEnvironment = (on = !open) => setOpen(on);

  sheet.addEventListener('click', (e) => {
    if (e.target.closest('[data-env-close]')) { setOpen(false); return; }
    env.click(e);
  });
  sheet.addEventListener('input', (e) => env.input(e));
  sheet.addEventListener('change', (e) => env.change(e));
  // Esc closes it, once any menu or dialog over it has gone.
  addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && open && !document.querySelector('.modal-wrap, .menu.dd')) { e.preventDefault(); setOpen(false); }
  });

  return { render: draw, isOpen: () => open };
}
