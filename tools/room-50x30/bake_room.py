"""
Bakes the Nex Zone's room model, from the client's four-screen room (source/), for the site.

  python tools/room-50x30/bake_room.py        (from the project folder; needs numpy and Pillow)

Reads  tools/room-50x30/source/WT_Room_50x30_Four_Screens.glb   (the client's model, untouched)
Writes public/WT_Room_50x30/WT_Room_50x30_Baked.glb            (what src/zones/cms/room.js loads)
       tools/room-50x30/preview_labels.png                     (the label atlas, to check by eye)

What the bake does, so the site does none of it at run time:
  1. Repaints the shadows the model's screen frames cast on the walls behind them, into those walls'
     baked light and AO maps. The site never shows the model's own screens (the Nex Zone hangs its
     own, the floors theirs), so the frames' shadows would hang on the walls with nothing to cast
     them. This was done on every load, in the browser, by core/bakedRoom.js's repaintShadow (a
     pixel loop over each map); it is the same sums, done once here.
  2. Leaves out what the site always hid: the model's four screens and their frames, and its kiosk.
  3. Adds the wall labels, "Left Wall", "Centre Wall" and "Right Wall", in black on the red front
     panel, above the Nex Zone's three screens (src/zones/cms/room.js: WALL_SCREENS, SCREEN_*).
     They are their own mesh (Wall_Labels: three quads, one material, one draw call) with a crisp
     text texture: the panel's own baked map is about 80 px a metre, too coarse to print type on.
     The mesh is unlit and plain black, so it reads as matte vinyl lettering whatever the room's
     lights do. The floors load the same model and leave it hidden (buildRoom's `labels`).
  4. Lights each label: a soft oval of lit red baked into the panel's light map behind each one
     (WASH), so the black type reads; without it the side labels were black on near black.
  5. Keeps the panel as it was too, for the floors (which load this model without the labels): the
     node Red_Front_Panel_Plain, on the same geometry, with the panel's light map before step 4.
     A room shows one of the two (room.js, buildRoom's `labels`).
  6. Relights the room for the stretch fabric ceiling (FABRIC: the site shows the model's ceiling disc
     as a rectangle lined up with the cove). The client's bake was lit by the 20 ft disc, a round pool with
     near-black edges; each surface's baked light is scaled by how much more light the panel throws on
     it (RELIGHT). Runs after 1, and before 5 and 4, so both panels start from the relit one.

The White Tusker logo stays (the floors raise it over their screen; the Nex Zone hides it).
Type: Inter SemiBold (Drava's heading face, Aktiv Grotesk Extended, isn't installed here), from
the site's own @fontsource-variable/inter package.
"""
import glob
import io
import json
import math
import os
import struct
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
PROJECT = os.path.abspath(os.path.join(HERE, '..', '..'))
SOURCE = os.path.join(HERE, 'source', 'WT_Room_50x30_Four_Screens.glb')
OUT = os.path.join(PROJECT, 'public', 'WT_Room_50x30', 'WT_Room_50x30_Baked.glb')
PREVIEW = os.path.join(HERE, 'preview_labels.png')

# 1. The frames' shadows: as room.js's FRAME_SHADOWS were (the face's axis along the wall to v, the
# stretch the frame covered, the face's own columns of the map; `across` blends side to side).
FRAME_SHADOWS = [
    {'mesh': 'Red_Left_Panel', 'along': [4.362, 0.0009, -4.362, 0.9545], 'span': [-2.55, 2.55], 'u': [0.001, 0.3745]},
    {'mesh': 'Wall_Right', 'along': [4.722, 0.1542, -4.722, 0.9991], 'span': [-2.55, 2.55], 'u': [0.4719, 0.9233]},
    {'mesh': 'Red_Front_Panel', 'along': [-7.41, 0.9866, 7.41, 0.1737], 'span': [-5.6, 5.6], 'u': [0.4814, 0.9431],
     'across': {'along': [0.4, 0.9431, 3.7, 0.4814], 'span': [0.52, 3.45]}},
]

# 2. Never shown on the site.
DROP = lambda name: name.startswith('Screen_') or name.startswith('Kiosk_')

