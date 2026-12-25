"""Builds the diner in Blender and renders the layers the game puts together.
usage: scene.py <layer> <out.png> <pixels per unit> <samples>
layers: all, room, things, hand:L-press, shadow:L-press (L or R, press or hover), coin:<skin>, icon, icon:<1 to 4>, reward:<coin-gold, table-mint, board-paper and so on>,
        stage (behind the purse), purse:<0 shut to 1 open>, purseshadow:<same>,
        play:<things, bars, rail, napkin, card, floor, table or coin-gold and so on>, playshadow:<same> for the game itself
ZOOM=x,y,z,reach looks closely at one spot of the table.
Table units as in js/room.js: x along the table, y towards the player, z up; 100 units = 1 Blender unit.
"""
import sys, math, random, os
import bpy, bmesh
import numpy as np
from mathutils import Matrix, Vector, noise

layer, out, ppu, samples = sys.argv[1], sys.argv[2], float(sys.argv[3]), int(sys.argv[4])
T = os.path.dirname(os.path.abspath(__file__)) + '/tex/'
W, H, BACK, FRONT, FLOOR, WALL = 620, 230, -120, 130, -230, -330
TURN = 0.4
P = lambda x, y, z=0: Vector((x / 100, -y / 100, z / 100))
rnd = random.Random(5)

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
col = sc.collection


# ---- helpers
def mat(name, color=(1, 1, 1), rough=.5, metal=0, coat=0, trans=0, ior=1.45, sss=0, emit=None, strength=1, image=None, bump=None, vcol=False, sssr=(1, .35, .2), sssc=.1):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    n, l = m.node_tree.nodes, m.node_tree.links
    b = next(x for x in n if x.type == 'BSDF_PRINCIPLED')
    if isinstance(color, str):
        c = [int(color[i:i + 2], 16) / 255 for i in (1, 3, 5)]
        color = [v / 12.92 if v <= .04045 else ((v + .055) / 1.055) ** 2.4 for v in c]
    b.inputs['Base Color'].default_value = (*color, 1)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    b.inputs['Coat Weight'].default_value = coat
    b.inputs['Coat Roughness'].default_value = .08
    b.inputs['Transmission Weight'].default_value = trans
    b.inputs['IOR'].default_value = ior
    if sss:
        b.inputs['Subsurface Weight'].default_value = sss
        b.inputs['Subsurface Radius'].default_value = sssr
        b.inputs['Subsurface Scale'].default_value = sssc
    if image:
        t = n.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(T + image, check_existing=True)
        l.new(t.outputs['Color'], b.inputs['Emission Color' if emit == 'image' else 'Base Color'])
        if emit == 'image': b.inputs['Emission Strength'].default_value = strength; b.inputs['Base Color'].default_value = (0, 0, 0, 1)
    if vcol:
        a = n.new('ShaderNodeVertexColor'); a.layer_name = 'Col'; l.new(a.outputs['Color'], b.inputs['Base Color'])
    if emit and emit != 'image':
        b.inputs['Emission Color'].default_value = (*emit, 1); b.inputs['Emission Strength'].default_value = strength
    if bump:
        scale, depth, detail = bump
        c = n.new('ShaderNodeTexCoord'); t = n.new('ShaderNodeTexNoise'); t.inputs['Scale'].default_value = scale; t.inputs['Detail'].default_value = detail
        q = n.new('ShaderNodeBump'); q.inputs['Strength'].default_value = depth; q.inputs['Distance'].default_value = .02
        l.new(c.outputs['Object'], t.inputs['Vector']); l.new(t.outputs[0], q.inputs['Height']); l.new(q.outputs['Normal'], b.inputs['Normal'])
    return m


GROUP = {}


def add(name, mesh, material, group, smooth=True):
    o = bpy.data.objects.new(name, mesh)
    col.objects.link(o)
    if material: mesh.materials.append(material)
    if smooth:
        for p in mesh.polygons: p.use_smooth = True
    GROUP.setdefault(group, []).append(o)
    return o


def mesh_of(verts, faces):
    m = bpy.data.meshes.new('m'); m.from_pydata([tuple(v) for v in verts], [], faces); m.update()
    return m


def box(x0, x1, y0, y1, z0, z1, material, group, bevel=0, seg=4, name='box'):
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1)
    a, b = P(x0, y1, z0), P(x1, y0, z1)
    for v in bm.verts: v.co = Vector([a[i] + (v.co[i] + .5) * (b[i] - a[i]) for i in range(3)])
    if bevel: bmesh.ops.bevel(bm, geom=bm.edges[:] + bm.verts[:], offset=bevel / 100, segments=seg, profile=.5, affect='EDGES')
    m = bpy.data.meshes.new(name); bm.to_mesh(m); bm.free()
    o = add(name, m, material, group)
    if bevel:
        w = o.modifiers.new('n', 'WEIGHTED_NORMAL'); w.keep_sharp = True
    return o


def lathe(x, y, profile, material, group, n=96, z=0, sub=True, name='lathe'):
    """profile: [(radius, height)], from the bottom up."""
    verts, faces = [], []
    for r, h in profile:
        for i in range(n):
            a = 2 * math.pi * i / n; verts.append(P(x + r * math.cos(a), y + r * math.sin(a), z + h))
    for j in range(len(profile) - 1):
        for i in range(n):
            k = (i + 1) % n; faces.append((j * n + i, (j + 1) * n + i, (j + 1) * n + k, j * n + k))
    m = mesh_of(verts, faces); bm = bmesh.new(); bm.from_mesh(m); bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=1e-6); bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:]); bm.to_mesh(m); bm.free()
    o = add(name, m, material, group); m.set_sharp_from_angle(angle=.6); return o


def curve(points, k=6):
    """Catmull-Rom through (r, h) points, for soft lathe profiles."""
    pts = [points[0]] + points + [points[-1]]; res = []
    for i in range(1, len(pts) - 2):
        a, b, c, d = pts[i - 1:i + 3]
        for s in range(k):
            t = s / k
            res.append(tuple(.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t ** 3) for j in (0, 1)))
    return [(max(0, r), h) for r, h in res + [points[-1]]]


def rounded(x0, x1, y0, y1, r, n=14):
    pts = []
    for cx, cy, a0 in ((x1 - r, y1 - r, 0), (x0 + r, y1 - r, 90), (x0 + r, y0 + r, 180), (x1 - r, y0 + r, 270)):
        for i in range(n + 1):
            a = math.radians(a0 + 90 * i / n); pts.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    return pts


def slab(outline, profile, material, group, name='slab'):
    """A flat shape with a moulded edge. profile: [(outset, z)] from the bottom up; closed on top."""
    n = len(outline); verts, faces = [], []
    cx, cy = sum(p[0] for p in outline) / n, sum(p[1] for p in outline) / n
    normals = []
    for i in range(n):
        (ax, ay), (bx, by) = outline[i - 1], outline[(i + 1) % n]
        dx, dy = bx - ax, by - ay; q = math.hypot(dx, dy) or 1; normals.append((dy / q, -dx / q))
    for off, z in profile:
        for (px, py), (nx, ny) in zip(outline, normals): verts.append(P(px + nx * off, py + ny * off, z))
    for j in range(len(profile) - 1):
        for i in range(n):
            k = (i + 1) % n; faces.append((j * n + i, j * n + k, (j + 1) * n + k, (j + 1) * n + i))
    faces.append(tuple((len(profile) - 1) * n + i for i in range(n)))
    m = mesh_of(verts, faces)
    bm = bmesh.new(); bm.from_mesh(m); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(m); bm.free()
    o = add(name, m, material, group)
    m.polygons[len(m.polygons) - 1].use_smooth = False
    return o


def sheet(cx, cy, w, h, angle, z, image, group, bend=0, material=None, tilt=0):
    """A card or a piece of paper with a picture on it, slightly curled."""
    nx, ny = 14, 18; verts, faces, uv = [], [], []
    for j in range(ny + 1):
        for i in range(nx + 1):
            u, v = i / nx, j / ny; a, b = (u - .5) * w, (v - .5) * h
            zz = z + bend * ((2 * u - 1) ** 2 * .6 + (2 * v - 1) ** 2) + tilt * u
            verts.append(P(cx + a * math.cos(angle) - b * math.sin(angle), cy + a * math.sin(angle) + b * math.cos(angle), zz)); uv.append((u, 1 - v))
    for j in range(ny):
        for i in range(nx): k = j * (nx + 1) + i; faces.append((k, k + nx + 1, k + nx + 2, k + 1))
    m = mesh_of(verts, faces); lay = m.uv_layers.new(name='uv')
    for lp in m.loops: lay.data[lp.index].uv = uv[lp.vertex_index]
    o = add('sheet', m, material or mat(image, rough=.35, image=image, coat=.15), group)
    s = o.modifiers.new('s', 'SOLIDIFY'); s.thickness = .009; s.offset = -1
    return o


def tube(points, r, material, group, closed=False):
    c = bpy.data.curves.new('tube', 'CURVE'); c.dimensions = '3D'; c.bevel_depth = r / 100; c.bevel_resolution = 6; c.resolution_u = 12
    s = c.splines.new('NURBS'); s.points.add(len(points) - 1)
    for p, q in zip(s.points, points): p.co = (*P(*q), 1)
    s.use_endpoint_u = not closed; s.use_cyclic_u = closed; s.order_u = 4
    o = bpy.data.objects.new('tube', c); col.objects.link(o); c.materials.append(material); GROUP.setdefault(group, []).append(o)
    return o


chrome = mat('chrome', (.86, .87, .88), .09, 1)
steel = mat('steel', (.8, .81, .82), .22, 1)

