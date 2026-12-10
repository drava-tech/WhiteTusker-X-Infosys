import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig } from 'vite';

// Served from drava.technology/infosys-x-thewhitetusker/ (in the drava-web site: tools/publish-drava.mjs),
// in development too, so addresses behave the same. BASE=/ builds it for the root of a host instead.
const base = process.env.BASE || '/infosys-x-thewhitetusker/';

// Each zone's address (<base>/zone/<id>/, src/main.js) gets its own copy of the page, so a static
// host (Cloudflare, under drava.technology) serves it with no rewrite. The ids are those in
// src/config.js (ZONES, SIDE_ZONES); the page itself works out which zone from the address.
const zonePages = {
  name: 'zone-pages',
  writeBundle({ dir }) {
    const config = readFileSync(resolve(import.meta.dirname, 'src/config.js'), 'utf8');
    const ids = [...config.matchAll(/^\s*\{ id: '([\w-]+)', n: '/gm)].map((m) => m[1]).filter((id) => id !== 'cms');
    if (!ids.length) this.error('zone-pages: found no zone ids in src/config.js');
    const page = readFileSync(resolve(dir, 'index.html'));
    for (const id of ids) {
      mkdirSync(resolve(dir, 'zone', id), { recursive: true });
      writeFileSync(resolve(dir, 'zone', id, 'index.html'), page);
    }
  },
};

export default defineConfig({
  base,
  plugins: [zonePages],
  server: { host: true, port: 5173 },
  preview: { host: true, port: 4173 },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 1500,
    // Five pages: the Nex Zone, the Nex replica on its kiosk and its display page, and the
    // Grid replica (Push) and its display page.
    rollupOptions: {
      input: {
        main: resolve(import.meta.dirname, 'index.html'),
        cms: resolve(import.meta.dirname, 'cms/index.html'),
        display: resolve(import.meta.dirname, 'cms/display.html'),
        push: resolve(import.meta.dirname, 'push/index.html'),
        'push-display': resolve(import.meta.dirname, 'push/display.html'),
        // A walk-round preview of the new Drava Grid room (tools/room-grid).
        room: resolve(import.meta.dirname, 'room/index.html'),
      },
    },
  },
});