# 3. The labels. x: each screen's centre (room.js WALL_SCREENS). The red panel's face is at
# z = -4.522 and runs up to 3.7 m; the screens' frames reach 3.335 m. The capitals sit centred in
# the red band between them.
LABELS = [('Left Wall', -4.8), ('Centre Wall', 0.0), ('Right Wall', 4.8)]
PANEL_Z = -4.522
LIFT = 0.002                  # off the panel's face, clear of z-fighting
FRAME_TOP, PANEL_TOP = 3.335, 3.7
CAP = 0.15                    # capital height, metres
BASELINE = (FRAME_TOP + PANEL_TOP) / 2 - CAP / 2
PPM = 640                     # atlas pixels a metre (over twice what a 4K view of the wall needs)

# 4. A light on each label: black type needs lit red behind it. The panel's own baked light is dim
# away from the middle (about 57 of 255 in its map above the side screens: black on near black, the
# client found them unreadable, 2026-12-10), and the bright red over the centre screen is mostly the
# ceiling disc's reflection, which moves with the view. So a soft oval of light is baked into the
# panel's map round each label: WASH's peak is its colour at the label's middle (sRGB, of the map),
# fading as a Gaussian sx across and sy up and down (metres). The centre label's is dimmer (centre):
# the ceiling disc's reflection lands there from the entrance and adds to it, and the two together
# came out brighter and orange (bright red tips toward orange through the tone mapping; the client,
# 2026-12-10). So the centre's is pure red (the reflection brings the warmth) and the sides' carry a
# little warmth of their own; matched in renders from the entrance to within a few points of 255:
# about (213, 41, 37) on screen behind each label. Re-measure if the room's light or the type moves.
WASH = {'peak': (198, 50, 40), 'centre': (150, 0, 0), 'sx': 1.25, 'sy': 0.42}
FRONT_FACE = {'x': (-7.41, 7.41), 'v': (0.9866, 0.1737), 'y': (0.4, 3.7), 'u': (0.9431, 0.4814)}
ATLAS = (1024, 512)
PAD = 12                      # pixels of clear round each label, so mipmaps don't bleed
WEIGHT = 600

# 6. The stretch fabric ceiling (the client's call, 2026-12-12): the site shows the model's 20 ft
# ceiling disc as a rectangle with rounded corners, lined up with the cove, the same gap (1.8 m) all
# round it, at the disc's height (src/zones/cms/room.js FABRIC: keep the two the same). The client's
# bake was lit by the disc (DISC), so the room was a round pool of light with near-black edges. Each surface's baked light is scaled, texel by texel, by how much
# more light the panel throws on it than the disc did (the same fabric, the same brightness a square
# metre: RELIGHT), clamped to `max`; `gain` scales the whole room on top. eps (a fraction of the light
# the disc threw on the middle of the floor) keeps texels the disc hardly lit (lit by the cove, or by
# light off the walls) from being scaled by a ratio of two near-zeros.
FABRIC = {'half': (7.405 - 1.8, 4.357 - 1.8), 'radius': 0.6, 'y': 4.073}
DISC = {'r': 3.048, 'y': 4.073}
RELIGHT = {'gain': 1.0, 'max': 4.0, 'eps': 0.02, 'step': 4, 'spacing': 0.15}
RELIT = ['Floor', 'Wall_Front', 'Wall_Left', 'Wall_Right', 'Wall_Rear_Left', 'Wall_Rear_Right', 'Entry_Header',
         'Red_Front_Panel', 'Red_Left_Panel', 'Front_Skirting', 'Left_Skirting', 'Right_Skirting']


def js_round(x):
    """Math.round, as repaintShadow used (halves round up)."""
    return math.floor(x + 0.5)