# ---- room
def build_room():
    wall = mat('wall', '#14545a', .55, bump=(9, .12, 4))
    box(-1500, 2300, WALL - 40, WALL, FLOOR, 900, wall, 'room')
    # dado: cream gloss tiles with a chrome strip on top
    tile = mat('tile', '#ead9bd', .16, coat=.5)
    grout = mat('grout', '#7a6a58', .9)
    box(-1500, 2300, WALL, WALL + 3, FLOOR, -8, grout, 'room')
    for r in range(6):
        for i in range(-16, 34):
            x = i * 62 + (31 if r % 2 else 0)
            if -140 < x < 760 and r < 5: continue
            box(x + 1.5, x + 60.5, WALL, WALL + 7, FLOOR + 2 + r * 36, FLOOR + 35 + r * 36, tile, 'room', 2, 2)
    box(-1500, 2300, WALL, WALL + 10, -12, 2, chrome, 'room', 3)
    # window
    fx0, fx1, fz0, fz1 = -40, 350, 60, 330
    paint = mat('paint', '#f3e3c8', .3, coat=.3)
    for a in ((fx0 - 16, fx1 + 16, fz1, fz1 + 16), (fx0 - 16, fx1 + 16, fz0 - 16, fz0), (fx0 - 16, fx0, fz0, fz1), (fx1, fx1 + 16, fz0, fz1), (150, 160, fz0, fz1)):
        box(a[0], a[1], WALL - 4, WALL + 12, a[2], a[3], paint, 'room', 3)
    box(fx0 - 26, fx1 + 26, WALL, WALL + 30, fz0 - 24, fz0 - 15, paint, 'room', 3)
    m = mesh_of([P(fx0, WALL + 1, fz0), P(fx1, WALL + 1, fz0), P(fx1, WALL + 1, fz1), P(fx0, WALL + 1, fz1)], [(0, 1, 2, 3)])
    lay = m.uv_layers.new(name='uv')
    for lp, q in zip(m.loops, ((0, 0), (1, 0), (1, 1), (0, 1))): lay.data[lp.index].uv = q
    add('street', m, mat('street', rough=.06, image='street.png', emit='image', strength=1.5, coat=1), 'room', False)
    # neon
    def neon(text, x, z, size, color, strength):
        c = bpy.data.curves.new('neon', 'FONT'); c.body = text; c.font = bpy.data.fonts.load(T + 'shrikhand.ttf', check_existing=True)
        c.size = size / 100; c.fill_mode = 'NONE'; c.bevel_depth = .018; c.bevel_resolution = 4; c.align_x = 'CENTER'
        o = bpy.data.objects.new('neon', c); col.objects.link(o); o.location = P(x, WALL + 16, z); o.rotation_euler = (math.pi / 2, 0, 0)
        c.materials.append(mat('neon' + text, (0, 0, 0), emit=color, strength=strength)); GROUP['room'].append(o)
    neon('Diner', 520, 170, 120, (1, .12, .1), 9)
    tube([(400, WALL + 14, 150), (520, WALL + 14, 128), (640, WALL + 14, 150)], 2.2, mat('neon2', (0, 0, 0), emit=(.1, .9, .8), strength=9), 'room')
    # framed prints
    for x, z, w, h, c1, c2 in ((-190, 130, 100, 130, '#e2a63a', '#7b2a1d'), (740, 150, 110, 140, '#d9604c', '#f5e2c0'), (890, 120, 90, 110, '#3f8f8a', '#f2c25a')):
        box(x, x + w, WALL, WALL + 8, z, z + h, mat('frame', '#2a1a12', .3, coat=.4), 'room', 2)
        box(x + 7, x + w - 7, WALL + 7, WALL + 9, z + 7, z + h - 7, mat('print', c1, .4), 'room')
        d = lathe(0, 0, [(0, 0), (w * .27, 0), (w * .27, 1), (0, 1)], mat('dot', c2, .4), 'room')
        d.data.transform(Matrix.Rotation(math.pi / 2, 4, 'X')); d.location = P(x + w / 2, WALL + 10, z + h / 2)
    # floor
    dark, light, gap = mat('dark', '#3a1216', .14, coat=.3, bump=(3, .05, 3)), mat('light', '#e4d2b4', .14, coat=.3, bump=(3, .05, 3)), mat('gap', '#1a0e0c', .8)
    box(-1500, 2300, WALL, 1700, FLOOR - 12, FLOOR - 1, gap, 'room')
    s = 92
    for i in range(-15, 24):
        for j in range(0, 19):
            box(i * s + .8, (i + 1) * s - .8, WALL + j * s + .8, WALL + (j + 1) * s - .8, FLOOR - 6, FLOOR, dark if (i + j) % 2 else light, 'room', 1, 2)


def build_bench():
    vinyl = mat('vinyl', '#a3120f', .27, coat=.35, bump=(28, .1, 5))
    piping = mat('piping', '#f0dcbc', .35, coat=.3)
    x0, n, w = -120, 17, 52
    for i in range(n): # channel-tufted back
        x = x0 + i * w
        verts, faces = [], []; NA, NZ = 14, 26
        for j in range(NZ + 1):
            v = j / NZ; z = -128 + v * 176
            puff = min(1, (1 - v) / .10) ** .5 if v > .9 else 1
            puff *= min(1, v / .06) ** .5 if v < .06 else 1
            for a in range(NA + 1):
                t = a / NA; bulge = math.sin(math.pi * t) ** .55 * 21 * (.25 + .75 * puff) * (1 + .05 * noise.noise((x * .02, z * .02, t)))
                verts.append(P(x + t * w, WALL + 34 + (1 - v) * 14 + bulge, z))
        for j in range(NZ):
            for a in range(NA): k = j * (NA + 1) + a; faces.append((k, k + NA + 1, k + NA + 2, k + 1))
        add('tuft', mesh_of(verts, faces), vinyl, 'room')
    end = x0 + n * w
    box(x0 - 14, end + 14, WALL, WALL + 38, FLOOR, 46, vinyl, 'room', 8)
    tube([(x0 - 10, WALL + 38, 47), (x0, WALL + 40, 49), (200, WALL + 40, 49), (end, WALL + 40, 49), (end + 10, WALL + 38, 47)], 4.5, piping, 'room')
    for a, b in ((x0, x0 + n * w / 2 - 1), (x0 + n * w / 2 + 1, end)): box(a, b, WALL + 40, WALL + 190, -158, -112, vinyl, 'room', 15, 6)
    box(x0, end, WALL + 40, WALL + 176, FLOOR + 14, -156, mat('plinth', '#2a1210', .4), 'room', 3)
    box(x0, end, WALL + 40, WALL + 182, FLOOR, FLOOR + 16, chrome, 'room', 2)


def build_lamp():
    enamel, inside = mat('enamel', '#b81d18', .16, coat=.8), mat('inside', '#fff3dc', .5, emit=(1, .78, .48), strength=1.6)
    x, y, z = 330, 20, 372
    out = curve([(13, 66), (17, 58), (22, 46), (48, 34), (80, 12), (88, 0)])
    lathe(x, y, out, enamel, 'lamp', z=z); lathe(x, y, [(r - 1.6, h - .8) for r, h in out], inside, 'lamp', z=z)
    lathe(x, y, curve([(88, 0), (89.5, -1), (87, -2)], 3), chrome, 'lamp', z=z)
    lathe(x, y, [(0, 84), (6, 83), (8, 76), (13, 74), (13, 64)], chrome, 'lamp', z=z)
    lathe(x, y, curve([(0, -12), (13, -8), (17, 3), (12, 15), (7, 24)]), mat('bulb', (1, 1, 1), emit=(1, .82, .55), strength=14), 'lamp', z=z + 8)
    tube([(x, y, z + 80), (x, y, z + 300), (x, y, z + 700)], 1.6, mat('cord', '#15110f', .6), 'lamp')


# ---- table
def build_table():
    top = mat('top', (.8, .8, .8), .2, coat=.35)
    o = rounded(-22, W + 22, BACK, H + FRONT, 30)
    prof = [(-30, -26), (4, -26), (7, -24.5)]
    for i in range(4): z = -23 + i * 5.2; prof += [(7.5, z), (9, z + 1.2), (9, z + 3), (7.5, z + 4.2), (6.4, z + 4.7)]
    prof += [(7.5, -2), (7.2, -.6), (5.5, .6), (2.6, 1), (.6, .5), (0, 0)]
    slab(o, prof, steel, 'table', 'edge')
    slab(o, [(-.2, -1), (-.2, .15)], top, 'table', 'top')
    lathe(W / 2, 120, curve([(120, 0), (121, 4), (112, 10), (60, 17), (24, 26), (17, 44)]) + [(17, 200)], chrome, 'table', z=FLOOR)
    for x0 in (0, W - W * .28):
        x1 = x0 + W * .28
        slab(rounded(x0 + 6, x1 - 6, 6, H - 6, 5, 6), [(0, .1), (0, .9), (-.4, 1.2)], mat('paper', (.86, .86, .86), .7), 'mats', 'mat')


