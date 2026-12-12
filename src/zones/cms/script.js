// Everything TRAVIS says in Zone 02, the Nex Zone, and its switch, objectives and info cards.
// Edit the words here; the zone logic lives in CmsZone.js. The Nex itself (the kiosk's pages)
// is in app/, the Grid in push/, and their screens and media in shared/seed.js.

export const LINES = {
  arrival: [
    'This is Zone 2, the Grid Zone. One kiosk, three screens on the wall in front of you, and the room itself, all run from that kiosk.',
    'Step up to it and take control. The switch at the top turns it from our Nex to the Grid.',
  ],
  back: 'Back in Zone 2, the Grid Zone. The kiosk is still yours.',
  kioskIn: {
    cms: 'This is our Nex, the one that runs every screen in the centre. Assign something to a screen, or drag it onto one in Broadcast, and watch the walls. Pick the first or second floor, and it reaches the screens on those floors too.',
    canvas: 'This is the Grid. Drag something from the library onto the canvas, then throw it toward a screen. The floors along the top put another floor’s screen on the edges.',
  },
  // The first time the switch turns the kiosk to each.
  switched: {
    cms: 'Back to our Nex. The three screens show what it assigns again.',
    canvas: 'Now the same kiosk and the same three screens run the Grid. Throw something onto a screen.',
  },
  firstAssign: 'Live on the screen already. That is the same push our Nex makes to every screen in a centre.',
  publishAll: 'All three screens, in one move.',
  upload: 'Your file is in the library now. Push it to a screen.',
  lights: 'The lights in this room answer the Nex too. Dim them or colour them, and the whole room follows, from the same Environment page that runs our real centre.',
  whiteboard: 'Every stroke, live on the screen. Draw on the kiosk, and the room sees it as you go.',
  welcome: 'The Welcome Trigger saw you come in, and the centre screen greeted you.',
  lock: 'That is the glass door you came in by. The Nex unlocks it, and it locks itself again after five seconds.',
  climate: 'The air conditioning answers the Nex too. Watch the display, and the room starts to follow.',
  audio: 'Your video has its sound now. Choose the screen it plays from, and the volume, in the bar along the foot of the Nex.',
  kioskOut: null,   // standalone copy: no Zone 3 to send the visitor on to
  canvasCard: 'On the canvas. Now throw it toward a screen on the left, the right or the top.',
  canvasPush: 'Thrown, and on the screen. Anyone at the canvas can do the same, together, on the same screens.',
  backKiosk: 'Back at the kiosk, right where you left it. Push to any floor again.',
  remote: 'That went to another floor entirely. There it is, live, from right here. Go there whenever you like.',
};

// The switch in the top bar: what the one kiosk and its three screens run.
export const MODES = {
  label: 'What the kiosk runs',
  options: [
    { id: 'cms', label: 'Nex' },
    { id: 'canvas', label: 'Grid' },
  ],
  verb: { cms: 'Use the Nex', canvas: 'Use the Grid' },
};

// The live view: a screen on another floor, shown from the kiosk after a push to it (LiveView.js).
export const LIVE = { live: 'Live', go: 'Go there', close: 'Close live view' };

// only: an objective that belongs to one side (cms, canvas, or the switch itself); with the kiosk
// running one side alone (config.js, KIOSK_ONLY), the others are left out.
export const OBJECTIVES = [
  { id: 'kiosk', text: 'Step up to the kiosk' },
  { id: 'assign', text: 'Put something on a screen from the Nex', only: 'cms' },
  { id: 'all', text: 'Publish to all three screens', only: 'cms' },
  { id: 'canvas', text: 'Switch to the Grid', only: 'switch' },
  { id: 'canvasPush', text: 'Throw something onto a screen', only: 'canvas' },
  { id: 'remote', text: 'Send to a screen on another floor' },
];