def repaint(px, along, span, u=(0, 1), sample=0.06, across=None):
    """core/bakedRoom.js repaintShadow on one map (px: H x W x C floats), in place."""
    H, W = px.shape[:2]
    p0, v0, p1, v1 = along
    v_at = lambda p: v0 + ((p - p0) / (p1 - p0)) * (v1 - v0)
    lo, hi = min(span), max(span)
    row = lambda p: max(1, min(H - 2, js_round(v_at(p) * (H - 1))))
    r0, r1, a0, a1 = row(lo), row(hi), row(lo - sample), row(hi + sample)
    c0 = max(0, math.floor(min(u) * (W - 1)))
    c1 = min(W - 1, math.ceil(max(u) * (W - 1)))
    rows = np.arange(min(r0, r1), max(r0, r1) + 1)
    if across:
        q0, u0, q1, u1 = across['along']
        col = lambda q: max(1, min(W - 2, js_round((u0 + ((q - q0) / (q1 - q0)) * (u1 - u0)) * (W - 1))))
        ql, qh = min(across['span']), max(across['span'])
        k0, k1, s0, s1 = col(ql), col(qh), col(ql - sample), col(qh + sample)
        A = (px[rows, s0 - 1] + px[rows, s0] + px[rows, s0 + 1]) / 3          # rows x C
        B = (px[rows, s1 - 1] + px[rows, s1] + px[rows, s1 + 1]) / 3
        cols = np.arange(min(k0, k1), max(k0, k1) + 1)
        t = ((cols - s0) / (s1 - s0))[None, :, None]
        px[np.ix_(rows, cols)] = A[:, None, :] + (B - A)[:, None, :] * t
    cols = np.arange(c1 + 1 if across else c0, c1 + 1)
    if len(cols):
        A = (px[a0 - 1, cols] + px[a0, cols] + px[a0 + 1, cols]) / 3             # cols x C
        B = (px[a1 - 1, cols] + px[a1, cols] + px[a1 + 1, cols]) / 3
        t = ((rows - a0) / (a1 - a0))[:, None, None]
        px[np.ix_(rows, cols)] = A[None, :, :] + (B - A)[None, :, :] * t


def to_linear(c):
    c = c / 255.0
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def to_srgb(c):
    c = np.clip(c, 0, 1)
    return 255.0 * np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055)


def wash(px):
    """WASH round each label, into the red front panel's baked light map (px: H x W x 3, in place):
    the map blended toward WASH's colour, in linear light, by the oval's weight. Only on the panel's
    front face (its island of the map, a pixel over its edges so mipmaps don't show a seam)."""
    H, W = px.shape[:2]
    f = FRONT_FACE
    rows = np.arange(H)[:, None] / (H - 1)
    cols = np.arange(W)[None, :] / (W - 1)
    x = f['x'][0] + (rows - f['v'][0]) / (f['v'][1] - f['v'][0]) * (f['x'][1] - f['x'][0])
    y = f['y'][0] + (cols - f['u'][0]) / (f['u'][1] - f['u'][0]) * (f['y'][1] - f['y'][0])
    margin_x = 1.5 * (f['x'][1] - f['x'][0]) / (abs(f['v'][1] - f['v'][0]) * (H - 1))
    margin_y = 1.5 * (f['y'][1] - f['y'][0]) / (abs(f['u'][1] - f['u'][0]) * (W - 1))
    face = ((x >= f['x'][0] - margin_x) & (x <= f['x'][1] + margin_x) &
            (y >= f['y'][0] - margin_y) & (y <= f['y'][1] + margin_y))
    cy = BASELINE + CAP / 2
    # Where two lights meet, their colours mix by weight (no seam between them); the strength is
    # the stronger one's.
    weight = np.zeros((H, W))
    total = np.zeros((H, W))
    peak = np.zeros((H, W, 3))
    for _, cx in LABELS:
        w = np.exp(-0.5 * (((x - cx) / WASH['sx']) ** 2 + ((y - cy) / WASH['sy']) ** 2))
        colour = to_linear(np.array(WASH['centre' if cx == 0 else 'peak'], float))
        peak += w[:, :, None] * colour
        total += w
        weight = np.maximum(weight, w)
    peak /= np.maximum(total, 1e-12)[:, :, None]
    weight = np.where(face, weight, 0)[:, :, None]
    lin = to_linear(px)
    lin = lin + (peak - lin) * weight
    px[:] = to_srgb(lin)