def build_things():
    # flat things, rendered with the table so their shadows are right
    g = 'things'
    for x, y, a, z, im in ((W * .405, H + 64, -.42, .8, 'c1'), (W * .47, H + 56, -.13, 1.7, 'c2'), (W * .535, H + 60, .17, 2.6, 'c3')): sheet(x, y, 62, 87, a, z, im + '.png', g, 1.2)
    sheet(W * .30, -72, 62, 87, 1.25, .8, 'back.png', g, 1); sheet(W * .345, -58, 62, 87, .55, 1.8, 'c5.png', g, 1.6)
    sheet(W * .925, -58, 64, 98, -.2, 1, 'bill.png', g, 2.6, mat('bill', rough=.75, image='bill.png'))
    gold = mat('gold', (.86, .55, .16), .22, 1, bump=(60, .08, 2)); copper = mat('copper', (.72, .33, .18), .28, 1, bump=(60, .08, 2)); silver = mat('silverc', (.75, .76, .78), .24, 1, bump=(60, .08, 2))
    for x, y, z, r, m in ((W * .99, 6, 0, 13, copper), (W * .965, -4, 0, 15, silver), (W * .972, -2, 3.4, 13, gold)):
        lathe(x, y, [(0, 0), (r - .6, 0), (r, .6), (r, 2.6), (r - .6, 3.2), (r - 2.2, 3.2), (r - 2.6, 2.6), (0, 2.6)], m, g, z=z)
    # napkin holder
    x, y = W * .5, -92
    box(x, x + 82, y, y + 36, 3, 66, chrome, g, 7, 6); box(x - 5, x + 87, y - 4, y + 40, 0, 5, chrome, g, 2)
    box(x + 11, x + 71, y + 35, y + 38, 12, 57, mat('napkin', '#fbf7ee', .9), g, 1.2)
    for k in range(3): box(x + 15 + k, x + 67 - k, y + 37 + k * 1.2, y + 38.6 + k * 1.2, 14 + k * 2, 50 - k * 5, mat('napkin%d' % k, '#f4efe4', .9), g, .7)
    # sauces
    def sauce(x, y, c, cap):
        lathe(x, y, curve([(0, 0), (15, 0), (18.5, 2), (19, 8), (19, 52), (18, 60), (12.5, 67), (12, 70)]), mat('sauce' + c, c, .32, sss=.25, sssr=(1, .3, .1), sssc=.05, coat=.2), g)
        for i in range(3): lathe(x, y, curve([(13.4, 0), (14, 1.2), (13.4, 2.4)], 4), mat('cap' + cap, cap, .35), g, z=69 + i * 2.6)
        lathe(x, y, curve([(13, 0), (13, 3), (6.5, 7), (4.2, 18), (2.4, 25), (0, 25.5)]), mat('cap' + cap, cap, .35), g, z=77)
    sauce(W * .69, -88, '#b3120e', '#b3120e'); sauce(W * .757, -72, '#e09a12', '#e09a12')
    # glass shakers
    glass = mat('glass', (1, 1, 1), .02, trans=1, ior=1.13, coat=1)
    for x, y, fill in ((W * .668, -34, '#f6f4ee'), (W * .722, -22, '#2c2622')):
        lathe(x, y, curve([(0, 0), (11.5, 0), (13, 1.5), (13, 6), (11, 24), (9.6, 29)]), glass, g, n=10)
        lathe(x, y, [(0, 1.6), (11, 1.6), (10, 17), (0, 18.5)], mat('fill' + fill, fill, .95, bump=(160, .6, 2)), g)
        lathe(x, y, curve([(10.6, 27), (11, 29), (11, 35), (8.5, 40.5), (0, 42)]), chrome, g)
    # coffee
    x, y = W * .125, -62
    china = mat('china', '#f7f1e6', .12, coat=.6, sss=.1, sssc=.03)
    red = mat('band', '#b8201b', .15, coat=.6)
    lathe(x, y, curve([(0, 1), (20, 1), (24, 2), (40, 7), (47, 11), (47.6, 12.2), (46, 12.6), (38, 9), (24, 4.6), (20, 4), (0, 4)]), china, g)
    cup = [(0, 4.4), (14, 4.4), (15, 6), (20, 13), (25.4, 26), (27.6, 40), (28, 43), (27.2, 44), (26, 43), (25.6, 39), (23.4, 26), (17, 13), (0, 9)]
    lathe(x, y, curve(cup), china, g); lathe(x, y, curve([(27.35, 34), (27.9, 36), (28.1, 38)]), red, g); lathe(x, y, curve([(41.5, 8.6), (43.5, 9.8), (45.4, 11.4)]), red, g, z=.5)
    lathe(x, y, [(0, 38), (22, 38), (25.2, 38.4)], mat('coffee', '#2a0f05', .05, coat=1), g)
    tube([(x + 24, y + 6, 36), (x + 36, y + 10, 39), (x + 44, y + 12, 31), (x + 40, y + 11, 20), (x + 28, y + 7, 16), (x + 20, y + 4, 17)], 3.3, china, g)
    # teaspoon on the saucer
    tube([(x - 34, y + 22, 13), (x - 8, y + 36, 12), (x + 14, y + 47, 15), (x + 30, y + 55, 17)], 1.5, chrome, g)
    sp = lathe(0, 0, curve([(0, 0), (6, .8), (8.4, 3), (8, 3.4), (5.6, 1.6), (0, 1)]), chrome, g); sp.scale = (1.35, .9, 1); sp.location = P(x - 40, y + 19, 11); sp.rotation_euler = (0, 0, -.5)
    # cherry milkshake
    x, y = W * .845, -84
    lathe(x, y, curve([(0, 0), (20, 0), (22, 2), (14, 6), (6.5, 11), (7, 16), (15, 24), (20, 42), (25, 78), (27.5, 96), (28.2, 97.5), (26.6, 97.5), (24, 80), (18.6, 42), (13, 25), (0, 19)]), glass, g, n=128)
    lathe(x, y, curve([(0, 19.6), (13.3, 26), (19.2, 42), (24.4, 78), (25.4, 88), (0, 90)]), mat('shake', '#e58a94', .3, sss=.5, sssr=(1, .4, .4), sssc=.1), g)
    cream = mat('cream', '#fff4e2', .45, sss=.4, sssc=.08)
    v, f, N, M = [], [], 120, 60 # swirl of cream
    for j in range(M + 1):
        t = j / M; r0 = 26 * (1 - t) ** .75
        for i in range(N): a = 2 * math.pi * i / N; r = r0 * (1 + .13 * math.cos(6 * a + t * 9)); v.append(P(x + r * math.cos(a), y + r * math.sin(a), 88 + 33 * t + 2 * math.sin(t * 20) * (1 - t)))
    for j in range(M):
        for i in range(N): k = (i + 1) % N; f.append((j * N + i, (j + 1) * N + i, (j + 1) * N + k, j * N + k))
    add('cream', mesh_of(v, f), cream, g)
    lathe(x + 1, y, curve([(0, 0), (5, 1), (8, 6), (7.4, 11), (3, 14), (0, 12.6)]), mat('cherry', '#a00812', .08, coat=1, sss=.2, sssc=.03), g, z=117)
    tube([(x + 1, y, 129), (x + 3, y - 2, 140), (x + 9, y - 4, 150)], .7, mat('stem', '#4d3a14', .5), g)
    straw = mat('straw', '#f7f1e6', .3)
    tube([(x - 8, y - 6, 84), (x - 16, y - 12, 118), (x - 25, y - 18, 154)], 3, straw, g)
    for i in range(6): t = i / 6; tube([(x - 13 - 12 * t - .6, y - 9.7 - 8.2 * t, 105 + 49 * t - 2), (x - 13 - 12 * t - .9, y - 9.9 - 8.2 * t, 105 + 49 * t + .4), (x - 13 - 12 * t - 1.4, y - 10.2 - 8.2 * t, 105 + 49 * t + 2)], 3.12, mat('stripe', '#c21a1a', .3), g)


# ---- hands
def smin(a, b, k): h = np.clip(.5 + .5 * (b - a) / k, 0, 1); return b + (a - b) * h - k * h * (1 - h)


def cone(p, a, b, ra, rb):
    a, b = np.array(a, float), np.array(b, float); d = b - a
    t = np.clip(((p - a) @ d) / (d @ d), 0, 1)
    return np.linalg.norm(p - (a + t[..., None] * d), axis=-1) - (ra + (rb - ra) * t)


