"""Path-trace one tree from directly above.

    python3 scripts/park/tree.py <species> <seed> <outdir> [--preview] [--bare]

Writes three images per tree, all lit by the same sun so any tree can stand
next to any other:

    <name>-light.png   how much light each leaf sends up (grey, alpha = canopy)
    <name>-leaf.png    one random number per leaf, so leaves can turn one by one
    <name>-shade.png   the sun the tree keeps off the ground

With --bare the leaves are left off and the files are called <name>-bare-*. The
same seed grows the same boughs, so the winter tree stands inside the summer one.

Needs `pip install bpy` (Blender as a module). Nothing here runs at build time;
scripts/park/pack.py turns the output into the files the site ships.
"""
import sys, math, os, zlib
import numpy as np
import bpy

PX_PER_M = 48            # 2x density at the 24 css px per metre the page uses
SUN_ELEV = math.radians(36)
SUN_AZIM = math.radians(128)   # where the light comes from: up and to the left

# half outlines, stalk to tip: along the midrib, out from it. the other half is
# the mirror image, and both are folded up a little along the midrib
OUTLINE = {
    'plane':  [(.10, .30), (.02, .46), (.30, .36), (.44, .60), (.56, .27), (.80, .17)],
    'maple':  [(.08, .26), (.04, .44), (.28, .26), (.46, .56), (.52, .20), (.78, .16)],
    'locust': [(.12, .13), (.40, .19), (.75, .14)],
    'cherry': [(.12, .13), (.38, .25), (.72, .17)],
    'ginkgo': [(.45, .22), (.80, .55), (.98, .30)],
}

SPECIES = {
    # R crown radius, base height of the crown, H its depth, clumps boughs,
    # cr bough radius, sprays per bough, sr spray radius, leaf length,
    # lobes/lob how uneven the outline is, open how much sky shows through
    'plane':  dict(R=5.8, base=3.2, H=6.4, clumps=74, cr=(.7, 1.5),  sprays=26, sr=(.22, .5), leaves=122000, leaf=.185, lobes=6, lob=.20, open=.30, rag=.42),
    'maple':  dict(R=4.5, base=2.4, H=5.8, clumps=64, cr=(.6, 1.2),  sprays=24, sr=(.18, .4), leaves=112000, leaf=.135, lobes=5, lob=.14, open=.16, rag=.34),
    'locust': dict(R=5.2, base=3.0, H=4.6, clumps=70, cr=(.5, 1.1),  sprays=26, sr=(.16, .42), leaves=120000, leaf=.10, lobes=8, lob=.26, open=.62, rag=.6),
    'cherry': dict(R=3.3, base=1.6, H=3.2, clumps=48, cr=(.4, .85),  sprays=22, sr=(.13, .3), leaves=72000, leaf=.105, lobes=6, lob=.22, open=.34, rag=.45),
    'ginkgo': dict(R=3.1, base=2.6, H=7.2, clumps=46, cr=(.4, .85),  sprays=22, sr=(.12, .3), leaves=60000, leaf=.095, lobes=7, lob=.34, open=.42, rag=.55),
}