def emitters():
    """The disc and the fabric as grids of down-facing points: positions (N x 3) and each one's area."""
    s = RELIGHT['spacing']
    hx, hz = FABRIC['half']
    nx, nz = math.ceil(2 * hx / s), math.ceil(2 * hz / s)
    gx, gz = np.meshgrid(-hx + (np.arange(nx) + 0.5) * 2 * hx / nx, -hz + (np.arange(nz) + 0.5) * 2 * hz / nz)
    rc = FABRIC['radius']
    # Its rounded corners: a point past both straight edges' ends is in only within rc of the corner's centre.
    ox, oz = np.maximum(0, np.abs(gx) - (hx - rc)), np.maximum(0, np.abs(gz) - (hz - rc))
    inside = ox ** 2 + oz ** 2 <= rc * rc
    fabric = (np.stack([gx[inside], np.full(inside.sum(), FABRIC['y']), gz[inside]], 1),
              (4 * hx * hz - (4 - math.pi) * rc * rc) / inside.sum())
    r = DISC['r']
    n = math.ceil(2 * r / s)
    gx, gz = np.meshgrid(-r + (np.arange(n) + 0.5) * 2 * r / n, -r + (np.arange(n) + 0.5) * 2 * r / n)
    inside = gx ** 2 + gz ** 2 <= r * r
    # Each point a share of the disc's true area, so the round edge's steps don't change its total.
    disc = np.stack([gx[inside], np.full(inside.sum(), DISC['y']), gz[inside]], 1), math.pi * r * r / inside.sum()
    return fabric, disc


def irradiance(p, n, emitter):
    """Light falling on points p (M x 3) with normals n from a down-facing emitter (points, area), in
    the emitter's own units: the sum of cos at the surface x cos at the emitter / distance²."""
    q, area = emitter
    out = np.zeros(len(p))
    for i in range(0, len(p), 1024):
        w = q[None, :, :] - p[i:i + 1024, None, :]                     # surface to emitter
        d2 = np.maximum((w ** 2).sum(-1), 1e-4)
        cos_s = np.maximum(0, (w * n[i:i + 1024, None, :]).sum(-1))     # times |w|
        cos_e = np.maximum(0, w[:, :, 1])                               # emitter faces down: times |w|
        out[i:i + 1024] = (cos_s * cos_e / (d2 * d2)).sum(-1) * area
    return out


def texel_surface(pos, nrm, uv, idx, W, H, step):
    """Where each texel of a W x H map lies on the mesh, on a grid of every `step`th texel (its
    centre at ((i + 0.5) step) px, as PIL's resize puts it): position and normal per grid cell (h x w x 3)
    and the cells the mesh covers."""
    w, h = math.ceil(W / step), math.ceil(H / step)
    P = np.zeros((h, w, 3))
    N = np.zeros((h, w, 3))
    hit = np.zeros((h, w), bool)
    tx = uv[:, 0] * W / step - 0.5                                     # uv in grid cells
    ty = uv[:, 1] * H / step - 0.5
    for a, b, c in idx.reshape(-1, 3):
        x0, x1 = max(0, math.floor(min(tx[[a, b, c]]))), min(w - 1, math.ceil(max(tx[[a, b, c]])))
        y0, y1 = max(0, math.floor(min(ty[[a, b, c]]))), min(h - 1, math.ceil(max(ty[[a, b, c]])))
        if x1 < x0 or y1 < y0:
            continue
        gy, gx = np.mgrid[y0:y1 + 1, x0:x1 + 1]
        den = (ty[b] - ty[c]) * (tx[a] - tx[c]) + (tx[c] - tx[b]) * (ty[a] - ty[c])
        if abs(den) < 1e-12:
            continue
        la = ((ty[b] - ty[c]) * (gx - tx[c]) + (tx[c] - tx[b]) * (gy - ty[c])) / den
        lb = ((ty[c] - ty[a]) * (gx - tx[c]) + (tx[a] - tx[c]) * (gy - ty[c])) / den
        lc = 1 - la - lb
        inside = (la >= -1e-6) & (lb >= -1e-6) & (lc >= -1e-6)
        if not inside.any():
            continue
        bc = np.stack([la, lb, lc], -1)[inside]
        P[gy[inside], gx[inside]] = bc @ pos[[a, b, c]]
        N[gy[inside], gx[inside]] = bc @ nrm[[a, b, c]]
        hit[gy[inside], gx[inside]] = True
    N /= np.maximum(np.linalg.norm(N, axis=-1, keepdims=True), 1e-9)
    return P, N, hit