def build_hand(side, pressed):
    from skimage.measure import marching_cubes
    s = 1 if side == 'L' else -1
    lift = 0 if pressed else 1
    # index: tip, end joint, middle joint, knuckle
    ix = [((0, 5, 10), 9.2), ((1, 27, 20), 10.3), ((4, 60, 33), 11.6), ((5, 112, 38), 14)] if pressed else \
         [((1, 0, 17), 9.2), ((2, 25, 28), 10.3), ((4, 60, 38), 11.6), ((5, 112, 38), 14)]
    fingers = [ix,
        [((-17, 88, 13), 9.6), ((-18, 66, 17), 10.8), ((-18, 66, 40), 11.9), ((-17, 106, 42), 14.6)],
        [((-38, 94, 12), 9.2), ((-39, 73, 15), 10.2), ((-39, 74, 37), 11.2), ((-38, 112, 39), 14)],
        [((-56, 102, 11), 8), ((-57, 87, 12), 8.8), ((-57, 88, 31), 9.6), ((-56, 122, 34), 12)]]
    res = 1.25
    lo, hi = np.array([-90, -14, -4]), np.array([62, 290, 66])
    ax = [np.arange(lo[i], hi[i], res) for i in range(3)]
    p = np.stack(np.meshgrid(*ax, indexing='ij'), -1)
    d = None
    U = lambda e, k: e if d is None else smin(d, e, k)
    for q, w, r in (((5, 112, 36), (-6, 200, 29), 17), ((-17, 106, 40), (-18, 200, 31), 18), ((-38, 112, 37), (-29, 200, 30), 17), ((-55, 122, 32), (-40, 200, 27), 15)):
        d = U(cone(p, q, w, 13.5, r), 12)
    d = U(cone(p, (12, 178, 22), (31, 142, 19), 18, 14), 14) # base of the thumb
    d = U(cone(p, (-20, 196, 29), (-20, 300, 30), 24, 27), 16) # wrist
    d = U(cone(p, (-38, 196, 30), (-37, 215, 33), 8, 4), 9) # wrist bone
    for a in ((3, 100), (-17, 94), (-37, 100), (-54, 112)): d = U(cone(p, (a[0], a[1] + 10, 48 - (a[0] < -45) * 8), (a[0] * .7 - 3, a[1] + 78, 41), 4.5, 3), 9) # tendons
    for f in fingers:
        e = None
        for (a, ra), (b, rb) in zip(f, f[1:]):
            c = cone(p, a, b, ra, rb); e = c if e is None else smin(e, c, 3)
        e = smin(e, np.linalg.norm(p - (np.array(f[2][0]) + (0, 0, 2.2)), axis=-1) - f[2][1] * .93, 4)
        d = smin(d, e, 5.5)
    th = [((25, 88, 11), 10), ((35, 110, 15), 11.8), ((31, 144, 20), 13.6)]
    e = smin(cone(p, th[0][0], th[1][0], 10, 11.6), cone(p, th[1][0], th[2][0], 11.6, 14), 3); d = smin(d, e, 7)
    # creases over the joints
    for f, js in ((fingers[0], (1, 2)), (fingers[1], (2,)), (fingers[2], (2,)), (fingers[3], (2,)), (th, (1,))):
        for j in js:
            a, b = np.array(f[j - 1][0], float), np.array(f[min(j + 1, len(f) - 1)][0], float); c = np.array(f[j][0], float); t = (b - a) / np.linalg.norm(b - a)
            u = (p - c) @ t; near = np.exp(-(np.linalg.norm(p - c, axis=-1) / 15) ** 4); top = np.clip((p[..., 2] - c[2]) / 8, 0, 1)
            for o in (-3.4, 0, 3.4): d = d + .55 * np.exp(-((u - o) / .9) ** 2) * near * top
    # nails sit in a shallow bed
    nails = []
    for (a, b, r, up) in ((ix[0][0], ix[1][0], 9.2, (0, 0, 1)), (th[0][0], th[1][0], 10, (.75, -.1, .65))):
        a, b = np.array(a, float), np.array(b, float); y = (b - a) / np.linalg.norm(b - a); z = np.array(up, float); z -= y * (z @ y); z /= np.linalg.norm(z); x = np.cross(y, z)
        nails.append((a + z * (r - 3.3) + y * .5, x, y, z, r))
    for c, x, y, z, r in nails:
        q = p - c; e = np.sqrt(((q @ x) / (r * .74)) ** 2 + ((q @ y) / (r * 1.0)) ** 2 + ((q @ z) / 4.4) ** 2) - 1
        d = d + .7 * np.exp(-((e) / .14) ** 2) * (np.abs(q @ z) < 7)
    v, f, _, _ = marching_cubes(d, 0, spacing=(res,) * 3); v += lo
    keep = v[:, 1] < 287
    m = mesh_of([P(a * s, b, c) for a, b, c in v], [tuple(t if s > 0 else t[::-1]) for t in f.tolist()])
    bm = bmesh.new(); bm.from_mesh(m); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(m); bm.free()
    # colour: redder at tips and knuckles
    vc = m.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT')
    base, warm, pale = np.array([.62, .315, .19]), np.array([.62, .2, .125]), np.array([.68, .38, .25])
    heat = np.zeros(len(v))
    for fi in fingers + [th]:
        for j, (c, r) in enumerate(fi[:4]): heat = np.maximum(heat, (.75 if j == 0 else .5) * np.exp(-(np.linalg.norm(v - np.array(c), axis=1) / (r * 1.35)) ** 2))
    blot = np.array([noise.noise((a * .035, b * .035, c * .035)) for a, b, c in v]) * .22
    k = np.clip(heat + np.clip(blot, 0, 1), 0, 1)[:, None]; c = base * (1 - k) + warm * k; q = np.clip(-blot, 0, 1)[:, None]; c = c * (1 - q) + pale * q
    vc.data.foreach_set('color', np.concatenate([c, np.ones((len(v), 1))], 1).astype('f').ravel())
    g = 'hand'
    o = add('hand', m, mat('skin', rough=.42, sss=.35, sssr=(1, .32, .16), sssc=.055, vcol=True, bump=(46, .22, 6)), g)
    sm = o.modifiers.new('s', 'SMOOTH'); sm.factor = .5; sm.iterations = 4
    nail = mat('nail', '#e2a48c', .2, coat=.5, sss=.3, sssr=(1, .4, .3), sssc=.03)
    for c, x, y, z, r in nails:
        verts, faces = [], []; N, M = 24, 10
        for j in range(M + 1):
            q = j / M
            for i in range(N):
                a = 2 * math.pi * i / N; ca, sa = math.cos(a), math.sin(a); sup = (abs(ca) ** 3 + abs(sa) ** 3) ** (-1 / 3)
                X, Y = ca * sup * q * r * .66, sa * sup * q * r * .86 - .6
                Z = 3.2 - (X / (r * .74)) ** 2 * 2.6 - (Y / (r * 1.4)) ** 2 * 1.6 - (.8 if j == M else 0)
                w = c + x * X + y * Y + z * Z; verts.append(P(w[0] * s, w[1], w[2]))
        for j in range(M):
            for i in range(N): k = (i + 1) % N; faces.append((j * N + i, j * N + k, (j + 1) * N + k, (j + 1) * N + i))
        nm = mesh_of(verts, faces); bm = bmesh.new(); bm.from_mesh(nm); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(nm); bm.free()
        add('nail', nm, nail, g)
    # denim sleeve with a turned-up cuff
    def sleeve(y0, y1, radius, material, folds, seed, closed=False):
        NA, NV = 160, int((y1 - y0) / 2.2); verts, faces = [], []
        for j in range(NV + 1):
            t = j / NV; y = y0 + t * (y1 - y0); far = (y - 230) / 470
            cx, cz = -21 + far * 95, 33 + far * 10
            for i in range(NA):
                a = 2 * math.pi * i / NA; r = radius(t, y)
                if folds:
                    n1 = noise.noise((math.cos(a) * 1.1 + seed, math.sin(a) * 1.1, y * .021)); n2 = noise.noise((math.cos(a) * 2 + 9, math.sin(a) * 2 + seed, y * .05))
                    r += folds * (1.5 * (1 - abs(n1) * 2.6) ** 2 * (n1 > -.4) + .7 * n2)
                verts.append(P((cx + r * math.cos(a)) * s, y, cz + r * .84 * math.sin(a)))
        for j in range(NV):
            for i in range(NA): k = (i + 1) % NA; faces.append((j * NA + i, j * NA + k, (j + 1) * NA + k, (j + 1) * NA + i))
        me = mesh_of(verts, faces); bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(me); bm.free()
        o = add('sleeve', me, material, g); q = o.modifiers.new('s', 'SOLIDIFY'); q.thickness = .02; q.offset = -1
    def cloth(name, c1, c2, scale):
        m = mat(name, c1, .85); n, l = m.node_tree.nodes, m.node_tree.links; b = next(x for x in n if x.type == 'BSDF_PRINCIPLED'); b.inputs['Sheen Weight'].default_value = .3
        co = n.new('ShaderNodeTexCoord'); wv = n.new('ShaderNodeTexWave'); wv.bands_direction = 'DIAGONAL'; wv.inputs['Scale'].default_value = scale; wv.inputs['Distortion'].default_value = 1.2; wv.inputs['Detail'].default_value = 2
        ns = n.new('ShaderNodeTexNoise'); ns.inputs['Scale'].default_value = 7; ns.inputs['Detail'].default_value = 6
        mx = n.new('ShaderNodeMix'); mx.data_type = 'RGBA'; r = n.new('ShaderNodeMath'); r.operation = 'MULTIPLY_ADD'; r.inputs[1].default_value = .45
        hexc = lambda c: (*[(int(c[i:i + 2], 16) / 255) ** 2.2 for i in (1, 3, 5)], 1)
        l.new(co.outputs['Object'], wv.inputs['Vector']); l.new(co.outputs['Object'], ns.inputs['Vector']); l.new(wv.outputs['Fac'], r.inputs[0]); l.new(ns.outputs[0], r.inputs[2]); r.use_clamp = True
        cs = [i for i in mx.inputs if i.type == 'RGBA']; cs[0].default_value = hexc(c1); cs[1].default_value = hexc(c2); l.new(r.outputs[0], mx.inputs[0]); l.new([o for o in mx.outputs if o.type == 'RGBA'][0], b.inputs['Base Color'])
        q = n.new('ShaderNodeBump'); q.inputs['Strength'].default_value = .35; q.inputs['Distance'].default_value = .008; l.new(wv.outputs['Fac'], q.inputs['Height']); l.new(q.outputs['Normal'], b.inputs['Normal'])
        return m
    denim, turned = cloth('denim', '#1d3c6b', '#3f6da6', 26), cloth('turned', '#7f9cc0', '#a9c0da', 26)
    sleeve(236, 960, lambda t, y: 38 + 15 * t, denim, 2.6, 3 if s > 0 else 14)
    lip = lambda t, y: 45.5 + 3.2 * min(1, (t / .07) ** .5 if t < .07 else ((1 - t) / .07) ** .5 if t > .93 else 1)
    sleeve(214, 252, lip, turned, .7, 5)


# ---- coins: faces painted by the game itself
def lin(c): return [((v / 255 + .055) / 1.055) ** 2.4 for v in (int(c[i:i + 2], 16) for i in (1, 3, 5))]


def build_cookie(R):
    """Lumpy, cracked and browned at the edge, with chunks of chocolate sticking out."""
    rs = random.Random(12); n, m = 260, 96; v, f, vc = [], [], []; gold, brown, pale = (np.array(lin(c)) for c in ('#c98b45', '#7f431a', '#e2b274'))
    def top(x, y, t): # height without the fine crumbs
        return 6.4 * max(0, 1 - t ** 6) ** .5 * (.8 + .2 * (1 - t * t)) + .75 * noise.noise((x * .16, y * .16, 3)) * min(1, (1 - t) * 6)
    for j in range(m + 1):
        t = (j / m) ** .8
        for i in range(n):
            a = 6.28318 * i / n; e = R * (.965 + .05 * noise.noise((math.cos(a) * 1.7, math.sin(a) * 1.7, 8)) + .012 * noise.noise((math.cos(a) * 7, math.sin(a) * 7, 2))); x, y = e * t * math.cos(a), e * t * math.sin(a)
            crack = math.exp(-(noise.noise((x * .13 + 5, y * .13, 1)) / .035) ** 2) * max(0, noise.noise((x * .08, y * .08, 9)) + .25) * min(1, (1 - t) * 5) * 2
            crumb = noise.noise((x * .9, y * .9, 5)) * .22 + noise.noise((x * 2.1, y * 2.1, 6)) * .12
            v.append(P(x, y, top(x, y, t) - crack * .9 + crumb * min(1, (1 - t) * 12)))
            k = min(1, max(0, t ** 7 + noise.noise((x * .2, y * .2, 7)) * .3)); c = gold * (1 - k) + brown * k; q = min(1, max(0, crumb * 1.6 + .1)); c = c * (1 - q) + pale * q; c = c * (1 - min(.55, crack * .6)); vc.append((*c, 1))
    for j in range(m):
        for i in range(n): k = (i + 1) % n; f.append((j * n + i, (j + 1) * n + i, (j + 1) * n + k, j * n + k))
    o = add('cookie', mesh_of(v, f), mat('dough', rough=.82, vcol=True, sss=.12, sssr=(1, .5, .2), sssc=.03), 'coin')
    o.data.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT').data.foreach_set('color', np.array(vc, 'f').ravel())
    choc = mat('choc', '#3a1a0c', .38, coat=.12, bump=(40, .12, 3)); spots = []
    while len(spots) < 13:
        q, a = R * .8 * rs.random() ** .5, rs.uniform(0, 6.28); x, y, z = q * math.cos(a), q * math.sin(a), rs.uniform(1.7, 3.5) * R / 22
        if any(math.hypot(x - b, y - c) < (z + d) * 1.25 for b, c, d in spots): continue
        spots.append((x, y, z)); bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=4, radius=z / 100)
        for w in bm.verts:
            u = w.co.normalized(); w.co *= .9 + .28 * noise.noise(u * 1.3 + Vector((x, y, 0))) + .08 * noise.noise(u * 3.5 + Vector((y, x, 4))); w.co.z *= .72
        me = bpy.data.meshes.new('chunk'); bm.to_mesh(me); bm.free(); o = add('chunk', me, choc, 'coin'); o.data.transform(Matrix.Translation(P(x, y, top(x, y, q / R) + z * .12)))