export const CARDS = {
  cms: {
    id: 'cms',
    kicker: 'Exhibit · Nex',
    title: 'One Nex, every screen',
    body: 'White Tusker’s own Nex, running on the kiosk. Publish experiences and media to any of the three screens, or to the first and second floors (pick the floor, then the screen), queue a set of files, draw on a whiteboard that appears live on a screen, and run the room itself from Environment: its lights, air conditioning, sound and the glass entrance door. Every change goes live around you in milliseconds.',
    client: 'One Nex to run every screen across a centre, a campus or a network of sites, from a kiosk, a tablet or a desk.',
  },
  canvas: {
    id: 'canvas',
    kicker: 'Exhibit · Grid',
    title: 'Throw it onto the wall',
    body: 'The same kiosk and the same three screens, as a shared canvas. Drag media onto it, write on it with the pen, and throw a card toward a screen on the left, the right or the top: it slides onto that screen from the side you threw it. Hold the canvas and throw it, and the whole canvas goes up.',
    client: 'Meeting rooms, briefing centres and launches where a team builds the story together, live on the room’s screens.',
  },
  screens: {
    id: 'screens',
    kicker: 'Exhibit · Three screens',
    title: 'Three screens, one story',
    body: 'Three LED screens across the front wall, left, centre and right, facing the kiosk. Each is its own display, so they can show one thing together or three things at once, all from the Grid.',
    client: 'Multi-screen rooms for lobbies, briefing centres and launches, run from one kiosk.',
  },
};

// The Grid's walkthrough on the kiosk (push/guide.js): no popups. It starts by itself, and a small
// animated hand shows each move on the real console; doing it finishes the step. What to do is
// written in a panel in the page's bottom left corner: one short instruction per step, with Skip
// tour always there. "Tap" reads "Click" with a mouse. Six steps, the essentials; left out on
// purpose: what needs the internet (Browser, YouTube, Mail, the drives) and the meeting features
// (Invite, Cast, Scan to send files).
export const GRID_TOUR = {
  labels: { step: 'Step', of: 'of', done: 'Done', skipStep: 'Skip step', end: 'Skip tour', closeFirst: 'First close the window that’s open, then carry on.' },
  chapters: [
    { title: 'Put something on the wall', short: 'Drag it, throw it' },
    { title: 'Draw, share and set the room', short: 'Pen, whiteboard, share the canvas, lights' },
  ],
  finish: { title: 'You’re ready', body: 'Help (?) at the top right replays the tour.' },
  menu: { title: 'How to use the Grid', all: 'Take the whole tour', site: 'More on drava.technology' },
  needSelect: { title: 'First, pick Select', body: 'Tap the arrow at the top left.' },
  steps: {
    drag: { title: 'Drag a picture onto the canvas', body: 'Press a picture in the library at the bottom, drag it up into the dashed box and let go.' },
    throw: { title: 'Throw it at a screen', body: 'Grab the card and flick it toward a screen: up for the Centre wall, left or right for the side walls.' },
    pen: {
      title: 'Pick the pen', body: 'Tap the pen at the top left.',
      draw: { title: 'Now write', body: 'Draw anywhere on the canvas or on a card.' },
    },
    board: {
      title: 'Put a whiteboard on a screen', body: 'Tap Whiteboard on the left-hand rail: a blank board opens on the canvas.',
      pen: { title: 'Pick the pen', body: 'Tap the pen at the top left.' },
      write: { title: 'Write on it', body: 'Draw on the whiteboard: a word, a line, anything.' },
      throw: { title: 'Send it to a screen', body: 'Grab the whiteboard and flick it toward a screen, or tap its screen button and pick one. The screen shows what you wrote.' },
    },
    share: { title: 'Share the whole canvas', body: 'Press and hold an empty part of the canvas until it lifts, then throw it at a screen.' },
    env: { title: 'The room’s lights', body: 'Tap Environment at the bottom right to switch, dim and colour the lights.' },
  },
  tags: {
    throw: { top: 'Throw up', left: 'Throw left', right: 'Throw right' },
  },
};

// The room's own cues for the kiosk (CmsZone.js, Hud.js): the beacon on the kiosk before it's
// used, the tags over the three walls, and the help dialog's list.
export const ROOM_GUIDE = {
  beacon: { tap: 'Tap the kiosk to start', click: 'Click the kiosk to start' },
  walls: { left: 'Left wall · throw left', centre: 'Centre wall · throw up', right: 'Right wall · throw right' },
  help: {
    title: 'Using the Grid',
    items: [
      'Drag a picture from the library onto the canvas.',
      'Throw the card toward a screen: up, left or right.',
      'Or use the screen button beside a card and pick a wall.',
      'Open a whiteboard from the left-hand rail, write on it, and throw it at a screen.',
      'Help (?) on the kiosk replays the tour, step by step.',
    ],
  },
};