def relight_ratio(pos, nrm, uv, idx, W, H, emit, eps):
    """How much to scale a W x H baked map by, texel by texel (H x W): the fabric's light over the
    disc's (RELIGHT), worked out on a coarse grid, spread a few cells past the mesh's islands (so
    mipmaps blend into the same light), and scaled up smoothly to the map."""
    step = RELIGHT['step']
    P, N, hit = texel_surface(pos, nrm, uv, idx, W, H, step)
    ratio = np.ones(hit.shape)
    if hit.any():
        e_fab = irradiance(P[hit], N[hit], emit[0])
        e_disc = irradiance(P[hit], N[hit], emit[1])
        ratio[hit] = np.clip(RELIGHT['gain'] * (e_fab + eps) / (e_disc + eps), 1, RELIGHT['max'])
    # Out from the islands: each empty cell next to filled ones takes their mean, a few rounds over.
    filled = hit.copy()
    for _ in range(4):
        total = np.zeros(ratio.shape)
        count = np.zeros(ratio.shape)
        for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
            total += np.roll(np.where(filled, ratio, 0), (dy, dx), (0, 1))
            count += np.roll(filled, (dy, dx), (0, 1))
        grow = ~filled & (count > 0)
        ratio[grow] = total[grow] / count[grow]
        filled |= grow
    h, w = ratio.shape
    big = Image.fromarray(ratio.astype(np.float32), 'F').resize((w * step, h * step), Image.BILINEAR)
    return np.asarray(big, np.float64)[:H, :W], ratio[hit]


def png(img):
    out = io.BytesIO()
    img.save(out, 'PNG', optimize=True)
    return out.getvalue()


def find_font():
    hits = glob.glob(os.path.join(PROJECT, 'node_modules', '.pnpm', '@fontsource-variable+inter@*', 'node_modules',
                                  '@fontsource-variable', 'inter', 'files', 'inter-latin-wght-normal.woff2'))
    if not hits:
        sys.exit('Inter not found: run pnpm install in the project first.')
    return sorted(hits)[-1]


def label_atlas():
    """The three labels, black on clear, one to a row. Returns the image and, per label, its
    rectangle in the atlas (pixels) and where its baseline and middle are in that rectangle."""
    path = find_font()
    probe = ImageFont.truetype(path, 200)
    probe.set_variation_by_axes([WEIGHT])
    # Size the face so its capital H is CAP tall at PPM.
    h200 = -probe.getbbox('H', anchor='ls')[1]
    size = 200 * CAP * PPM / h200
    font = ImageFont.truetype(path, round(size))
    font.set_variation_by_axes([WEIGHT])

    W, H = ATLAS
    atlas = Image.new('L', ATLAS, 0)
    draw = ImageDraw.Draw(atlas)
    row_h = H // len(LABELS)
    rects = []
    for i, (text, _) in enumerate(LABELS):
        l, t, r, b = font.getbbox(text, anchor='ls')     # ink box, from the baseline's left end
        w, h = r - l + 2 * PAD, b - t + 2 * PAD
        if w > W or h > row_h:
            sys.exit(f'"{text}" ({w} x {h} px) does not fit its row of the atlas ({W} x {row_h}).')
        x0, y0 = (W - w) // 2, i * row_h + (row_h - h) // 2
        bx, by = x0 + PAD - l, y0 + PAD - t                  # the baseline's left end in the atlas
        draw.text((bx, by), text, font=font, fill=255, anchor='ls')
        rects.append({'x0': x0, 'y0': y0, 'w': w, 'h': h, 'baseline': by - y0, 'mid': (bx + (l + r) / 2) - x0})
    rgba = Image.merge('RGBA', [Image.new('L', ATLAS, 0)] * 3 + [atlas])
    return rgba, rects


def label_mesh(rects):
    """Three quads on the panel, facing the room (+z), with their atlas UVs (glTF: v down)."""
    W, H = ATLAS
    pos, uv, idx = [], [], []
    for (text, cx), r in zip(LABELS, rects):
        left = cx - r['mid'] / PPM
        right = left + r['w'] / PPM
        top = BASELINE + r['baseline'] / PPM
        bottom = top - r['h'] / PPM
        z = PANEL_Z + LIFT
        n = len(pos)
        pos += [(left, bottom, z), (right, bottom, z), (right, top, z), (left, top, z)]
        u0, u1 = r['x0'] / W, (r['x0'] + r['w']) / W
        v0, v1 = r['y0'] / H, (r['y0'] + r['h']) / H
        uv += [(u0, v1), (u1, v1), (u1, v0), (u0, v0)]
        idx += [n, n + 1, n + 2, n, n + 2, n + 3]
    return (np.array(pos, np.float32), np.array([(0, 0, 1)] * len(pos), np.float32),
            np.array(uv, np.float32), np.array(idx, np.uint16))


