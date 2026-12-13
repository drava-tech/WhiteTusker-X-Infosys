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

// The Grid's features, walked through on the kiosk (push/guide.js), area by area as the client's
// feature guide has them (Grid – Feature Guide, 10 areas). Each area with `features` gets a number
// beside the kiosk in the room (CmsZone.js, Hud.features): 1–5 on its left, 6–10 on its right.
// Clicking one runs its features in turn, on the real Grid, with a pop-up beside each option,
// pointing at it (Back, Next, ×): an `explain` feature is outlined and labelled on the Grid, and
// Next moves on; the others are hands-on (a small hand shows the move; doing it moves on, Next
// skips it). A feature's phases (a second move once the first is done) have their own words.
// "Tap" reads "Click" with a mouse.
// Areas 1 and 2 are written so far; the rest have their titles, ready for their features.
export const GRID_FEATURES = {
  labels: { feature: 'Feature', of: 'of', done: 'Done', back: 'Back', next: 'Next', finish: 'Finish', close: 'Close', closeFirst: 'First close the window that’s open, then carry on.' },
  menu: { title: 'Explore the Grid', site: 'More on drava.technology' },
  needSelect: { title: 'First, pick Select', body: 'Tap the arrow at the top left.' },
  finish: { title: '{area}, done', body: 'Tap a number beside the kiosk to explore more.' },
  areas: [
    {
      n: 1, title: 'Canvas and notes', short: 'One open space for everything the meeting needs.',
      features: [
        { id: 'canvas', explain: true, title: 'Endless canvas', body: 'Think of it as one big table for your meeting: put files, notes and pictures side by side. Drag an empty spot to move around, and pinch or scroll to zoom. The small map at the top right shows where you are.' },
        {
          id: 'note', title: 'Sticky notes', body: 'Starting a meeting? Put your first point on a sticky note. Drag Note from the left-hand rail onto the canvas (or just tap it).',
          type: { title: 'Sticky notes', body: 'Type your first point, for example “Agenda: launch date”.' },
        },
        {
          id: 'board', title: 'Whiteboard', body: 'Need to explain an idea? Sketch it on a whiteboard. Drag Whiteboard from the left-hand rail onto the canvas (or just tap it).',
          pen: { title: 'Whiteboard', body: 'Pick the pen at the top left.' },
          write: { title: 'Whiteboard', body: 'Draw your idea on it, for example a quick plan with a few arrows.' },
        },
        { id: 'boardsend', title: 'Show it to the room', body: 'Happy with your sketch? Tap Send to on the whiteboard and pick a screen. Everyone in the room sees it on the wall.' },
      ],
    },
    {
      n: 2, title: 'Pen and writing', short: 'Write naturally, on anything.',
      features: [
        {
          id: 'pen', title: 'Write on anything', body: 'Want to mark up a picture? Write right on it with the pen. Tap the pen at the top left.',
          write: { title: 'Write on anything', body: 'Now draw on the picture, for example circle the part that matters. Your writing stays on the card you wrote it on.' },
          send: { title: 'Show your notes to the room', body: 'Tap Send to beside the picture and pick a screen. The wall shows the picture with your writing on it.' },
        },
        {
          id: 'swipe', title: 'Swipe it to a screen', body: 'Your writing goes with the picture. Hold the picture and swipe it toward a screen on the left, the right or the top, or drop it on one. The wall shows it with your notes.',
        },
        {
          id: 'eraser', title: 'Eraser', body: 'Made a mistake? Rub out what you wrote. Pick the eraser at the top left.',
          pen: { title: 'Eraser', body: 'First, something to rub out. Pick the pen at the top left.' },
          write: { title: 'Eraser', body: 'Draw a quick line on the picture.' },
          rub: { title: 'Eraser', body: 'Rub the eraser over your writing to take it away.' },
        },
        {
          id: 'colour', title: 'Colour picker', body: 'Want a line to stand out? Change the pen’s colour. Tap the pen at the top left to open its menu.',
          pick: { title: 'Colour picker', body: 'Pick a colour. What you write next comes out in it.' },
        },
        { id: 'touch', explain: true, title: 'Touch screens and pens', body: 'On the Grid in the room, the pen writes and a finger moves and zooms, so there’s no switching tools in the middle of a meeting.' },
      ],
    },
    { n: 3, title: 'Screens', short: 'Run every display in the room from one place.' },
    { n: 4, title: 'Bring in content', short: 'Get your files in without cables or USB sticks.' },
    { n: 5, title: 'Share to the room', short: 'Anyone can show their screen, wirelessly.' },
    { n: 6, title: 'Meetings', short: 'Video calls that just work in the room.' },
    { n: 7, title: 'Teamwork', short: 'Bring in people who aren’t in the room.' },
    { n: 8, title: 'Save and export', short: 'Keep the work after the meeting ends.' },
    { n: 9, title: 'Canvas and multiple sessions', short: 'Pick up where you left off, and hand the room over clean.' },
    { n: 10, title: 'Works everywhere', short: 'Fits the devices and screens you already have.' },
  ],
  // Labels on the Grid's parts while a feature is shown.
  tags: {
    map: 'Map of the canvas', home: 'Home: back to the middle', drag: 'Drag to move around',
    drop: 'Drop it here',
  },
};

// The room's own cues for the kiosk (CmsZone.js, Hud.js): the beacon on the kiosk before it's
// used, the tags over the three walls, the feature numbers beside it, and the help dialog's list.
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
      'The numbers beside the kiosk walk you through the Grid’s features, one area at a time.',
    ],
  },
};