def crown_radius(theta, lobes, amp, phase, rng_amps):
    r = 1.0
    for k, (a, p) in enumerate(rng_amps):
        r += amp * a * np.cos((2 + k * (lobes - 2) / 3) // 1 * theta + p)
    return r


def build(species, seed):
    s = SPECIES[species]
    # seeded by kind as well, or every first tree would share one outline
    rng = np.random.default_rng([zlib.crc32(species.encode()), seed])
    amps = [(rng.uniform(.2, 1.0) / (1 + .4 * k), rng.uniform(0, 2 * math.pi)) for k in range(5)]

    # clumps sit on a dome, spaced apart so there are real gaps between them
    centers, radii = [], []
    tries = 0
    while len(centers) < s['clumps'] and tries < 60000:
        tries += 1
        u = math.sqrt(rng.random()); th = rng.uniform(0, 2 * math.pi)
        edge = s['R'] * crown_radius(th, s['lobes'], s['lob'], 0, amps)
        cr = rng.uniform(*s['cr']) * (1.0 - .25 * u)
        rad = u * (edge - cr * .7)
        dome = math.sqrt(max(0.0, 1 - (.96 * u) ** 2))
        # most clumps are on the outer shell, some fill underneath
        depth = 1.0 if rng.random() < .72 else rng.uniform(.45, .85)
        z = s['base'] + s['H'] * (.22 + .78 * dome * depth) + rng.normal(0, .28)
        p = np.array([rad * math.cos(th), rad * math.sin(th), z])
        gap = .62 + .5 * s['open']
        if all(np.linalg.norm(p - q) > gap * (cr + r0) for q, r0 in zip(centers, radii)):
            centers.append(p); radii.append(cr)
        elif tries > 30000 and rng.random() < .02:
            centers.append(p); radii.append(cr * .8)
    C = np.array(centers); CR = np.array(radii)

    # each bough carries sprays: small flat fans of leaves, crowded toward its
    # sunny upper side, some reaching past the bough so the outline is ragged
    rag = s.get('rag', .3)
    per = s['sprays']
    w = CR ** 2; w /= w.sum()
    ns = len(C) * per
    bough = rng.choice(len(C), ns, p=w)
    d = rng.normal(size=(ns, 3)); d /= np.linalg.norm(d, axis=1, keepdims=True)
    d[:, 2] = np.where(d[:, 2] < -.2, -d[:, 2], d[:, 2])
    out = C[bough].copy(); out[:, 2] = 0; out /= np.linalg.norm(out, axis=1, keepdims=True) + 1e-6
    d = d + out * .35; d /= np.linalg.norm(d, axis=1, keepdims=True)
    reach = rng.uniform(.55, 1.0, ns) + rag * np.minimum(np.abs(rng.normal(size=ns)), 1.35) * (rng.random(ns) < .5)
    squash = np.array([1.12, 1.12, .62])
    stretch = 1 + .35 * rng.normal(size=(len(C), 3)).clip(-1, 1)
    SP = C[bough] + d * (CR[bough] * reach)[:, None] * squash * stretch[bough]
    SR = rng.uniform(*s['sr'], ns)
    SN = d * .6 + np.array([0, 0, .75]) + rng.normal(size=(ns, 3)) * .25; SN /= np.linalg.norm(SN, axis=1, keepdims=True)

    n = s['leaves']
    pw = SR ** 2; pw /= pw.sum()
    which_s = rng.choice(ns, n, p=pw); which = bough[which_s]
    q = rng.normal(size=(n, 3)); q -= (q * SN[which_s]).sum(1, keepdims=True) * SN[which_s] * .72
    q *= (SR[which_s] * rng.uniform(.25, .75, n) ** .8)[:, None] * .8
    P = SP[which_s] + q
    d = SN[which_s]

    # leaf orientation: roughly facing the sky and out of the clump
    nrm = d * .8 + np.array([0, 0, .35]) + rng.normal(size=(n, 3)) * .38
    nrm /= np.linalg.norm(nrm, axis=1, keepdims=True)
    t = np.cross(nrm, rng.normal(size=(n, 3))); t /= np.linalg.norm(t, axis=1, keepdims=True)
    b = np.cross(nrm, t)
    L = s['leaf'] * rng.uniform(.6, 1.25, n)
    half = np.array(OUTLINE[species]); k = len(half)
    # stalk end, one side, tip, the other side back
    ox = np.concatenate([[0], half[:, 0], [1], half[::-1, 0]]) - .5
    oy = np.concatenate([[0], half[:, 1], [0], -half[::-1, 1]])
    m = len(ox)
    wide_ = rng.uniform(.8, 1.12, n); fold = rng.uniform(.10, .55, n); curl = rng.uniform(-.1, .45, n)
    up = np.abs(oy)[None, :] * fold[:, None] - (ox[None, :] + .1) ** 2 * curl[:, None]
    v = (P[:, None, :] + (L[:, None] * ox[None, :])[..., None] * t[:, None, :]
         + (L[:, None] * oy[None, :] * wide_[:, None])[..., None] * b[:, None, :] + (L[:, None] * up)[..., None] * nrm[:, None, :]).reshape(-1, 3)
    # a fan of triangles each side of the midrib, meeting along it
    tip = k + 1
    left = [(0, i, i + 1) for i in range(1, k + 1)]; right = [(0, i, (i + 1) % m) for i in range(tip, m - 1)] + [(0, m - 1, 0)]
    tris = np.array([t_ for t_ in left + right if len(set(t_)) == 3]); f = len(tris)

    mesh = bpy.data.meshes.new('leaves')
    mesh.vertices.add(n * m); mesh.vertices.foreach_set('co', v.astype(np.float32).ravel())
    tri = (np.arange(n)[:, None, None] * m + tris).reshape(-1)
    mesh.loops.add(n * f * 3); mesh.loops.foreach_set('vertex_index', tri.astype(np.int32))
    mesh.polygons.add(n * f)
    mesh.polygons.foreach_set('loop_start', (np.arange(n * f) * 3).astype(np.int32))
    mesh.update(calc_edges=True)
    # neighbouring leaves share part of their number, so colour turns in patches
    patch = .6 * rng.random(len(C))[which] + .4 * rng.random(ns)[which_s]
    ident = np.clip(.45 * rng.random(n) + .55 * patch, 0, 1)
    tone = np.clip(1 + rng.normal(0, .13, n), .6, 1.4)
    for name, val in (('ident', ident), ('tone', tone)):
        a = mesh.attributes.new(name, 'FLOAT', 'FACE'); a.data.foreach_set('value', np.repeat(val, f).astype(np.float32))
    leaves = bpy.data.objects.new('leaves', mesh); bpy.context.collection.objects.link(leaves)

    # limbs: trunk to every clump through one joint, tapered
    cu = bpy.data.curves.new('limbs', 'CURVE'); cu.dimensions = '3D'; cu.bevel_depth = 1.0; cu.bevel_resolution = 1; cu.resolution_u = 4
    trunk_top = np.array([0, 0, s['base'] + s['H'] * .18])
    def limb(pts, rs):
        sp = cu.splines.new('POLY'); sp.points.add(len(pts) - 1)
        for i, (p, r) in enumerate(zip(pts, rs)):
            sp.points[i].co = (*p, 1); sp.points[i].radius = r
    limb([np.array([0, 0, 0]), trunk_top * [1, 1, .6], trunk_top], [.055 * s['R'], .045 * s['R'], .04 * s['R']])
    joints = [trunk_top + np.array([math.cos(a), math.sin(a), 0]) * s['R'] * .33 + np.array([0, 0, s['H'] * rng.uniform(.12, .32)]) for a in np.linspace(0, 2 * math.pi, 7)[:-1] + rng.uniform(0, 1)]
    for j in joints: limb([trunk_top, (trunk_top + j) / 2 + rng.normal(0, .12, 3), j], [.026 * s['R'], .02 * s['R'], .015 * s['R']])
    # every bough has a stem running out through it, away from its joint
    axis = np.empty_like(C)
    for i, (c, r) in enumerate(zip(C, CR)):
        j = min(joints, key=lambda q: np.linalg.norm(q - c))
        ax = (c - j) / (np.linalg.norm(c - j) + 1e-6) + rng.normal(0, .15, 3); axis[i] = ax / np.linalg.norm(ax)
        limb([j, (j + c) / 2 + rng.normal(0, .18, 3), c - axis[i] * r * .7 - [0, 0, r * .1], c + axis[i] * r * .8], [.011 * s['R'], .007 * s['R'], .0045 * s['R'], .0012 * s['R']])
    # a twig to every spray that reaches past its bough, so nothing floats. twigs
    # leave the stem one after another, leaning forward, never all from one point
    for i in np.flatnonzero(reach > .92):
        c, ax, r = C[bough[i]], axis[bough[i]], CR[bough[i]]
        to = SP[i] - SN[i] * .05 - c
        along = to @ ax; aside = np.linalg.norm(to - ax * along)
        start = c + ax * np.clip(along - aside * rng.uniform(.6, 1.3), -.75 * r, .7 * r)
        end = c + to
        limb([start, start + (end - start) * .5 + ax * aside * .12 + rng.normal(0, .035, 3), end], [.0024 * s['R'], .0016 * s['R'], .0007 * s['R']])
    limbs = bpy.data.objects.new('limbs', cu); bpy.context.collection.objects.link(limbs)
    return leaves, limbs, s


def nodes(mat):
    mat.use_nodes = True
    nt = mat.node_tree; nt.nodes.clear()
    return nt, nt.nodes.new('ShaderNodeOutputMaterial')


def leaf_material():
    m = bpy.data.materials.new('leaf'); nt, out = nodes(m)
    tone = nt.nodes.new('ShaderNodeAttribute'); tone.attribute_name = 'tone'
    def scaled(v):
        mul = nt.nodes.new('ShaderNodeMath'); mul.operation = 'MULTIPLY'; mul.inputs[1].default_value = v
        nt.links.new(tone.outputs['Fac'], mul.inputs[0]); return mul.outputs[0]
    diff = nt.nodes.new('ShaderNodeBsdfDiffuse'); nt.links.new(scaled(.46), diff.inputs['Color'])
    tran = nt.nodes.new('ShaderNodeBsdfTranslucent'); nt.links.new(scaled(.48), tran.inputs['Color'])
    gls = nt.nodes.new('ShaderNodeBsdfGlossy'); gls.inputs['Roughness'].default_value = .42
    a = nt.nodes.new('ShaderNodeMixShader'); a.inputs[0].default_value = .48
    nt.links.new(diff.outputs[0], a.inputs[1]); nt.links.new(tran.outputs[0], a.inputs[2])
    b = nt.nodes.new('ShaderNodeMixShader'); b.inputs[0].default_value = .05
    nt.links.new(a.outputs[0], b.inputs[1]); nt.links.new(gls.outputs[0], b.inputs[2])
    nt.links.new(b.outputs[0], out.inputs[0]); return m


def flat_material(name, value=None, attr=None):
    m = bpy.data.materials.new(name); nt, out = nodes(m)
    e = nt.nodes.new('ShaderNodeEmission')
    if attr:
        a = nt.nodes.new('ShaderNodeAttribute'); a.attribute_name = attr; nt.links.new(a.outputs['Fac'], e.inputs['Color'])
    else: e.inputs['Color'].default_value = (value, value, value, 1)
    nt.links.new(e.outputs[0], out.inputs[0]); return m


def diffuse_material(name, v):
    m = bpy.data.materials.new(name); nt, out = nodes(m)
    d = nt.nodes.new('ShaderNodeBsdfDiffuse'); d.inputs['Color'].default_value = (v, v, v, 1)
    nt.links.new(d.outputs[0], out.inputs[0]); return m


def scene(size_m, px, center=(0, 0), sky=.0):
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'
    sc.cycles.use_denoising = False; sc.cycles.max_bounces = 8; sc.cycles.transparent_max_bounces = 8
    sc.cycles.pixel_filter_type = 'BLACKMAN_HARRIS'; sc.cycles.filter_width = 1.35
    sc.render.film_transparent = True
    sc.render.resolution_x = sc.render.resolution_y = px; sc.render.resolution_percentage = 100
    sc.render.image_settings.file_format = 'PNG'; sc.render.image_settings.color_mode = 'RGBA'; sc.render.image_settings.color_depth = '16'
    sc.view_settings.view_transform = 'Raw'
    cam = bpy.data.cameras.new('cam'); cam.type = 'ORTHO'; cam.ortho_scale = size_m; cam.clip_end = 200
    co = bpy.data.objects.new('cam', cam); co.location = (center[0], center[1], 60); bpy.context.collection.objects.link(co); sc.camera = co
    w = bpy.data.worlds.new('w'); w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (sky, sky, sky, 1); sc.world = w
    return sc, co


def sun(strength=4.2, softness=1.3):
    l = bpy.data.lights.new('sun', 'SUN'); l.energy = strength; l.angle = math.radians(softness)
    o = bpy.data.objects.new('sun', l); o.rotation_euler = (math.pi / 2 - SUN_ELEV, 0, SUN_AZIM - math.pi / 2 + math.pi)
    # a sun points down its own -z; this turns it to come from SUN_AZIM
    from mathutils import Vector
    to = Vector((-math.cos(SUN_AZIM) * math.cos(SUN_ELEV), -math.sin(SUN_AZIM) * math.cos(SUN_ELEV), -math.sin(SUN_ELEV)))
    o.rotation_mode = 'QUATERNION'; o.rotation_quaternion = to.to_track_quat('-Z', 'Y')
    bpy.context.collection.objects.link(o); return o


def render(path, spp):
    sc = bpy.context.scene; sc.cycles.samples = spp; sc.cycles.use_adaptive_sampling = False
    sc.render.filepath = path; bpy.ops.render.render(write_still=True)


def main():
    species, seed, out = sys.argv[1], int(sys.argv[2]), sys.argv[3]
    preview = '--preview' in sys.argv
    bare = '--bare' in sys.argv
    q = .5 if preview else 1.0
    bpy.ops.wm.read_factory_settings(use_empty=True)
    leaves, limbs, s = build(species, seed)
    name = f'{species}-{seed}' + ('-bare' if bare else '')
    leaves.hide_render = bare
    os.makedirs(out, exist_ok=True)
    frame = 2 * (s['R'] * (1 + s['lob'] * 1.6) + .7)
    sc, cam = scene(frame, int(round(frame * PX_PER_M * q)), sky=.46)
    s1 = sun()
    leaves.data.materials.append(leaf_material()); limbs.data.materials.append(diffuse_material('bark', .16))
    # a dim lawn below, so light bounces up into the crown the way it does
    bpy.ops.mesh.primitive_plane_add(size=80); ground = bpy.context.object
    ground.data.materials.append(diffuse_material('ground', .18)); ground.visible_camera = False
    render(f'{out}/{name}-light.png', 40 if preview else 220)

    # one number per leaf
    sc.world.node_tree.nodes['Background'].inputs[1].default_value = 0; s1.hide_render = True; ground.hide_render = True
    leaves.data.materials[0] = flat_material('id', attr='ident'); limbs.data.materials[0] = flat_material('idb', value=0.0)
    render(f'{out}/{name}-leaf.png', 16 if preview else 48)

    # the shadow, on a white floor, sun only
    s1.hide_render = False; ground.hide_render = False; ground.visible_camera = True
    leaves.visible_camera = limbs.visible_camera = False
    sc.cycles.max_bounces = 2
    tall = s['base'] + s['H'] + 1.0; run = tall / math.tan(SUN_ELEV)
    size = frame + run
    cx, cy = -math.cos(SUN_AZIM) * run / 2, -math.sin(SUN_AZIM) * run / 2
    cam.location = (cx, cy, 60); cam.data.ortho_scale = size
    leaves.data.materials[0] = diffuse_material('l2', .0); limbs.data.materials[0] = diffuse_material('l3', .0)
    ground.data.materials[0] = diffuse_material('white', 1.0)
    sc.render.resolution_x = sc.render.resolution_y = int(round(size * PX_PER_M * .5 * q))
    render(f'{out}/{name}-shade.png', 32 if preview else 96)
    with open(f'{out}/{name}.txt', 'w') as f: f.write(f'{frame} {size} {cx} {cy} {s["R"]} {tall}\n')


main()
