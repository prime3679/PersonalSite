"""Pack the renders into what the site ships.

    python3 scripts/park/pack.py <rawdir> <public/park> <src/park/atlas.json> [px_per_m]

light.avif         sun and sky on the leaves
alpha.avif         where there is canopy
leaves.avif        one number per leaf
shade.avif         sun kept off the ground

People are not here: src/park/figure.ts draws them from scratch.

Every file is opaque on purpose. Some browsers premultiply on decode, and data
stored under a transparent pixel does not survive that.
"""
import sys, json, os
import numpy as np
from PIL import Image
from scipy import ndimage

raw, pub, meta = sys.argv[1:4]
PPM = float(sys.argv[4]) if len(sys.argv) > 4 else 48
TREES = ['plane-1', 'plane-4', 'maple-1', 'maple-3', 'locust-2', 'locust-3', 'cherry-1', 'cherry-2', 'ginkgo-1', 'ginkgo-2']
LIGHT_TOP = .64   # render value that maps to white
os.makedirs(pub, exist_ok=True)


def rd16(p):
    import bpy
    im = bpy.data.images.load(os.path.abspath(p)); im.colorspace_settings.name = 'Non-Color'
    w, h = im.size; a = np.empty(w * h * 4, np.float32); im.pixels.foreach_get(a)
    bpy.data.images.remove(im); return a.reshape(h, w, 4)[::-1].copy()


def resize(a, w, h): return np.asarray(Image.fromarray(a.astype(np.float32)).resize((w, h), Image.LANCZOS))


def spread(rgb, alpha, steps=6):
    """push colour out past the edge so filtering never pulls in black."""
    v, m = rgb * (alpha > .3), (alpha > .3).astype(np.float32)
    for _ in range(steps):
        acc = np.zeros_like(v); cnt = np.zeros_like(m)
        for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0), (1, 1), (-1, -1), (1, -1), (-1, 1)):
            acc += np.roll(v * m, (dy, dx), (0, 1)); cnt += np.roll(m, (dy, dx), (0, 1))
        grow = (m == 0) & (cnt > 0); v[grow] = acc[grow] / cnt[grow]; m[grow] = 1
    return np.where(m > 0, v, .25)


def shelves(sizes, width):
    pos, x, y, row = {}, 0, 0, 0
    for k, (w, h) in sorted(sizes.items(), key=lambda kv: -kv[1][1]):
        if x + w > width: x, y, row = 0, y + row, 0
        pos[k] = (x, y); x += w; row = max(row, h)
    return pos, y + row


out = {'ppm': PPM, 'trees': {}}
crowns, shades = {}, {}
for n in TREES:
    frame, size, cx, cy, R, tall = map(float, open(f'{raw}/{n}.txt').read().split())
    li, idv, sh = rd16(f'{raw}/{n}-light.png'), rd16(f'{raw}/{n}-leaf.png'), rd16(f'{raw}/{n}-shade.png')
    px = int(round(frame * PPM)); a = np.clip(resize(li[..., 3], px, px), 0, 1)
    # a spray with no branch under it looks like a mistake from up here
    near = ndimage.binary_dilation(a > .12, iterations=3); lab, _ = ndimage.label(near)
    main = np.argmax(np.bincount(lab.ravel())[1:]) + 1; a = np.where(lab == main, a, 0)
    lt = np.clip(resize(spread(li[..., 0], li[..., 3]), px, px) / LIGHT_TOP, 0, 1) ** (1 / 2.0)
    ident = np.clip(resize(spread(idv[..., 0], idv[..., 3]), px, px), 0, 1)
    ys, xs = np.where(a > .02); y0, y1, x0, x1 = max(0, ys.min() - 2), min(px, ys.max() + 3), max(0, xs.min() - 2), min(px, xs.max() + 3)
    crowns[n] = (lt[y0:y1, x0:x1], ident[y0:y1, x0:x1], a[y0:y1, x0:x1])
    # metres from the trunk to the sprite's top left corner, y pointing down
    tm = dict(R=R, tall=tall, crown=[x0 / PPM - frame / 2, y0 / PPM - frame / 2, (x1 - x0) / PPM, (y1 - y0) / PPM])
    spx = int(round(size * PPM / 2)); s = 1 - np.clip(resize(sh[..., 0], spx, spx) / np.percentile(sh[..., 0], 99.5), 0, 1)
    ys, xs = np.where(s > .03); y0, y1, x0, x1 = max(0, ys.min() - 2), min(spx, ys.max() + 3), max(0, xs.min() - 2), min(spx, xs.max() + 3)
    shades[n] = s[y0:y1, x0:x1]; q = PPM / 2
    tm['shade'] = [x0 / q - size / 2 + cx, y0 / q - size / 2 - cy, (x1 - x0) / q, (y1 - y0) / q]
    out['trees'][n] = tm

pad = 4
def sheet(items, width):
    pos, h = shelves({k: (v.shape[1] + pad, v.shape[0] + pad) for k, v in items.items()}, width)
    return pos, width, h
W = int(max(2048, 0) * PPM / 48 // 8 * 8)
pos, w, h = sheet({k: v[0] for k, v in crowns.items()}, W); h = (h + 7) // 8 * 8
L, I, A = np.full((h, w), .3), np.full((h, w), .5), np.zeros((h, w))
for k, (x, y) in pos.items():
    l, i, a = crowns[k]; H, X = l.shape
    L[y:y + H, x:x + X], I[y:y + H, x:x + X], A[y:y + H, x:x + X] = l, i, a
    out['trees'][k]['uv'] = [x / w, y / h, X / w, H / h]
pos, sw, sh_ = sheet(shades, W // 2 // 8 * 8 + 160); sh_ = (sh_ + 7) // 8 * 8
S = np.zeros((sh_, sw))
for k, (x, y) in pos.items():
    s = shades[k]; S[y:y + s.shape[0], x:x + s.shape[1]] = s
    out['trees'][k]['shadeUv'] = [x / sw, y / sh_, s.shape[1] / sw, s.shape[0] / sh_]
u8 = lambda a: (np.clip(a, 0, 1) * 255 + .5).astype(np.uint8)
tmp = f'{raw}/pack'; os.makedirs(tmp, exist_ok=True)
Image.fromarray(u8(L)).save(f'{tmp}/light.png'); Image.fromarray(u8(A)).save(f'{tmp}/alpha.png')
Image.fromarray(u8(I)).save(f'{tmp}/leaves.png'); Image.fromarray(u8(S)).save(f'{tmp}/shade.png')

out['sheet'] = [w, h]
json.dump(out, open(meta, 'w'), separators=(',', ':'))
print(w, h, sw, sh_)