def build_coin(name, R=22):
    if name == 'cookie': build_cookie(R); return
    metal = {'gold': 1, 'copper': 1, 'silver': 1, 'cap': .35}.get(name, 0)
    m = mat('coin', rough=.26 if metal == 1 else .3 if metal else .42, metal=metal, image=f'coin-{name}.png', coat=.0 if metal == 1 else .3)
    n, l = m.node_tree.nodes, m.node_tree.links; t = next(x for x in n if x.type == 'TEX_IMAGE'); b = next(x for x in n if x.type == 'BSDF_PRINCIPLED')
    if metal == 1: # paint is darker than polished metal
        g = n.new('ShaderNodeGamma'); g.inputs[1].default_value = .8; l.new(t.outputs['Color'], g.inputs[0]); l.new(g.outputs[0], b.inputs['Base Color'])
    q = n.new('ShaderNodeBump'); q.inputs['Strength'].default_value = .5; q.inputs['Distance'].default_value = .012; l.new(t.outputs['Color'], q.inputs['Height']); l.new(q.outputs['Normal'], b.inputs['Normal'])
    flat = [(0, .2), (R - .8, .2), (R, 1), (R, 3.7), (R - .3, 4.3), (R - .9, 4.6), (R * .5, 4.6), (0, 4.6)]
    chip = [(0, .2), (R - 1, .2), (R - .3, .5), (R, 1.2), (R, 5.4), (R - .3, 6.1), (R - 1, 6.5), (R * .71, 6.5), (R * .7, 6.1), (R * .685, 5.7), (R * .67, 5.9), (R * .66, 6.2), (0, 6.2)]
    cap = curve([(R * .965, .3), (R * .985, .9), (R * .95, 2.8), (R * .89, 5.2), (R * .83, 6.7), (R * .75, 7.3), (R * .6, 7.4), (0, 7.4)], 8)
    o = lathe(0, 0, {'chip': chip, 'cap': cap}.get(name, flat), m, 'coin', n=336 if name == 'cap' else 160)
    me = o.data; lay = me.uv_layers.new(name='uv'); reach = .485 if metal == 1 else .476
    for lp in me.loops: v = me.vertices[lp.vertex_index].co; lay.data[lp.index].uv = (.5 + v.x * 100 / R * reach, .5 + v.y * 100 / R * reach)
    if name == 'cap': # pressed into folds that get deeper towards the rim
        for v in me.vertices:
            k = max(0, min(1, (math.hypot(v.co.x, v.co.y) * 100 / R - .78) / .2)); f = 1 + .055 * k * k * math.cos(21 * math.atan2(v.co.y, v.co.x)); v.co.x *= f; v.co.y *= f
    if name == 'chip': # clay is a little rough and never quite even
        t = n.new('ShaderNodeTexNoise'); t.inputs['Scale'].default_value = 60; t.inputs['Detail'].default_value = 6; c = n.new('ShaderNodeTexCoord'); l.new(c.outputs['Object'], t.inputs['Vector'])
        w = n.new('ShaderNodeBump'); w.inputs['Strength'].default_value = .16; w.inputs['Distance'].default_value = .01; l.new(t.outputs[0], w.inputs['Height']); l.new(q.outputs['Normal'], w.inputs['Normal']); l.new(w.outputs['Normal'], b.inputs['Normal'])


# ---- the purse that new skins come out of. opened: 0 shut, 1 wide open
def build_purse(opened, x0=W / 2, y0=70, yaw=.2):
    g = 'purse'; base, half = 92, 66; phi = math.radians(3 + 52 * opened)
    ca, sa = math.cos(yaw), math.sin(yaw)
    Q = lambda x, y, z: P(x0 + x * ca - y * sa, y0 + x * sa + y * ca, z)
    arch = lambda x: 34 * max(0, 1 - abs(x / half) ** 3.2) ** .5
    leather = mat('leather', '#b3161a', .42, coat=.18, bump=(30, .2, 7))
    lining = mat('lining', '#e2a33a', .4, bump=(9, .2, 4)); gold = mat('brass', (.9, .6, .2), .16, 1)
    wide = curve([(0, 0), (30, 1), (62, 8), (86, 30), (88, 54), (76, 76), (half, 96)], 8); deep = curve([(0, 0), (20, 1), (40, 8), (52, 30), (49, 54), (32, 76), (16, 96)], 8)
    def skin(inset):
        verts, faces, N = [], [], 220
        for j, ((w, h), (d, _)) in enumerate(zip(wide, deep)):
            v = h / 96; t = max(0, (v - .45) / .55); t = t * t * (3 - 2 * t)
            for i in range(N):
                a = 2 * math.pi * i / N; c, s = math.cos(a), math.sin(a); side = 1 if s >= 0 else -1
                sx = abs(c) ** .82 * (1 if c >= 0 else -1); sy = abs(s) ** .82 * side
                pleat = (.5 - .5 * math.cos(a * 26)) ** .7 * 5 * math.sin(math.pi * min(1, max(0, (v - .3) / .7))) * abs(s)
                soft = 3 * noise.noise((c * 1.6, s * 1.6, v * 2.5)) * math.sin(math.pi * min(1, v))
                x, y = (w - inset) * sx, (d - inset + soft - pleat) * sy
                tx = (half - 1.5 - inset * .5) * sx; hh = arch(tx) - 1; ty, tz = side * (3 + hh * math.sin(phi) - inset * .3) * min(1, abs(s) * 6), base + hh * math.cos(phi)
                verts.append(Q(x + (tx - x) * t, y + (ty - y) * t, (h * .96 + inset * (1 - v)) * (1 - t) + tz * t))
        n = len(wide)
        for j in range(n - 1):
            for i in range(N): k = (i + 1) % N; faces.append((j * N + i, j * N + k, (j + 1) * N + k, (j + 1) * N + i))
        return mesh_of(verts, faces)
    add('pouch', skin(0), leather, g); add('lining', skin(2.2), lining, g)
    pts = [-half + half * 2 * i / 28 for i in range(29)]
    for k in (-1, 1):
        def rim(x, up=0, out=0): h = arch(x) + up; return Q(x, k * (3.4 + h * math.sin(phi) + out), base + h * math.cos(phi)) * 100
        for r_, up in ((3.6, 0), (1.5, -6)):
            q = [rim(max(-half, min(half, x)), up if abs(x) < half - 4 else up * .3, 1.2 if up else 0) for x in pts]
            tube([(p.x, -p.y, p.z) for p in q], r_, gold, g)
        p = rim(k * 7, 7, -k * 0); o = lathe(0, 0, curve([(0, -8.5), (5, -7), (8.5, 0), (5, 7), (0, 8.5)]), gold, g); o.location = p / 100
        p = rim(k * 7, 1); o = lathe(0, 0, [(0, -5), (3, -5), (2.6, 5), (0, 5)], gold, g); o.location = p / 100
    for x in (-half, half): o = lathe(0, 0, curve([(0, -5.5), (5, -4), (6, 0), (5, 4), (0, 5.5)]), gold, g); o.location = Q(x, 0, base)
    if opened > .3:
        for i in range(26):
            build_coin(('gold', 'gold', 'silver', 'copper')[i % 4], 15); o = GROUP['coin'].pop(); GROUP[g].append(o)
            a = rnd.uniform(0, 6.28); q = rnd.random() ** .5; o.location = Q(46 * q * math.cos(a), 17 * q * math.sin(a), 82 + 11 * (1 - q) + i * .25)
            o.rotation_euler = (rnd.uniform(-.7, .7), rnd.uniform(-.6, .6), rnd.uniform(0, 6))
        GROUP[g].append(light('POINT', (x0, y0 - 2, 122), 1.5 * opened, (1, .72, .3), .12))
    e = bpy.data.objects.new('e', None); col.objects.link(e); k = .66; e.scale = (k, k, k); e.location = P(x0, y0) * (1 - k)
    for o in GROUP[g]: o.parent = e


# ---- things seen from above, for the game itself. Each is built around 0,0 and then put in its cell,
# scaled so that what the coin bumps into has a radius of 80 units.
CELL, TILT = 320, math.radians(15)


def group_at(g, x, y, k, turn=0):
    e = bpy.data.objects.new('e', None); col.objects.link(e); e.scale = (k, k, k); e.location = P(x, y); e.rotation_euler = (0, 0, turn)
    for o in GROUP[g]: o.parent = e


def play_cup(g):
    china, red = mat('china', '#f7f1e6', .14, coat=.6), mat('band', '#b8201b', .15, coat=.6)
    lathe(0, 0, curve([(0, 1), (20, 1), (24, 2), (40, 6), (47, 9), (47.6, 10.2), (46, 10.6), (38, 7.6), (24, 4.6), (20, 4), (0, 4)]), china, g)
    lathe(0, 0, curve([(41.3, 7.9), (43.3, 9), (45.2, 10.2)]), red, g, z=.4)
    lathe(0, 0, curve([(0, 4.4), (15, 4.4), (17, 6), (23, 12), (27.6, 22), (29.4, 32), (29.8, 34.5), (28.9, 35.5), (27.7, 34.5), (27.2, 31), (25, 22), (19, 12), (0, 8)]), china, g)
    lathe(0, 0, [(0, 29.6), (24, 29.6), (27.1, 30)], mat('coffee', '#2c1003', .05, coat=.6), g)
    lathe(0, 0, curve([(24.2, 30), (25.6, 30.5), (27, 30.3)]), mat('crema', '#9a5a26', .3), g)
    q = lambda d, z: (d * .72, -d * .69, z)
    tube([q(26, 29), q(37, 31), q(43, 25), q(39, 16), q(28, 13), q(20, 13)], 3.6, china, g)


def play_saucer(g):
    china, red = mat('china', '#f7f1e6', .14, coat=.6), mat('band', '#b8201b', .15, coat=.6)
    lathe(0, 0, curve([(0, 1), (20, 1), (24, 2), (40, 6), (47, 9), (47.6, 10.2), (46, 10.6), (38, 7.6), (26, 4.2), (20, 3), (17.5, 3.6), (15.5, 3), (0, 3)]), china, g)
    lathe(0, 0, curve([(41.3, 7.9), (43.3, 9), (45.2, 10.2)]), red, g, z=.4); lathe(0, 0, curve([(25.6, 4), (26.6, 4.5), (27.6, 4.6)]), red, g, z=.35)


def play_shaker(g, body, holes):
    lathe(0, 0, curve([(0, 0), (12, 0), (13, 1), (13, 2.6), (12, 3.4)]), chrome, g)
    lathe(0, 0, curve([(11.8, 3), (12.2, 5), (11.9, 10), (10.6, 15), (7.6, 18.6), (3.6, 20.2), (0, 20.5)]), mat('body' + body, body, .13, coat=.8), g)
    dot = mat('hole' + holes, holes, .6)
    for i in range(7):
        a, q = i / 6 * 6.283 + .26, 0 if i == 6 else 4.9
        o = lathe(0, 0, curve([(0, .55), (.8, .45), (1.05, 0)]), dot, g, n=24); o.location = P(q * math.cos(a), q * math.sin(a), 20.3 if i == 6 else 19.35)
        if i < 6: o.rotation_euler = (-math.sin(-a) * .32, math.cos(a) * .32, 0)


PLATE = [(0, 1.2), (24, 1.2), (28, 2), (40, 6), (47, 8.4), (47.6, 9.4), (46, 9.9), (38, 7), (30, 3.8), (26, 3), (0, 3)]


