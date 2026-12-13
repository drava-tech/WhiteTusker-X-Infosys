import { createReadStream, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig } from 'vite';

// Served from drava.technology/infosys-x-thewhitetusker/ (in the drava-web site: tools/publish-drava.mjs),
// in development too, so addresses behave the same. BASE=/ builds it for the root of a host instead.
const base = process.env.BASE || '/infosys-x-thewhitetusker/';

// The large media is fetched from ${base}media (src/config.js, MEDIA_BASE). On drava.technology,
// drava-web's next.config.ts proxies that to the R2 bucket (some ISPs block *.r2.dev); this does the
// same for pnpm dev and pnpm preview.
const R2_MEDIA = 'https://pub-b087a9a8256a4a79a4c2272b6883f1cd.r2.dev';

// The two introduction films, at drava.technology/grid-video and /nex-video (shared/seed.js): the
// root of the host, not ${base}. They're in the R2 bucket "drava-videos" (key), where drava-web's
// next.config.ts sends those addresses; here they play from media-source/ (file: git-ignored, too big
// for the site or git), or from the bucket where that folder isn't.
const R2_VIDEOS = 'https://pub-d9bea2fcea954977b642756284bb0fe1.r2.dev';
const FILMS = {
  '/grid-video': { file: 'DRAVA-GRID Introduction.mp4', key: 'drava-grid-introduction.mp4' },
  '/nex-video': { file: 'DRAVA-NEX Introduction.mp4', key: 'drava-nex-introduction.mp4' },
};

const proxy = {
  [`${base}media`]: { target: R2_MEDIA, changeOrigin: true, rewrite: (path) => path.slice(`${base}media`.length) },
  ...Object.fromEntries(Object.entries(FILMS).map(([path, { key }]) => [`^${path}(\\?.*)?$`, { target: R2_VIDEOS, changeOrigin: true, rewrite: () => `/${key}` }])),
};

/** A film from media-source/, with byte ranges (a video seeks with them); next() (the bucket) when it isn't there. */
function serveFilm(req, res, next) {
  const film = FILMS[req.url?.split('?')[0]];
  if (!film) return next();
  const file = resolve(import.meta.dirname, 'media-source', film.file);
  let size;
  try { size = statSync(file).size; } catch { return next(); }
  const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? '');
  let start = 0, end = size - 1;
  if (m) {
    if (m[1]) { start = Number(m[1]); if (m[2]) end = Math.min(Number(m[2]), size - 1); }
    else if (m[2]) start = Math.max(0, size - Number(m[2]));
    if (start > end) { res.writeHead(416, { 'Content-Range': `bytes */${size}` }); res.end(); return; }
  }
  res.writeHead(m ? 206 : 200, {
    'Content-Type': 'video/mp4', 'Accept-Ranges': 'bytes', 'Content-Length': end - start + 1,
    ...(m ? { 'Content-Range': `bytes ${start}-${end}/${size}` } : {}),
  });
  if (req.method === 'HEAD') { res.end(); return; }
  createReadStream(file, { start, end }).pipe(res);
}
const films = {
  name: 'intro-films',
  configureServer: (server) => { server.middlewares.use(serveFilm); },          // before Vite's own (and the proxy)
  configurePreviewServer: (server) => { server.middlewares.use(serveFilm); },
};

export default defineConfig({
  base,
  plugins: [films],
  server: { host: true, port: 5173, proxy },
  preview: { host: true, port: 4173, proxy },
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
