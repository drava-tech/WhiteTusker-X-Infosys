import { resolve } from 'node:path';
import { defineConfig } from 'vite';

// Served from drava.technology/infosys-x-thewhitetusker/ (in the drava-web site: tools/publish-drava.mjs),
// in development too, so addresses behave the same. BASE=/ builds it for the root of a host instead.
const base = process.env.BASE || '/infosys-x-thewhitetusker/';

export default defineConfig({
  base,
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