def play_plate(g, broken):
    china = mat('plate', '#fbf8f0', .12, coat=.7); blue = mat('blue', '#2a62a4', .14, coat=.7)
    prof = curve(PLATE, 10); n = 360; rs = random.Random(8)
    fine = [prof[0]]
    for a, b in zip(prof, prof[1:]): m = max(1, int(math.dist(a, b) / 1.2)); fine += [(a[0] + (b[0] - a[0]) * i / m, a[1] + (b[1] - a[1]) * i / m) for i in range(1, m + 1)]
    seeds = [(math.cos(i / 8 * 6.283 + rs.uniform(-.25, .25)) * d, math.sin(i / 8 * 6.283 + rs.uniform(-.2, .2)) * d) for i in range(8) for d in (rs.uniform(24, 36),)] + [(3, -2)]
    faces = {}; verts = [(q * math.cos(6.28318 * i / n), q * math.sin(6.28318 * i / n), h) for q, h in fine for i in range(n)]; top = len(fine) // 2
    for j in range(len(fine) - 1):
        for i in range(n):
            k = (i + 1) % n; f = (j * n + i, (j + 1) * n + i, (j + 1) * n + k, j * n + k); x = sum(verts[v][0] for v in f) / 4; y = sum(verts[v][1] for v in f) / 4
            w = 2.6 * noise.noise((x * .16, y * .16, 1)), 2.6 * noise.noise((x * .16, y * .16, 7)); q = math.hypot(x, y)
            piece = min(range(9), key=lambda s: math.hypot(x + w[0] - seeds[s][0], y + w[1] - seeds[s][1]) * (1.25 if s == 8 else 1)) if broken else 0
            faces.setdefault(piece, []).append((f, j > top * .9 and (40.4 < q < 44.4 or 27.3 < q < 28.6)))
    for piece, fs in faces.items():
        used = sorted({v for f, _ in fs for v in f}); at = {v: i for i, v in enumerate(used)}; cx = sum(verts[v][0] for v in used) / len(used); cy = sum(verts[v][1] for v in used) / len(used)
        sh = .967 if broken else 1; dz = rs.uniform(0, 1.2) if broken else 0; tx, ty = (rs.uniform(-.035, .035), rs.uniform(-.035, .035)) if broken else (0, 0)
        o = mesh_of([P(cx * (1.012 if broken else 1) + (verts[v][0] - cx) * sh, cy * (1.012 if broken else 1) + (verts[v][1] - cy) * sh, verts[v][2] + dz + (verts[v][0] - cx) * tx + (verts[v][1] - cy) * ty) for v in used], [tuple(at[v] for v in f) for f, _ in fs])
        bm = bmesh.new(); bm.from_mesh(o); bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:]); bm.to_mesh(o); bm.free()
        o = add('plate', o, china, g); o.data.materials.append(blue)
        for p, (_, b) in zip(o.data.polygons, fs): p.material_index = int(b)
    if broken: lathe(0, 0, [(0, .3), (45, .3)], mat('under', '#2a2622', .9), g)


def play_coaster(g):
    felt, cream = mat('felt', '#1f7a72', .85, bump=(70, .5, 5)), mat('creamf', '#f3e6cd', .85, bump=(70, .4, 5))
    z = 3.4
    lathe(0, 0, [(0, 0), (47, 0), (47.6, .6), (47.6, z - .6), (47, z), (41, z)], felt, g)
    for a, b, m in ((29.5, 41, cream), (26.5, 29.5, felt), (14, 26.5, cream), (0, 14, felt)): lathe(0, 0, [(b, z), (a, z)], m, g)


def play_stain(g, seed):
    rs = random.Random(seed); ph = [rs.uniform(0, 6.28) for _ in range(4)]; wet = mat('wet', '#4a1c07', .05, coat=.6)
    def blob(cx, cy, r, h, wob):
        n, m = 160, 14; v, f = [], []
        for j in range(m + 1):
            t = j / m; z = h * (1 - t ** 3.2) ** .5
            for i in range(n):
                a = 6.28318 * i / n; q = r * t * (1 + wob * (math.sin(a * 2 + ph[0]) * .5 + math.sin(a * 3 + ph[1]) + math.sin(a * 5 + ph[2]) * .7 + math.sin(a * 9 + ph[3]) * .25)); v.append(P(cx + q * math.cos(a), cy + q * math.sin(a), z + .15))
        for j in range(m):
            for i in range(n): k = (i + 1) % n; f.append((j * n + i, (j + 1) * n + i, (j + 1) * n + k, j * n + k))
        add('blob', mesh_of(v, f), wet, g)
    blob(0, 0, 46, 2, .05)
    for _ in range(3 + seed % 2): a, r = rs.uniform(0, 6.28), rs.uniform(2, 4.6); blob(math.cos(a) * 56, math.sin(a) * 56, r, r * .35, .03)