def main():
    raw = open(SOURCE, 'rb').read()
    json_len = struct.unpack('<I', raw[12:16])[0]
    j = json.loads(raw[20:20 + json_len])
    bin_start = 20 + json_len + 8
    blob = raw[bin_start:]

    def view_bytes(i):
        bv = j['bufferViews'][i]
        o = bv.get('byteOffset', 0)
        return blob[o:o + bv['byteLength']]

    # Data for each kept piece, rebuilt into one new buffer at the end.
    new_views = []                                   # bytes per new buffer view, with its target

    def add_view(data, target=None):
        new_views.append((data, target))
        return len(new_views) - 1

    node_by_name = {n.get('name'): n for n in j['nodes']}
    mat_of = lambda name: j['materials'][j['meshes'][node_by_name[name]['mesh']]['primitives'][0]['material']]

    # The maps the bake changes, each read once: image index -> [pixels (H x W x C floats), mode].
    maps = {}

    def pixels(name, key):
        img_i = j['textures'][mat_of(name)[key]['index']]['source']
        if img_i not in maps:
            img = Image.open(io.BytesIO(view_bytes(j['images'][img_i]['bufferView'])))
            px = np.asarray(img, np.float64)
            maps[img_i] = [(px[:, :, None] if px.ndim == 2 else px).copy(), img.mode]
        return maps[img_i][0]

    def read_accessor(i):
        a = j['accessors'][i]
        bv = j['bufferViews'][a['bufferView']]
        k = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}[a['type']]
        dt = {5126: np.float32, 5125: np.uint32, 5123: np.uint16}[a['componentType']]
        size = np.dtype(dt).itemsize
        stride = bv.get('byteStride', k * size)
        data = view_bytes(a['bufferView'])[a.get('byteOffset', 0):]
        rows = [np.frombuffer(data[r * stride:r * stride + k * size], dt) for r in range(a['count'])]
        return np.array(rows, np.float64 if dt == np.float32 else np.int64).reshape(a['count'], k)

    # 1. Repaint the frames' shadows into the walls' maps.
    for sh in FRAME_SHADOWS:
        for key in ('emissiveTexture', 'occlusionTexture'):
            px = pixels(sh['mesh'], key)
            repaint(px, sh['along'], sh['span'], sh.get('u', (0, 1)), across=sh.get('across'))
            print(f'  repainted {sh["mesh"]} {key}: {px.shape[1]} x {px.shape[0]}')

    # 6. Relight the room for the stretch fabric ceiling.
    emit = emitters()
    eps = RELIGHT['eps'] * irradiance(np.zeros((1, 3)), np.array([[0.0, 1.0, 0.0]]), emit[1])[0]
    for name in RELIT:
        pr = j['meshes'][node_by_name[name]['mesh']]['primitives'][0]
        tc = mat_of(name)['emissiveTexture'].get('texCoord', 0)
        px = pixels(name, 'emissiveTexture')
        ratio, cells = relight_ratio(read_accessor(pr['attributes']['POSITION']), read_accessor(pr['attributes']['NORMAL']),
                                     read_accessor(pr['attributes'][f'TEXCOORD_{tc}']), read_accessor(pr['indices']).ravel(),
                                     px.shape[1], px.shape[0], emit, eps)
        px[:, :, :3] = to_srgb(to_linear(px[:, :, :3]) * ratio[:, :, None])
        print(f'  relit {name}: x{cells.min():.2f} to x{cells.max():.2f} (median x{np.median(cells):.2f})')

    # 5. The front panel as it is before the labels' lights, for the floors; 4. the labels' lights.
    front_px = pixels('Red_Front_Panel', 'emissiveTexture')
    front_mode = maps[j['textures'][mat_of('Red_Front_Panel')['emissiveTexture']['index']]['source']][1]
    plain_front = png(Image.fromarray(np.clip(np.rint(front_px), 0, 255).astype(np.uint8), front_mode))
    wash(front_px)
    print(f'  lit the labels: {WASH}')

    image_bytes = {}                                 # image index -> new PNG bytes
    for img_i, (px, mode) in maps.items():
        out = np.clip(np.rint(px), 0, 255).astype(np.uint8)
        image_bytes[img_i] = png(Image.fromarray(out[:, :, 0] if mode == 'L' else out, mode))

    # 2. Drop the screens and the kiosk.
    keep_nodes = [i for i, n in enumerate(j['nodes']) if not DROP(n.get('name', ''))]
    print(f'  dropped {len(j["nodes"]) - len(keep_nodes)} nodes: the model\'s screens, frames and kiosk')

    # 3. The labels: a new image, texture, material, mesh and node.
    atlas, rects = label_atlas()
    atlas.save(PREVIEW)
    pos, nrm, uv, idx = label_mesh(rects)

    # ---- rebuild: walk what the kept nodes use and renumber it all ----
    nodes, meshes, materials, textures, images, accessors = [], [], [], [], [], []
    mesh_map, mat_map, tex_map, img_map, acc_map = {}, {}, {}, {}, {}

    def keep_image(i):
        if i not in img_map:
            im = dict(j['images'][i])
            data = image_bytes.get(i, view_bytes(im['bufferView']))
            im['bufferView'] = add_view(data)
            img_map[i] = len(images)
            images.append(im)
        return img_map[i]

    def keep_texture(i):
        if i not in tex_map:
            t = dict(j['textures'][i])
            t['source'] = keep_image(t['source'])
            tex_map[i] = len(textures)
            textures.append(t)
        return tex_map[i]

    def keep_material(i):
        if i not in mat_map:
            m = json.loads(json.dumps(j['materials'][i]))
            for holder in (m, m.get('pbrMetallicRoughness', {})):
                for k, v in holder.items():
                    if isinstance(v, dict) and 'index' in v and k.endswith('Texture'):
                        v['index'] = keep_texture(v['index'])
            mat_map[i] = len(materials)
            materials.append(m)
        return mat_map[i]

    def keep_accessor(i):
        if i not in acc_map:
            a = dict(j['accessors'][i])
            bv = j['bufferViews'][a['bufferView']]
            # Its view's bytes, copied whole (the accessor's byteOffset into it still holds).
            new_views.append((view_bytes(a['bufferView']), bv.get('target'), bv.get('byteStride')))
            a['bufferView'] = len(new_views) - 1
            acc_map[i] = len(accessors)
            accessors.append(a)
        return acc_map[i]

    def keep_mesh(i):
        if i not in mesh_map:
            me = json.loads(json.dumps(j['meshes'][i]))
            for pr in me['primitives']:
                pr['attributes'] = {k: keep_accessor(v) for k, v in pr['attributes'].items()}
                if 'indices' in pr:
                    pr['indices'] = keep_accessor(pr['indices'])
                if 'material' in pr:
                    pr['material'] = keep_material(pr['material'])
            mesh_map[i] = len(meshes)
            meshes.append(me)
        return mesh_map[i]

    node_map = {}
    for i in keep_nodes:
        n = dict(j['nodes'][i])
        if 'mesh' in n:
            n['mesh'] = keep_mesh(n['mesh'])
        if 'children' in n:
            n['children'] = [c for c in n['children'] if c in keep_nodes]
        node_map[i] = len(nodes)
        nodes.append(n)
    for n in nodes:
        if 'children' in n:
            n['children'] = [node_map[c] for c in n['children']]

    # The labels' pieces.
    def new_accessor(arr, kind, target):
        comp = {np.dtype(np.float32): 5126, np.dtype(np.uint16): 5123}[arr.dtype]
        a = {'bufferView': add_view(arr.tobytes(), target), 'componentType': comp, 'count': len(arr), 'type': kind}
        if kind == 'VEC3' and target == 34962:
            a['min'] = arr.min(0).tolist()
            a['max'] = arr.max(0).tolist()
        accessors.append(a)
        return len(accessors) - 1

    # 5. The front panel unlit by the labels' lights, for the rooms that don't show the labels (the
    # floors): a second node on the same geometry, with a copy of its material on the plain map.
    front = node_by_name['Red_Front_Panel']
    front_mat = j['meshes'][front['mesh']]['primitives'][0]['material']
    src_tex = j['textures'][j['materials'][front_mat]['emissiveTexture']['index']]
    images.append({'name': '09_Red_Front_Panel_baked_plain.png', 'mimeType': 'image/png', 'bufferView': add_view(plain_front)})
    textures.append({'source': len(images) - 1, 'sampler': src_tex['sampler']})
    plain_mat = json.loads(json.dumps(materials[mat_map[front_mat]]))
    plain_mat['name'] = 'red_metal / Red_Front_Panel_Plain'
    plain_mat['emissiveTexture'] = {**plain_mat['emissiveTexture'], 'index': len(textures) - 1}
    materials.append(plain_mat)
    plain_mesh = json.loads(json.dumps(meshes[mesh_map[front['mesh']]]))
    plain_mesh['name'] = 'Red_Front_Panel_Plain'
    for pr in plain_mesh['primitives']:
        pr['material'] = len(materials) - 1
    meshes.append(plain_mesh)
    nodes.append({'name': 'Red_Front_Panel_Plain', 'mesh': len(meshes) - 1})
    plain_node = len(nodes) - 1

    images.append({'name': 'Wall_Labels.png', 'mimeType': 'image/png', 'bufferView': add_view(png(atlas))})
    samplers = j.get('samplers', [])
    samplers.append({'magFilter': 9729, 'minFilter': 9987, 'wrapS': 33071, 'wrapT': 33071})
    textures.append({'source': len(images) - 1, 'sampler': len(samplers) - 1})
    materials.append({
        'name': 'Wall_Labels', 'alphaMode': 'BLEND',
        'pbrMetallicRoughness': {'baseColorFactor': [0, 0, 0, 1], 'baseColorTexture': {'index': len(textures) - 1},
                                 'metallicFactor': 0, 'roughnessFactor': 1},
        'extensions': {'KHR_materials_unlit': {}},
    })
    meshes.append({'name': 'Wall_Labels', 'primitives': [{
        'attributes': {
            'POSITION': new_accessor(pos, 'VEC3', 34962),
            'NORMAL': new_accessor(nrm, 'VEC3', 34962),
            'TEXCOORD_0': new_accessor(uv, 'VEC2', 34962),
        },
        'indices': new_accessor(idx, 'SCALAR', 34963),
        'material': len(materials) - 1,
    }]})
    nodes.append({'name': 'Wall_Labels', 'mesh': len(meshes) - 1, 'extras': {'labels': [t for t, _ in LABELS]}})

    # Buffer views, each 4-byte aligned in the one buffer.
    out_bin = bytearray()
    views = []
    for entry in new_views:
        data, target = entry[0], entry[1]
        while len(out_bin) % 4:
            out_bin.append(0)
        v = {'buffer': 0, 'byteOffset': len(out_bin), 'byteLength': len(data)}
        if target:
            v['target'] = target
        if len(entry) > 2 and entry[2]:
            v['byteStride'] = entry[2]
        views.append(v)
        out_bin += data
    while len(out_bin) % 4:
        out_bin.append(0)

    scene = dict(j['scenes'][j.get('scene', 0)])
    scene['nodes'] = [node_map[i] for i in scene['nodes'] if i in node_map] + [plain_node, len(nodes) - 1]
    out = {
        'asset': {**j['asset'], 'generator': j['asset'].get('generator', '') + ' · baked for the Nex Zone (tools/room-50x30)'},
        'extensionsUsed': sorted(set(j.get('extensionsUsed', [])) | {'KHR_materials_unlit'}),
        'scene': 0, 'scenes': [scene],
        'nodes': nodes, 'meshes': meshes, 'materials': materials, 'textures': textures, 'images': images,
        'samplers': samplers, 'accessors': accessors, 'bufferViews': views,
        'buffers': [{'byteLength': len(out_bin)}],
    }
    for k in ('cameras', 'extras'):
        if k in j:
            out[k] = j[k]

    js = json.dumps(out, separators=(',', ':')).encode()
    js += b' ' * ((4 - len(js) % 4) % 4)
    total = 12 + 8 + len(js) + 8 + len(out_bin)
    with open(OUT, 'wb') as f:
        f.write(struct.pack('<III', 0x46546C67, 2, total))
        f.write(struct.pack('<II', len(js), 0x4E4F534A) + js)
        f.write(struct.pack('<II', len(out_bin), 0x004E4942) + bytes(out_bin))
    print(f'  labels: {", ".join(t for t, _ in LABELS)} · capitals {CAP} m, baseline {BASELINE:.3f} m')
    print(f'wrote {os.path.relpath(OUT, PROJECT)}: {total / 1e6:.2f} MB (source {len(raw) / 1e6:.2f} MB), '
          f'{len(nodes)} nodes, {len(images)} images')


if __name__ == '__main__':
    main()
