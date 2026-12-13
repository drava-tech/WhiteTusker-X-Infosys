// Central configuration: brand tokens, the zone registry and runtime settings.
// Runtime settings can be overridden from the URL, e.g.
//   ?bridge=ws://192.168.1.20:8765   point at a TRAVIS machine on the LAN
//   ?bridge=off                      never try to reach TRAVIS
//   ?quality=low                     skip reflections and heavy bloom
//   ?debug                           show an FPS counter
// Defaults per machine or deployment come from .env (see .env.example); the URL wins over both.
import { url } from './util/base.js';


export const BRAND = {
  name: 'White Tusker',
  tagline: 'Architects of Experiences',
  email: 'hello@thewhitetusker.com',
};

// Large media (brand wall image and film) lives in the Cloudflare R2 bucket
// "virtual-experience-centre". It is fetched through this site's own address,
// /infosys-x-thewhitetusker/media: drava-web's next.config.ts proxies that to the bucket, because
// some ISPs (Jio, for one) block *.r2.dev; vite.config.js does the same for pnpm dev and preview.
// VITE_MEDIA_BASE in .env overrides it (e.g. the bucket's own URL, or a custom domain later).
const env = import.meta.env;
export const MEDIA_BASE = (env.VITE_MEDIA_BASE || `${env.BASE_URL}media`).replace(/\/$/, '');

// The Grid's and the Nex's introduction films are in the R2 bucket "drava-videos". drava.technology/
// grid-video and /nex-video redirect there, but after a redirect to another site the browser asks
// with "Origin: null", which the bucket doesn't allow, so every player that needs CORS (the walls,
// split screens, the kiosk's cards) was refused. Asked directly, from this site or localhost, the
// bucket allows it. Empty in development: vite.config.js serves /grid-video and /nex-video itself.
// VITE_FILM_BASE in .env overrides it.
export const FILM_BASE = (env.VITE_FILM_BASE ?? (env.DEV ? '' : 'https://pub-d9bea2fcea954977b642756284bb0fe1.r2.dev')).replace(/\/$/, '');

// Zone 02, the Nex Zone: one kiosk and three screens on the front wall, and a switch between the two things it runs.
// Nex: the built-in Nex (app/ in zones/cms, styled and laid out like cms-platform master; first
// built as the Nex), which also drives the three screens and the room's lights, AC, door and sound.
// VITE_EMS_URL in .env can point the kiosk at the live one on the office network instead
// (https://ec-cms/); the screens then show that one's display pages (a screen with none rests on
// the idle screen), but the room's devices don't follow it.
export const EMS_URL = env.VITE_EMS_URL || url('cms/');
export const EMS_BUILT_IN = EMS_URL.startsWith('/');
export const EMS_DISPLAYS = EMS_BUILT_IN ? null : {
  'vec-left': new URL('display/facade', EMS_URL).href,
  'vec-centre': new URL('display/main-screen', EMS_URL).href,
  'vec-right': new URL('display/kiosk', EMS_URL).href,
};
// Grid: the page the kiosk runs when the switch is on it. /push/ is the built-in
// replica of Push (zones/cms/push), which also drives the three screens. VITE_CMS_URL in .env can
// point it elsewhere; set it to "none" to leave the switch out (the kiosk runs the Nex only).
export const CMS_URL = env.VITE_CMS_URL === 'none' ? '' : env.VITE_CMS_URL || url('push/');

// For now (the client's call, 2026-12-09): the kiosk runs only the Grid, silently, with no guide.
// KIOSK_ONLY: 'canvas' (the Grid), 'cms' (the Nex), or null to bring back the switch between them.
// SOUND: the room's sound effects and the screens' video sound. GUIDE: TRAVIS, the host (his
// spoken lines, their captions, the Voice button and the TRAVIS link).
export const KIOSK_ONLY = 'canvas';
export const SOUND = false;
export const GUIDE = false;
// COACH: the written, animated walkthrough of the Grid (silent, separate from TRAVIS): the feature
// walkthroughs on the kiosk (zones/cms/push/guide.js), the numbers beside the kiosk that start them,
// the beacon on the kiosk and the tags over the walls (CmsZone.js). Its words are in
// zones/cms/script.js (GRID_FEATURES, ROOM_GUIDE).
export const COACH = true;

// Room lights (point, area and hemisphere lights) in every zone. Off: the rooms are lit only
// by their white light lines and screens, which glow on their own. Set true to bring them back.
export const ROOM_LIGHTS = false;

// Glow (bloom) around bright things: light lines, the arch and door frames, screens.
// 1 = the original glow, 0.5 = half of it, 0 = none (plain white lines, no haze).
export const GLOW = 0.5;

export const COLOR = {
  ground: 0x07080b,
  accent: 0xfbfaf5,     // white (the Nex off-white): the system / TRAVIS colour
  gold: 0xf2b544,
  warmWhite: 0xfff1e0,
  brand: 0xe21d3e,      // White Tusker red: the brand and the way on (doors, signs, calls to action), used sparingly
};

// Zone 02 is White Tusker's Nex. Its wall and doorway in the Welcome Zone are black with
// white light lines and white type (the client dropped the Nex product's sage green).
export const CMS_COLOR = {
  panel: 0x0c0d10,
  white: 0xfbfaf5,
};

// Standalone copy of Zone 02 from the virtual Experience Centre (drava-world): only the Nex Zone is
// on the loop, so there is no door or button on to another zone.
// status: 'live' (built), 'next' (being built: some of it works), 'empty' (the room exists but is empty for now)
export const ZONES = [
  { id: 'cms', n: '02', verb: 'Collaborate', name: 'The Grid Zone', short: 'Grid', status: 'live',
    blurb: 'One kiosk, three screens on the wall: throw content onto them from the Grid.' },
];

// Rooms off the loop: not on the floor map, no door in from another zone. The floors belong to
// Zone 02 (its number): the Nex and the Grid there push to each floor's screen, and
// their live view's "Go there" takes the visitor in; a button leads back to Zone 02 (back).
export const SIDE_ZONES = [
  { id: 'floor1', n: '02', verb: 'Extend', name: 'The First Floor', short: 'First floor', status: 'live', back: 'cms',
    blurb: 'A screen on the first floor, run from the kiosk in Zone 02: throw something to it from the Grid, and watch it land here.' },
  { id: 'floor2', n: '02', verb: 'Extend', name: 'The Second Floor', short: 'Second floor', status: 'live', back: 'cms',
    blurb: 'A screen on the second floor, run from the kiosk in Zone 02: throw something to it from the Grid, and watch it land here.' },
];
export const ALL_ZONES = [...ZONES, ...SIDE_ZONES];

const params = new URLSearchParams(location.search);
const coarse = matchMedia('(pointer: coarse)').matches;

export const SETTINGS = {
  bridgeUrl: params.get('bridge') && params.get('bridge') !== 'off' ? params.get('bridge') : env.VITE_TRAVIS_BRIDGE_URL || 'ws://localhost:8765',
  bridgeEnabled: GUIDE && (params.has('bridge') ? params.get('bridge') !== 'off' : env.VITE_TRAVIS_BRIDGE !== 'off'),
  quality: params.get('quality') === 'low' || params.get('quality') === 'high' ? params.get('quality') : coarse ? 'low' : 'high',
  debug: params.has('debug'),
  touch: coarse,
  sound: SOUND,
  guide: GUIDE,
};
