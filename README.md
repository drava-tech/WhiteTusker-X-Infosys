# Nex Zone (standalone)

A standalone copy of Zone 02, the Nex Zone, from White Tusker's virtual Experience Centre
(`drava-world`). One kiosk and three screens on the front wall. The kiosk switches between our
Nex and the Grid, and both push live to the screens, to the room's lights, AC, door and sound,
and to the first- and second-floor screens.

## Run it

Requires Node 20.19+ (or 22.12+) and pnpm.

```bash
pnpm install
pnpm dev
```

Open the address Vite prints (http://localhost:5173/infosys-x-thewhitetusker/). Every address
below is under that base, as it is on drava.technology/infosys-x-thewhitetusker.

| Address | What it is |
| --- | --- |
| `/` | The Nex Zone in 3D |
| `/cms/` | The Nex on its own, full screen |
| `/cms/display.html?screen=<id>` | A Nex display page |
| `/push/` | The Grid on its own |
| `/push/display.html` | A Grid display page |

```bash
pnpm build     # production build in dist/
pnpm preview   # serve the build locally
pnpm publish:drava   # build, then copy it into drava-web (D:\Github\drava-web) to commit and push
```

Settings (media bucket, live Nex address, TRAVIS bridge) are in `.env.example`: copy it to
`.env` to change them. `BASE=/ pnpm build` builds for the root of a host instead.

## What changed from the full centre

- Only the Nex Zone and the two floor rooms are included; the other five zones are left out.
- The visit opens straight in the Nex Zone (no title screen; sound starts on the first click).
- There is no "Continue to Zone 03" step or line, and no floor map.

Everything else (`src/core`, `src/zones/cms`, `src/zones/shared`, the floors and the room model)
is copied unchanged from `drava-world` as of commit `eafc7eb`.

## Layout

- `src/zones/cms/`: the zone (`CmsZone.js`), its words (`script.js`), the room (`room.js`), the
  Nex app (`app/`), the Grid app (`push/`) and their shared state and seed media (`shared/`).
- `src/zones/floor1`, `floor2`, `shared/`: the floor rooms the kiosk pushes to.
- `src/core/`, `src/util/`, `src/styles/`: engine, player, HUD, TRAVIS captions.
- `public/WT_Room_50x30/`: the four-screen room model, baked for the site (with the front wall's
  "Left Wall", "Centre Wall" and "Right Wall" labels) by `tools/room-50x30/bake_room.py` from the
  client's original in `tools/room-50x30/source/` (see `tools/room-50x30/RUN.txt`).
  `public/cms/`: Nex logo, media and samples.
