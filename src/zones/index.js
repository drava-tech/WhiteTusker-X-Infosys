// Every zone, by id (the ids in ZONES, config.js). main.js builds a zone the first time
// the visitor goes there. This standalone copy holds only the Nex Zone and the two floors it pushes to.
import { CmsZone } from './cms/CmsZone.js';
import { ScreensZone } from './shared/ScreensZone.js';
import * as floor1 from './floor1/script.js';
import * as floor2 from './floor2/script.js';

// The rooms of screens Zone 02's Nex and Grid push to: a floor each.
const SCREENS = { floor1, floor2 };

export function createZone(id, app) {
  if (id === 'cms') return new CmsZone(app);
  if (SCREENS[id]) return new ScreensZone(app, id, SCREENS[id]);
  throw new Error(`Unknown zone: ${id}`);
}