def build_play():
    k = 80 / 47.6
    for i, (f, s) in enumerate(((play_cup, k), (play_saucer, k), (lambda g: play_shaker(g, '#f6f1e6', '#2a2a2c'), 80 / 13), (lambda g: play_shaker(g, '#26262a', '#e9e4d8'), 80 / 13), (lambda g: play_plate(g, False), k),
                                (lambda g: play_plate(g, True), k), (play_coaster, k), (lambda g: play_stain(g, 1), 80 / 48), (lambda g: play_stain(g, 2), 80 / 48), (lambda g: play_stain(g, 3), 80 / 48))):
        g = f'play{i}'; f(g); group_at(g, i % 5 * CELL + 130, i // 5 * CELL + 135, s); GROUP.setdefault('play', []).extend(GROUP[g])
    return 5 * CELL, 2 * CELL


def build_bars():
    n, m, L, R = 400, 48, 200, 12; v, f, uv = [], [], []
    for j in range(n + 1):
        for i in range(m + 1): a = 6.28318 * i / m; v.append(P(220 - L + 2 * L * j / n, 40 + R * math.cos(a), R + R * math.sin(a))); uv.append((j / n, i / m))
    for j in range(n):
        for i in range(m): k = j * (m + 1) + i; f.append((k, k + 1, k + m + 2, k + m + 1))
    me = mesh_of(v, f); lay = me.uv_layers.new(name='uv')
    for lp in me.loops: lay.data[lp.index].uv = uv[lp.vertex_index]
    o = add('straw', me, mat('strawpaper', rough=.42, image='straw.png', coat=.25, bump=(40, .06, 4)), 'play'); q = o.modifiers.new('s', 'SOLIDIFY'); q.thickness = .02; q.offset = -1
    return 440, 80


def build_card():
    """A sheet of stiff card with its corners a little up. The game stretches its middle to any size."""
    n = 80; v = []; f = []
    for j in range(n + 1):
        for i in range(n + 1):
            a, b = i / n * 2 - 1, j / n * 2 - 1; q = max(abs(a), abs(b)); t = math.hypot(a, b) or 1
            # a square with slightly round corners
            c = .06; dx, dy = max(0, abs(a) - 1 + c), max(0, abs(b) - 1 + c); d = math.hypot(dx, dy); m = max(dx, dy); k = m / d if d else 1
            x = math.copysign(min(abs(a), 1 - c) + dx * k, a); y = math.copysign(min(abs(b), 1 - c) + dy * k, b)
            v.append(P(120 + 80 * x, 120 + 80 * y, 2.2 + 5 * max(0, abs(a) + abs(b) - 1.25) ** 2 / .56 + 1.2 * max(0, q - .7) ** 2 / .09))
    for j in range(n):
        for i in range(n): k = j * (n + 1) + i; f.append((k, k + n + 1, k + n + 2, k + 1))
    o = add('card', mesh_of(v, f), mat('white', (.8, .8, .8), .75, bump=(120, .05, 2)), 'play'); q = o.modifiers.new('s', 'SOLIDIFY'); q.thickness = .016; q.offset = -1
    return 240, 240


def build_floor():
    rs = random.Random(3); box(-300, 700, -300, 700, -8, -3, mat('grout', '#120a0b', .9), 'play')
    red, dark = mat('tr', '#4d2024', .3, coat=.4, bump=(30, .06, 5)), mat('td', '#2b1417', .3, coat=.4, bump=(30, .06, 5))
    turn = {(i, j): (rs.uniform(-.012, .012), rs.uniform(-.012, .012)) for i in range(4) for j in range(4)}
    for i in range(-2, 6):
        for j in range(-2, 6): o = box(i * 100 + 1.6, i * 100 + 98.4, j * 100 + 1.6, j * 100 + 98.4, -4, 0, red if (i + j) % 2 else dark, 'play', 2.4); a, b = turn[i % 4, j % 4]; o.data.transform(Matrix.Translation(P(i * 100 + 50, j * 100 + 50)) @ Matrix.Rotation(a, 4, 'X') @ Matrix.Rotation(b, 4, 'Y') @ Matrix.Translation(-P(i * 100 + 50, j * 100 + 50)))
    return 400, 400


def build_rail():
    tube([(18, 30, 1), (24, 30, 3), (60, 30, 3), (380, 30, 3), (416, 30, 3), (422, 30, 1)], 6, chrome, 'play')
    return 440, 60


def build_napkin():
    w, h, nx, ny = 280, 350, 140, 175; v, f, uv = [], [], []
    for j in range(ny + 1):
        for i in range(nx + 1):
            a, b = i / nx, j / ny; fold = sum(d * math.exp(-abs(t - c) / .012) + e * math.exp(-((t - c) / .16) ** 2) for t, c, d, e in ((a, .5, -2.2, 3), (b, 1 / 3, -2, 2.4), (b, 2 / 3, 1.6, 2)))
            edge = min(a, 1 - a, b, 1 - b); soft = 5 * noise.noise((a * 2.6, b * 3.2, 4)) + 1.6 * noise.noise((a * 8, b * 10, 2)); corner = max(0, (abs(a - .5) + abs(b - .5) - .8)) * 40
            v.append(P(20 + a * w + 1.5 * noise.noise((b * 5, 0, 3)), 20 + b * h + 1.5 * noise.noise((a * 5, 9, 3)), 7 + max(-4, fold + soft) * min(1, .25 + edge * 8) + corner)); uv.append((a, 1 - b))
    for j in range(ny):
        for i in range(nx): k = j * (nx + 1) + i; f.append((k, k + nx + 1, k + nx + 2, k + 1))
    me = mesh_of(v, f); lay = me.uv_layers.new(name='uv')
    for lp in me.loops: lay.data[lp.index].uv = uv[lp.vertex_index]
    o = add('napkin', me, mat('cloth', rough=.9, image='napkin.png', bump=(130, .25, 2)), 'play'); q = o.modifiers.new('s', 'SOLIDIFY'); q.thickness = .012; q.offset = -1
    return 320, 390


def build_reward(what):
    """One of each skin as a small thing of its own, for the purse and the skins page."""
    global TILT
    kind, name = what.split('-'); g = 'play'
    if kind == 'coin':
        TILT = .62; build_coin(name); GROUP['c'] = GROUP.pop('coin'); group_at('c', 84, 76, 56 / 22, .1); GROUP[g] = GROUP.pop('c')
    elif kind == 'table':
        TILT = .95; n, m, R = 360, 70, 58; cloth = name in ('gingham', 'night'); v, f, uv = [], [], []; long = 34 if cloth else 0
        for j in range(m + 1):
            s = (R + long) * j / m
            for i in range(n):
                a = 6.28318 * i / n; over = max(0, s - R); k = over / 34; fold = math.cos(a * 9 + 1.2 * math.sin(a * 2)) * .5 + .5
                q = min(s, R) + (1.5 + k * 9 * fold if over else 0) * min(1, over / 5); z = 20 - max(0, over - 1) * (.97 - .12 * k * fold) + (.5 * noise.noise((s * .05 * math.cos(a), s * .05 * math.sin(a), 2)) if cloth else 0)
                v.append(P(q * math.cos(a), q * math.sin(a), z)); uv.append((.5 + s * math.cos(a) / 190, .5 - s * math.sin(a) / 190))
        for j in range(m):
            for i in range(n): k = (i + 1) % n; f.append((j * n + i, (j + 1) * n + i, (j + 1) * n + k, j * n + k))
        me = mesh_of(v, f); lay = me.uv_layers.new(name='uv')
        for lp in me.loops: lay.data[lp.index].uv = uv[lp.vertex_index]
        o = add('top', me, mat('top', rough=.85 if cloth else .3, coat=0 if cloth else .25, image=f'table-{name}.png', bump=(150, .12, 2) if cloth else None), g)
        if cloth: q = o.modifiers.new('s', 'SOLIDIFY'); q.thickness = .012; q.offset = -1
        else: lathe(0, 0, curve([(R - 1, 9), (R + 1.5, 9.4), (R + 2.6, 11), (R + 1.8, 12.6), (R + 2.8, 14.4), (R + 1.8, 16.2), (R + 2.8, 18), (R + 1.8, 20), (R - .2, 20.4), (R - 1, 19.6)]), chrome, g, n=200)
        lathe(0, 0, curve([(0, -44), (24, -44), (25, -42), (20, -39), (7, -35), (4.5, -30), (4.5, 5), (8, 10), (0, 10)]), chrome, g)
        group_at(g, 84, 108 if cloth else 112, .98 if cloth else 1.04)
    else:
        TILT = .6; w, h, nx, ny = 72, 101, 60, 84; v, f, uv = [], [], []; stone = name == 'slate'
        for j in range(ny + 1):
            for i in range(nx + 1):
                a, b = i / nx * 2 - 1, j / ny * 2 - 1; c = .1; dx, dy = max(0, abs(a) * w / 2 - w / 2 + 6), max(0, abs(b) * h / 2 - h / 2 + 6); d = math.hypot(dx, dy); k = max(dx, dy) / d if d else 1
                x = math.copysign(min(abs(a) * w / 2, w / 2 - 6) + dx * k, a); y = math.copysign(min(abs(b) * h / 2, h / 2 - 6) + dy * k, b)
                z = 0 if stone else 5 * a * a + 7 * max(0, a * b) ** 2 + (1.6 * math.sin(b * 5 + a) if name == 'ticking' else 0)
                v.append(P(x, y, z + 4)); uv.append((x / w + .5, .5 - y / h))
        for j in range(ny):
            for i in range(nx): k = j * (nx + 1) + i; f.append((k, k + nx + 1, k + nx + 2, k + 1))
        me = mesh_of(v, f); lay = me.uv_layers.new(name='uv')
        for lp in me.loops: lay.data[lp.index].uv = uv[lp.vertex_index]
        o = add('board', me, mat('board', rough={'card': .3, 'slate': .6}.get(name, .7), coat=.3 if name == 'card' else 0, image=f'board-{name}.png', bump=(90, .1, 3)), g)
        q = o.modifiers.new('s', 'SOLIDIFY'); q.thickness = .06 if stone else .016; q.offset = -1; q = o.modifiers.new('b', 'BEVEL'); q.width = .008; q.segments = 3
        group_at(g, 84, 72, 1.16, .28)
    return 168, 120 / math.cos(TILT)


def build_icon(n):
    """The four suggestions for the app's icon, 100 units across."""
    global TILT
    g = 'icon'; h = 100
    def table(image, k): # a table top with one of the game's designs, k units to a repeat
        me = mesh_of([P(-300, -300), P(400, -300), P(400, 400), P(-300, 400)], [(3, 2, 1, 0)]); lay = me.uv_layers.new(name='uv')
        for lp in me.loops: c = me.vertices[lp.vertex_index].co; lay.data[lp.index].uv = (c.x * 100 / k, c.y * 100 / k)
        add('table', me, mat('table', rough=.4, coat=.25, image=image), g, False)
    def coin(x, y, z, R, turn=0, lean=(0, 0)):
        build_coin('gold'); GROUP['c'] = GROUP.pop('coin'); group_at('c', x, y, R / 22, turn); e = GROUP['c'][0].parent; e.location.z = z / 100; e.rotation_mode = 'ZXY'; e.rotation_euler = (lean[0], lean[1], turn); GROUP.pop('c')
    if n == '1': # two fingers and the coin
        TILT = .5; h = 100 / math.cos(TILT); table('table-mint.png', 190); coin(50, h * .42, 0, 27, .12)
        for side, x, a in (('L', 22, -.72), ('R', 78, .72)):
            build_hand(side, True); e = bpy.data.objects.new('e', None); col.objects.link(e)
            for o in GROUP.pop('hand'): o.parent = e
            e.location = P(x, h * .56, 1); e.rotation_euler = (0, 0, a); e.scale = (1.15,) * 3
    elif n == '2': # tossed over the checkered floor
        TILT = .75; h = 100 / math.cos(TILT)
        a, b = mat('ta', '#c4231f', .22, coat=.5), mat('tb', '#f6ecd8', .22, coat=.5)
        for i in range(-5, 10):
            for j in range(-6, 12): box(i * 25 + .3, i * 25 + 24.7, j * 25 + .3, j * 25 + 24.7, -4, 0, a if (i + j) % 2 else b, g, .8)
        box(-300, 400, -300, 400, -6, -2, mat('grout', '#3a1512', .9), g)
        coin(47, h * .62, 34, 29, .3, (.42, -.34))
    elif n == '3': # face on, in front of a sunburst
        TILT = .12; h = 100 / math.cos(TILT); a, b = mat('ra', '#b91d1a', .35, coat=.4), mat('rb', '#f3e2bd', .4, coat=.3); box(-100, 200, -100, 200, -4, 0, a, g)
        for i in range(12):
            t, u = i / 12 * 6.28318 + .13, 6.28318 / 48; q = [(50, 50, 0)] + [(50 + 120 * math.cos(t + k * u), 50 + 120 * math.sin(t + k * u), 0) for k in (-1, 1)]
            add('ray', mesh_of([P(x, y, 0) for x, y, _ in q] + [P(x, y, 2) for x, y, _ in q], [(3, 4, 5), (0, 1, 4, 3), (1, 2, 5, 4), (2, 0, 3, 5)]), b, g, False)
        coin(50, 50, 14, 36, 0, (-.36, .1))
    else: # through between salt and pepper
        TILT = .78; h = 100 / math.cos(TILT); table('table-gingham.png', 150)
        for x, body, holes in ((21, '#f6f1e6', '#2a2a2c'), (79, '#26262a', '#e9e4d8')): k = 'sh' + holes; play_shaker(k, body, holes); group_at(k, x, h * .36, 1.5); GROUP.pop(k)
        coin(50, h * .7, 0, 25, .12)
    return 100, h


def from_above(w, h):
    """Looks almost straight down at the table from 0,0 to w,h. The picture is squashed by cos(TILT); post.py undoes that."""
    for o in [o for o in col.objects if o.type == 'LIGHT']: bpy.data.objects.remove(o)
    c, s = math.cos(TILT), math.sin(TILT); up, back = Vector((0, c, s)), Vector((0, -s, c))
    cam = bpy.data.cameras.new('c'); cam.type = 'ORTHO'; cam.ortho_scale = max(w, h * c) / 100; cam.clip_end = 200; o = bpy.data.objects.new('c', cam); col.objects.link(o); sc.camera = o
    pos = P(w / 2, h / 2) + back * 40; o.matrix_world = Matrix(((1, 0, 0, pos.x), (0, up.y, back.y, pos.y), (0, up.z, back.z, pos.z), (0, 0, 0, 1)))
    sc.render.resolution_x, sc.render.resolution_y = round(w * ppu), round(h * c * ppu); sc.render.film_transparent = True; sc.render.image_settings.color_mode = 'RGBA'
    # light and reflections from very far away, so that every cell gets exactly the same
    d = bpy.data.lights.new('l', 'SUN'); d.energy = 2.6; d.color = (1, .88, .72); d.angle = .3; o = bpy.data.objects.new('l', d); col.objects.link(o); o.rotation_euler = Vector((.5, -.62, -1)).to_track_quat('-Z', 'Y').to_euler()
    n, l = world.node_tree.nodes, world.node_tree.links; tc = n.new('ShaderNodeTexCoord'); total = None
    for way, near, far, tint in (((-.42, .5, .76), .80, .97, (3.2, 2.7, 2.1)), ((.3, .85, .5), .93, .995, (1.6, 1.4, 1.1)), ((0, -.3, -1), .2, .9, (.5, .46, .4)), ((.85, -.1, .35), .8, .98, (.25, .7, .8)), ((0, 1, .12), .86, .97, (1.5, .16, .1)), ((0, 0, 1), -1, 1, (.3, .3, .33))):
        q = Vector(way).normalized(); v = n.new('ShaderNodeVectorMath'); v.operation = 'DOT_PRODUCT'; v.inputs[1].default_value = q; l.new(tc.outputs['Generated'], v.inputs[0])
        m = n.new('ShaderNodeMapRange'); m.interpolation_type = 'SMOOTHSTEP'; m.inputs['From Min'].default_value = near; m.inputs['From Max'].default_value = far; l.new(v.outputs['Value'], m.inputs['Value'])
        t = n.new('ShaderNodeVectorMath'); t.operation = 'SCALE'; t.inputs[0].default_value = tint; l.new(m.outputs[0], t.inputs['Scale'])
        if total: a = n.new('ShaderNodeVectorMath'); l.new(total, a.inputs[0]); l.new(t.outputs[0], a.inputs[1]); total = a.outputs[0]
        else: total = t.outputs[0]
    l.new(total, bg.inputs[0]); bg.inputs[1].default_value = .8


# ---- light and camera
def light(kind, loc, energy, color, size, target=None, **kw):
    d = bpy.data.lights.new('l', kind); d.energy = energy; d.color = color
    if kind == 'AREA': d.shape = 'DISK'; d.size = size
    else: d.shadow_soft_size = size
    for k, v in kw.items(): setattr(d, k, v)
    o = bpy.data.objects.new('l', d); col.objects.link(o); o.location = P(*loc)
    if target: o.rotation_euler = (P(*target) - P(*loc)).to_track_quat('-Z', 'Y').to_euler()
    return o


light('SPOT', (330, 20, 384), 620, (1, .78, .5), .42, (320, 118, 0), spot_size=2.35, spot_blend=.65)
light('AREA', (-350, 520, 620), 330, (1, .87, .72), 4.5, (300, 100, -40)) # soft warm fill from the room
light('AREA', (1150, 420, 560), 130, (.42, .6, 1), 2.6, (420, 100, 0)) # cool street light
light('AREA', (500, WALL + 60, 180), 26, (1, .2, .16), 1.2, (420, 60, 0)) # neon spill
world = bpy.data.worlds.new('w'); sc.world = world; world.use_nodes = True
bg = next(x for x in world.node_tree.nodes if x.type == 'BACKGROUND'); bg.inputs[0].default_value = (.22, .26, .36, 1); bg.inputs[1].default_value = .35

c, s = math.cos(TURN), math.sin(TURN)
right, up = Vector((c, s, 0)), Vector((-.6 * s, .6 * c, .8)); back = right.cross(up)


def camera(centre, half, w, h):
    """centre: a table point; the frame reaches half = (left, right, up, down) units around it."""
    l, r, u, d = half
    cam = bpy.data.cameras.new('c'); cam.type = 'ORTHO'; cam.ortho_scale = max(l + r, u + d) / 100; cam.clip_end = 200
    o = bpy.data.objects.new('c', cam); col.objects.link(o); sc.camera = o
    pos = P(*centre) + right * ((r - l) / 200) + up * ((u - d) / 200) + back * 40
    o.matrix_world = Matrix((( right.x, up.x, back.x, pos.x), (right.y, up.y, back.y, pos.y), (right.z, up.z, back.z, pos.z), (0, 0, 0, 1)))
    sc.render.resolution_x, sc.render.resolution_y = round((l + r) * ppu), round((u + d) * ppu)


FRAME = (640, 820, 640, 620)
sc.render.engine = 'CYCLES'; cy = sc.cycles; cy.device = 'CPU'; cy.samples = samples; cy.use_denoising = True; cy.denoiser = 'OPENIMAGEDENOISE'
cy.use_adaptive_sampling = True; cy.adaptive_threshold = .015; cy.max_bounces = 10; cy.sample_clamp_indirect = 4; cy.caustics_reflective = False; cy.caustics_refractive = False
sc.view_settings.view_transform = 'AgX'; sc.view_settings.look = 'AgX - Medium High Contrast'; sc.view_settings.exposure = .35
sc.render.image_settings.file_format = 'PNG'; sc.render.filepath = out; sc.render.use_persistent_data = False
CENTRE = (W / 2, (H + BACK + FRONT) / 2, 0)


def hide(group, **flags):
    for o in GROUP.get(group, []):
        for k, v in flags.items(): setattr(o, k, v)


kind, _, arg = layer.partition(':')
if kind in ('room', 'things'):
    build_room(); build_bench(); build_lamp(); build_table(); build_things(); camera(CENTRE, FRAME, 0, 0)
    if kind == 'room': hide('things', visible_camera=False)
    else:
        sc.render.film_transparent = True; sc.render.image_settings.color_mode = 'RGBA'
        for g in ('room', 'lamp', 'table', 'mats'): hide(g, is_holdout=True)
        R = sc.render; R.use_border = True; R.border_min_x, R.border_max_x, R.border_min_y, R.border_max_y = .28, .71, .375, .68 # nothing to see elsewhere
elif kind == 'all':
    build_room(); build_bench(); build_lamp(); build_table(); build_things(); camera(CENTRE, FRAME, 0, 0)
elif kind in ('hand', 'shadow'):
    side, pose = arg.split('-'); at = (W * .14, H * .5) if side == 'L' else (W * .86, H * .5)
    build_room(); build_bench(); build_lamp(); build_table(); build_hand(side, pose == 'press')
    for o in GROUP['hand']: o.location = P(at[0], at[1], 5 if pose == 'press' else 12)
    f = (420, 130, 90, 430) if side == 'L' else (520, 110, 90, 430)
    camera((at[0], at[1], 0), f, 0, 0); sc.render.film_transparent = True; sc.render.image_settings.color_mode = 'RGBA'
    if kind == 'hand':
        for g in ('room', 'lamp', 'table', 'mats'): hide(g, visible_camera=False)
    else:
        hide('hand', visible_camera=False)
        for g in ('room', 'lamp', 'table', 'mats'): hide(g, visible_camera=False)
        box(-2000, 2600, -2000, 2600, -3, .2, mat('catch', (.8, .8, .8), .9), 'catch'); hide('catch', is_shadow_catcher=True); hide('table', hide_render=True); hide('mats', hide_render=True)
elif kind == 'coin':
    build_room(); build_lamp(); build_coin(arg)
    for o in GROUP['coin']: o.location = P(W / 2, H / 2, 0)
    camera((W / 2, H / 2, 0), (30, 30, 30, 24), 0, 0); sc.render.film_transparent = True; sc.render.image_settings.color_mode = 'RGBA'
    for g in ('room', 'lamp'): hide(g, visible_camera=False)

if kind in ('stage', 'purse', 'purseshadow'): # the purse stands on the same table, seen from a seat
    build_room(); build_bench(); build_table(); build_things(); hide('mats', hide_render=True)
    for o in GROUP['things']:
        if o.name.startswith('sheet') and max((o.matrix_world @ Vector(b)).y for b in o.bound_box) < -2: o.hide_render = True
    m = bpy.data.materials['top']; b = next(x for x in m.node_tree.nodes if x.type == 'BSDF_PRINCIPLED'); b.inputs['Base Color'].default_value = (.12, .42, .34, 1)
    light('AREA', (90, 330, 330), 70, (1, .85, .68), 1.4, (310, 70, 50)); light('AREA', (560, 20, 220), 35, (1, .45, .35), .8, (310, 70, 70))
    cam = bpy.data.cameras.new('c'); cam.lens = 62; cam.clip_end = 200; o = bpy.data.objects.new('c', cam); col.objects.link(o); sc.camera = o
    eye, aim = P(310, 640, 400), P(310, 40, 66); o.location = eye; o.rotation_euler = (aim - eye).to_track_quat('-Z', 'Y').to_euler()
    sc.render.resolution_x, sc.render.resolution_y = round(1600 * ppu), round(900 * ppu)
    if kind == 'stage': cam.dof.use_dof = True; cam.dof.focus_distance = (P(310, 70, 60) - eye).length; cam.dof.aperture_fstop = .35
    else:
        build_purse(float(arg)); sc.render.film_transparent = True; sc.render.image_settings.color_mode = 'RGBA'
        R = sc.render; R.use_border = True; R.border_min_x, R.border_max_x, R.border_min_y, R.border_max_y = .28, .72, .02, .78
        for g in ('room', 'table', 'things'): hide(g, visible_camera=False)
        if kind == 'purseshadow':
            hide('purse', visible_camera=False); box(-900, 1500, -300, 900, -3, .2, mat('catch', (.8, .8, .8), .9), 'catch'); hide('catch', is_shadow_catcher=True); hide('table', hide_render=True); hide('things', hide_render=True)

for o in col.objects:
    if o.type == 'MESH' and o.data.materials and o.data.materials[0].name == 'glass': o.visible_shadow = False # let light into the glass
if kind == 'icon' and not arg:
    top = mat('laminate', '#5fc4a8', .55); box(-900, 900, -900, 900, -10, 0, top, 'icon')
    pm = mat('board', '#fff6e4', .6); box(-900, -17, -900, 900, 0, .9, pm, 'icon'); box(-24, -20, -900, 900, .9, 1, mat('trim', '#d23c32', .5), 'icon')
    build_coin('gold', 40); GROUP['coin'][0].location = P(5, 0, 1); GROUP['coin'][0].rotation_euler = (0, 0, TURN); GROUP['coin'][0].scale = (1, 1, 1.7)
    for o in [o for o in col.objects if o.type == 'LIGHT']: bpy.data.objects.remove(o)
    light('AREA', (-160, -160, 260), 70, (1, .9, .76), 1.2, (0, 0, 0)); light('AREA', (260, 120, 160), 22, (.6, .75, 1), 1.6, (0, 0, 0)); light('AREA', (0, -330, 120), 40, (1, .85, .7), 2.4, (0, 0, 0))
    camera((4, 0, 0), (50, 50, 50, 50), 0, 0)
if kind.startswith('play') or kind == 'reward' or (kind == 'icon' and arg): # play:things, play:bars, play:napkin, play:coin-gold, play:table; playshadow:<same>
    if kind == 'reward': size = build_reward(arg)
    elif kind == 'icon': size = build_icon(arg)
    elif arg.startswith('coin'):
        for i in range(16):
            build_coin(arg[5:]); GROUP['c'] = GROUP.pop('coin'); group_at('c', i % 4 * 180 + 90, i // 4 * 180 + 90, 75 / 22, -i / 16 * 2 * math.pi); GROUP.setdefault('play', []).extend(GROUP.pop('c'))
        size = 720, 720
    elif arg == 'table':
        o = rounded(30, 830, 30, 400, 16); slab(o, [(0, -20), (8, -18), (9, -8), (9, -3), (8, .2), (5.5, 1.6), (2.6, 1.8), (.6, 1), (0, 0)], steel, 'play', 'edge'); slab(o, [(-.2, -1), (-.2, .15)], mat('top', (.8, .8, .8), .9), 'play', 'top'); size = 860, 430
    else: size = {'things': build_play, 'bars': build_bars, 'napkin': build_napkin, 'card': build_card, 'floor': build_floor, 'rail': build_rail}[arg]()
    from_above(*size)
    if arg == 'table': light('SPOT', (430, 150, 420), 260, (1, .82, .6), .5, (430, 215, 0), spot_size=2, spot_blend=1); bg.inputs[1].default_value = .5
    if kind == 'playshadow':
        hide('play', visible_camera=False); box(-900, 2400, -900, 1800, -3, 0, mat('catch', (.8, .8, .8), .9), 'catch'); hide('catch', is_shadow_catcher=True)
if 'ZOOM' in os.environ:
    x, y, z, q = map(float, os.environ['ZOOM'].split(',')); camera((x, y, z), (q, q, q * .7, q * .7), 0, 0)
bpy.ops.render.render(write_still=True)
