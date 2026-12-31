"""Pack the leafless renders (tree.py --bare) to the same places as the leafy ones.

    python3 scripts/park/pack_bare.py <rawdir> <src/park/atlas.json>

bare.png           sun and sky on the boughs
bare-alpha.png     where there is bough
bare-shade.png     sun kept off the ground

The crops come from atlas.json, which pack.py wrote, so one set of rectangles
serves both and a tree can put its leaves on without moving. Run pack.py first.
"""
import json, os, sys
import numpy as np
from PIL import Image

raw, meta = sys.argv[1:3]
atlas = json.load(open(meta))
PPM, (W, H) = atlas['ppm'], atlas['sheet']
LIGHT_TOP = .64   # as in pack.py: the shader undoes both the same way


def rd16(p):
    import bpy
    im = bpy.data.images.load(os.path.abspath(p)); im.colorspace_settings.name = 'Non-Color'
    w, h = im.size; a = np.empty(w * h * 4, np.float32); im.pixels.foreach_get(a)
    bpy.data.images.remove(im); return a.reshape(h, w, 4)[::-1].copy()


def resize(a, w, h): return np.asarray(Image.fromarray(a.astype(np.float32)).resize((w, h), Image.LANCZOS))


def spread(v, alpha, steps=5):
    """push light out past the edge of a twig so filtering never pulls in black."""
    m = (alpha > .3).astype(np.float32); v = v * m
    for _ in range(steps):
        acc, cnt = np.zeros_like(v), np.zeros_like(m)
        for d in ((0, 1), (0, -1), (1, 0), (-1, 0), (1, 1), (-1, -1), (1, -1), (-1, 1)):
            acc += np.roll(v * m, d, (0, 1)); cnt += np.roll(m, d, (0, 1))
        grow = (m == 0) & (cnt > 0); v[grow] = acc[grow] / cnt[grow]; m[grow] = 1
    return np.where(m > 0, v, .05)


def cut(a, x0, y0, w, h):
    """the same window, though it can run past a render that stops at the twigs"""
    out = np.zeros((h, w), np.float32); H_, W_ = a.shape
    xs, ys = max(0, -x0), max(0, -y0); xe, ye = min(w, W_ - x0), min(h, H_ - y0)
    out[ys:ye, xs:xe] = a[y0 + ys:y0 + ye, x0 + xs:x0 + xe]; return out


# the shade sheet's size is not written down, only the fractions of it each tree takes
q = PPM / 2
sw = round(np.median([t['shade'][2] * q / t['shadeUv'][2] for t in atlas['trees'].values()]))
sh = round(np.median([t['shade'][3] * q / t['shadeUv'][3] for t in atlas['trees'].values()]))
L, A, S = np.full((H, W), .22), np.zeros((H, W)), np.zeros((sh, sw))
for name, t in atlas['trees'].items():
    frame, size, cx, cy, _, _ = map(float, open(f'{raw}/{name}-bare.txt').read().split())
    li, dark = rd16(f'{raw}/{name}-bare-light.png'), rd16(f'{raw}/{name}-bare-shade.png')
    px = int(round(frame * PPM)); a = np.clip(resize(li[..., 3], px, px), 0, 1)
    lt = np.clip(resize(spread(li[..., 0], li[..., 3]), px, px) / LIGHT_TOP, 0, 1) ** .5
    x, y, w, h = t['uv'][0] * W, t['uv'][1] * H, t['uv'][2] * W, t['uv'][3] * H
    x, y, w, h = (int(round(v)) for v in (x, y, w, h))
    x0, y0 = int(round((t['crown'][0] + frame / 2) * PPM)), int(round((t['crown'][1] + frame / 2) * PPM))
    L[y:y + h, x:x + w], A[y:y + h, x:x + w] = cut(lt, x0, y0, w, h), cut(a, x0, y0, w, h)
    spx = int(round(size * q)); s = 1 - np.clip(resize(dark[..., 0], spx, spx) / np.percentile(dark[..., 0], 99.5), 0, 1)
    x, y, w, h = (int(round(v)) for v in (t['shadeUv'][0] * sw, t['shadeUv'][1] * sh, t['shadeUv'][2] * sw, t['shadeUv'][3] * sh))
    x0, y0 = int(round((t['shade'][0] + size / 2 - cx) * q)), int(round((t['shade'][1] + size / 2 + cy) * q))
    S[y:y + h, x:x + w] = cut(s, x0, y0, w, h)

u8 = lambda a: (np.clip(a, 0, 1) * 255 + .5).astype(np.uint8)
tmp = f'{raw}/pack'; os.makedirs(tmp, exist_ok=True)
Image.fromarray(u8(A)).save(f'{tmp}/bare-alpha.png'); Image.fromarray(u8(S)).save(f'{tmp}/bare-shade.png')
# light barely changes along a bough, so half the size loses nothing
Image.fromarray(u8(L)).resize((W // 2, H // 2), Image.BOX).save(f'{tmp}/bare.png')
print(W, H, sw, sh, 'light up to', round(float((L * (A > .5)).max()), 2))
