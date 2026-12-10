// Puts the built site (dist/) into the drava-web site, where drava.technology serves it at
// /infosys-x-thewhitetusker. Run with `pnpm publish:drava` (it builds first). Then commit and push
// drava-web: Netlify deploys drava.technology from its main branch.
//
// drava-web is looked for next to this project's folder tree (D:\Github\drava-web); set DRAVA_WEB
// to its folder if it is elsewhere. Its next.config.ts holds the rewrites that serve the pages.
import { cpSync, existsSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const project = resolve(here, '..');
const web = resolve(process.env.DRAVA_WEB || join(project, '..', '..', '..', 'drava-web'));
const dist = join(project, 'dist');
const target = join(web, 'public', 'infosys-x-thewhitetusker');

if (!existsSync(join(web, 'next.config.ts'))) {
  console.error(`drava-web not found at ${web}: set DRAVA_WEB to its folder.`);
  process.exit(1);
}
if (!existsSync(join(dist, 'index.html'))) {
  console.error('No build in dist/: run pnpm publish:drava (it builds first).');
  process.exit(1);
}
rmSync(target, { recursive: true, force: true });   // nothing stale left behind
cpSync(dist, target, { recursive: true });
console.log(`Copied dist/ to ${target}`);
