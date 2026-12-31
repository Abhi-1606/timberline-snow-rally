# Builds the game's people with MPFB 2 (MakeHuman for Blender). MPFB's bodies and every MakeHuman asset used here are
# CC0; the clothes MakeHuman has no CC0 version of are made by this script from the body itself.
#
#   blender -b --factory-startup -P assets/source/blender/build_people.py -- [out folder | -] [rest.json | -] [ids...]
#
# Needs MPFB 2 installed in Blender, and the CC0 asset packs makehuman_system_assets, hats02, pants01, shirts01 and
# shoes01 unpacked into MPFB's user data folder (see docs/ART.md, People).
#
# Each character is an MPFB body with the "game_engine" rig (the game skeleton's bone names), turned into the game
# skeleton's T-pose so the shared animation clips fit, then dressed:
#   * CC0 MakeHuman clothes, fitted by MPFB: the full-face helmet, ankle boots, wool and cargo trousers, the sweater;
#   * clothes made here as their own meshes, offset from the body with real thickness, hems, collars and quilting:
#     winter jackets with a hood roll, hi-vis jackets and work trousers with reflective bands, one-piece rally and rescue
#     suits with collars, gloves with cuffs, beanies with a folded brim, scarves, and short, cropped or bob hair.
# Every vertex carries _REGION (the clothing region timberline-people.js recolours) and a colour with the baked skin
# texture or the cloth's light and shade. Parts a look can leave off are their own meshes: Hair, Hat and Scarf.
# Out defaults to blender/people/; people-rest.json (the default rest) holds the game skeleton's joints in glTF axes.

import bpy, bmesh, sys, os, json, math, random, importlib, addon_utils
from mathutils import Vector, Matrix

REGION = dict(skin=0, torso=1, sleeves=2, trousers=3, boots=4, gloves=5, hat=6, hair=7, eyes=8, trim=9, collar=10, face=11, head=12)
REGION_SCALE = 16

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = argv[0] if argv and argv[0] != '-' else os.path.join(HERE, 'people')
# Bone directions of the T-pose the game's clips are retargeted to (from the Universal Base Characters skeleton).
REST = json.load(open(argv[1] if len(argv) > 1 and argv[1] != '-' else os.path.join(HERE, 'people-rest.json')))
ONLY = set(argv[2:])

mod = next(m.__name__ for m in addon_utils.modules() if m.__name__.endswith('.mpfb'))
addon_utils.enable(mod, default_set=True)
HS = importlib.import_module(mod + '.services.humanservice').HumanService
DATA = importlib.import_module(mod + '.services.locationservice').LocationService.get_user_data('')

TORSO = {'pelvis', 'spine_01', 'spine_02', 'spine_03', 'clavicle_l', 'clavicle_r'}
ARM = {'upperarm_l', 'upperarm_r', 'lowerarm_l', 'lowerarm_r'}
LEG = {'thigh_l', 'thigh_r', 'calf_l', 'calf_r'}
FOOT = {'foot_l', 'foot_r', 'ball_l', 'ball_r'}


def gl_to_blender(v):
    return Vector((v[0], -v[2], v[1]))


def clear():
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o, do_unlink=True)
    for block in (bpy.data.meshes, bpy.data.armatures, bpy.data.materials, bpy.data.images):
        for item in list(block):
            if item.users == 0:
                block.remove(item)


def asset(kind, name, ext):
    return os.path.join(DATA, kind, name, name + ext)


def bake_modifiers(obj, keep_armature=False):
    """Replaces an object's mesh with the result of its modifiers, keeping vertex groups."""
    deps = bpy.context.evaluated_depsgraph_get()
    saved = [m for m in obj.modifiers if m.type == 'ARMATURE'] if keep_armature else []
    for m in saved:
        m.show_viewport = False
    deps.update()
    ev = obj.evaluated_get(deps)
    mesh = bpy.data.meshes.new_from_object(ev, preserve_all_data_layers=True, depsgraph=deps)
    old = obj.data
    obj.modifiers.clear()
    obj.data = mesh
    if old.users == 0:
        bpy.data.meshes.remove(old)


# --- Body, rig and the game's rest pose -----------------------------------------------------------------------------


def t_pose(rig, meshes):
    """Turns every bone the game skeleton has towards the same child as in its rest pose, and makes that the rest."""
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode='POSE')
    names = {'Root': 'root', 'head': 'Head'}
    order = []

    def walk(b):
        order.append(b)
        for c in b.children:
            walk(c)

    for b in rig.pose.bones:
        if b.parent is None:
            walk(b)
    for pb in order:
        info = REST.get(names.get(pb.name, pb.name)) if REST else None
        if not info or 'leaf' in info['child']:
            continue
        child = next((c for c in pb.children if names.get(c.name, c.name) == info['child']), None)
        if child is None:
            continue
        bpy.context.view_layer.update()
        head = rig.matrix_world @ pb.head
        now = (rig.matrix_world @ child.head) - head
        want = gl_to_blender(info['toward']) - gl_to_blender(info['head'])
        if now.length < 1e-6 or want.length < 1e-6:
            continue
        turn = now.normalized().rotation_difference(want.normalized()).to_matrix().to_4x4()
        moved = Matrix.Translation(head) @ turn @ Matrix.Translation(-head) @ (rig.matrix_world @ pb.matrix)
        pb.matrix = rig.matrix_world.inverted() @ moved
    bpy.context.view_layer.update()
    bpy.ops.object.mode_set(mode='OBJECT')
    for m in meshes:
        bake_modifiers(m)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode='POSE')
    bpy.ops.pose.armature_apply(selected=False)
    bpy.ops.object.mode_set(mode='OBJECT')
    for m in meshes:
        m.parent = rig
        m.matrix_parent_inverse = rig.matrix_world.inverted()
        a = m.modifiers.new('Armature', 'ARMATURE')
        a.object = rig


def landmarks(rig, body):
    w = rig.matrix_world
    head = lambda n: w @ rig.data.bones[n].head_local
    zs = [v.co.z for v in body.data.vertices]
    top = max(zs)
    return dict(
        pelvis=head('pelvis').z,
        neck=head('neck_01').z,
        skull=head('head').z,
        top=top,
        shoulder=abs(head('upperarm_l').x),
        elbow=abs(head('lowerarm_l').x),
        wrist=abs(head('hand_l').x),
        knee=head('calf_l').z,
        ankle=head('foot_l').z,
        head_y=head('head').y,
    )


def dominant(obj):
    """The bone with the most weight on each vertex."""
    names = {g.index: g.name for g in obj.vertex_groups}
    out = []
    for v in obj.data.vertices:
        best, bw = None, 0.0
        for g in v.groups:
            n = names.get(g.group, '')
            if n.startswith(('Delete', 'joint', 'helper', 'mhmask')):
                continue
            if g.weight > bw:
                best, bw = n, g.weight
        out.append(best or '')
    return out


# --- Clothes made from the body -------------------------------------------------------------------------------------


def shell(body, name, keep, thickness, *, rim=0.9, bulge=None, region=None, edge=None, drape=0):
    """A garment: the body's faces where keep(vertex index) holds for all corners, pushed out along the normals by
    thickness (plus bulge(co) if given), with the open edges turned back towards the body as hems. Vertex groups come
    with the copied vertices, so the garment moves with the same bones."""
    me = body.data
    bm = bmesh.new()
    bm.from_mesh(me)
    bm.verts.ensure_lookup_table()
    normals = [v.normal.copy() for v in me.vertices]
    index = bm.verts.layers.int.new('src')
    for v in bm.verts:
        v[index] = v.index
    drop = [f for f in bm.faces if not all(keep(v.index) for v in f.verts)]
    bmesh.ops.delete(bm, geom=drop, context='FACES_ONLY')
    loose = [v for v in bm.verts if not v.link_faces]
    bmesh.ops.delete(bm, geom=loose, context='VERTS')
    bm.verts.ensure_lookup_table()
    for v in bm.verts:
        n = normals[v[index]]
        push = thickness + (bulge(v.co) if bulge else 0.0)
        v.co = v.co + n * push
    # Drape: cloth spans hollows instead of following every curve of the body. Smooth the inside of the shell, then
    # push back out anything that sank closer to the body than most of the garment's thickness.
    if drape:
        rest = [me.vertices[i].co.copy() for i in range(len(me.vertices))]
        inner = [v for v in bm.verts if not v.is_boundary]
        for _ in range(drape):
            bmesh.ops.smooth_vert(bm, verts=inner, factor=0.5, use_axis_x=True, use_axis_y=True, use_axis_z=True)
            for v in inner:
                n = normals[v[index]]
                gap = (v.co - rest[v[index]]).dot(n)
                if gap < thickness * 0.7:
                    v.co = v.co + n * (thickness * 0.7 - gap)
    # Open edges follow the body's triangles; edge(co) gives where a hem should really run, for a clean line.
    if edge:
        for v in {v for e in bm.edges if e.is_boundary for v in e.verts}:
            moved = edge(v.co)
            if moved is not None:
                v.co = moved
    # Hems: every open edge gets a turned-back strip of the garment's thickness.
    edges = [e for e in bm.edges if e.is_boundary]
    if edges and rim:
        made = bmesh.ops.extrude_edge_only(bm, edges=edges)['geom']
        for v in (g for g in made if isinstance(g, bmesh.types.BMVert)):
            n = normals[v[index]] if v[index] < len(normals) else Vector((0, 0, 0))
            v.co = v.co - n * thickness * rim
    out = bpy.data.meshes.new(name)
    bm.to_mesh(out)
    bm.free()
    obj = bpy.data.objects.new(name, out)
    bpy.context.collection.objects.link(obj)
    # The copy keeps the body's vertex groups (weights), stored on the mesh; the object needs the names.
    for g in body.vertex_groups:
        obj.vertex_groups.new(name=g.name)
    obj.matrix_world = body.matrix_world.copy()
    obj['region'] = region
    for v in out.polygons:
        v.use_smooth = True
    return obj


def hull2d(pts):
    pts = sorted(set(pts))
    if len(pts) < 3:
        return pts
    cross = lambda o, a, b: (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
    lo, hi = [], []
    for p in pts:
        while len(lo) >= 2 and cross(lo[-2], lo[-1], p) <= 0:
            lo.pop()
        lo.append(p)
    for p in reversed(pts):
        while len(hi) >= 2 and cross(hi[-2], hi[-1], p) <= 0:
            hi.pop()
        hi.append(p)
    return lo[:-1] + hi[:-1]


def ray_to_hull(c, d, hull):
    """Distance from c along unit d to the edge of a convex polygon around it."""
    best = None
    for i in range(len(hull)):
        a, b = hull[i], hull[(i + 1) % len(hull)]
        ex, ey = b[0] - a[0], b[1] - a[1]
        den = d[0] * ey - d[1] * ex
        if abs(den) < 1e-9:
            continue
        t = ((a[0] - c[0]) * ey - (a[1] - c[1]) * ex) / den
        u = ((a[0] - c[0]) * d[1] - (a[1] - c[1]) * d[0]) / den
        if t > 0 and -1e-6 <= u <= 1 + 1e-6:
            best = t if best is None else min(best, t)
    return best


def hang(obj, L, front, *, fall=0.45, most=0.08):
    """Cloth over the torso: in each level slice it spans the hollows to the slice's convex outline, and at the front
    it hangs down from what sticks out (the chest, a belly) instead of following the body back in underneath. front is
    the sign of y the person faces. Only the torso between the hem and the armpits moves, by at most `most` metres."""
    dom = dominant(obj)
    co = [v.co for v in obj.data.vertices]
    top = L['neck'] - 0.04
    torso = [i for i, b in enumerate(dom) if b in TORSO and co[i].z < top and abs(co[i].x) < L['shoulder'] - 0.02]
    if not torso:
        return
    moved = {i: co[i].copy() for i in torso}
    # Hanging: per 2 cm column across the front, nothing tucks back faster than `fall` (metres in per metre down).
    cols = {}
    for i in torso:
        if (co[i].y - L['head_y']) * front > -0.02:
            cols.setdefault(round(co[i].x / 0.02), []).append(i)
    for ids in cols.values():
        ids.sort(key=lambda i: -co[i].z)
        reach, at = None, None
        for i in ids:
            f = co[i].y * front
            if reach is not None:
                floor = reach - fall * (at - co[i].z)
                if f < floor:
                    moved[i].y = floor * front
                    f = floor
            if reach is None or f - (reach - fall * (at - co[i].z)) >= 0:
                reach, at = f, co[i].z
    # Spanning: per 1.5 cm slice, out to the convex outline.
    rows = {}
    for i in torso:
        rows.setdefault(round(co[i].z / 0.015), []).append(i)
    for ids in rows.values():
        pts = [(moved[i].x, moved[i].y) for i in ids]
        hull = hull2d(pts)
        if len(hull) < 3:
            continue
        cx = sum(p[0] for p in pts) / len(pts)
        cy = sum(p[1] for p in pts) / len(pts)
        for i in ids:
            dx, dy = moved[i].x - cx, moved[i].y - cy
            r = math.hypot(dx, dy)
            if r < 1e-6:
                continue
            t = ray_to_hull((cx, cy), (dx / r, dy / r), hull)
            if t and t > r:
                moved[i].x = cx + dx / r * t
                moved[i].y = cy + dy / r * t
    # Spread the moves over neighbouring vertices so the cloth stays smooth, then apply them.
    n = len(co)
    shift = [Vector((0, 0, 0)) for _ in range(n)]
    for i, m in moved.items():
        shift[i] = m - co[i]
    near = [[] for _ in range(n)]
    for e in obj.data.edges:
        a, b = e.vertices
        near[a].append(b)
        near[b].append(a)
    for _ in range(6):
        nxt = [None] * n
        for i in moved:
            ring = [shift[j] for j in near[i] if j in moved] + [shift[i]] * 2
            nxt[i] = sum(ring, Vector((0, 0, 0))) / len(ring)
        for i in moved:
            # A smoothed move never goes into the body: keep at least what each vertex needed itself.
            shift[i] = Vector((max(nxt[i].x, shift[i].x) if shift[i].x > 0 else min(nxt[i].x, shift[i].x) if shift[i].x < 0 else nxt[i].x,
                               nxt[i].y if abs(nxt[i].y) > abs(shift[i].y) else shift[i].y, nxt[i].z))
    for i in moved:
        d = shift[i]
        if d.length > most:
            d = d * (most / d.length)
        obj.data.vertices[i].co = co[i] + d


def select(body, dom, rule):
    co = [v.co for v in body.data.vertices]
    return lambda i: rule(dom[i], co[i])


def jacket_rule(L, hem, cuff):
    def rule(bone, c):
        if bone in TORSO:
            return c.z > hem
        if bone in ARM:
            return abs(c.x) < cuff
        if bone == 'neck_01':
            return c.z < L['neck'] + 0.035
        return False

    return rule


def trousers_rule(L, top, bottom):
    def rule(bone, c):
        if bone in TORSO:
            return c.z < top and c.z > L['pelvis'] - 0.25
        if bone in LEG:
            return c.z > bottom
        if bone in FOOT:
            return c.z > bottom
        return False

    return rule


def collar(obj, height, out, region_band):
    """Turns the garment's highest open edge loop up into a collar (or a rolled hood when out is large)."""
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    band = bm.verts.layers.int.get('band') or bm.verts.layers.int.new('band')
    edges = [e for e in bm.edges if e.is_boundary]
    if not edges:
        bm.free()
        return
    zs = sorted(set(round((e.verts[0].co.z + e.verts[1].co.z) / 2, 2) for e in edges))
    top = max(zs)
    ring = [e for e in edges if (e.verts[0].co.z + e.verts[1].co.z) / 2 > top - 0.06]
    centre = sum((v.co for e in ring for v in e.verts), Vector()) / (2 * len(ring))
    made = bmesh.ops.extrude_edge_only(bm, edges=ring)['geom']
    new = [g for g in made if isinstance(g, bmesh.types.BMVert)]
    for v in new:
        d = Vector((v.co.x - centre.x, v.co.y - centre.y, 0))
        back = max(0.0, (v.co.y - centre.y) / 0.08)
        v.co = v.co + d.normalized() * out * (0.5 + back) + Vector((0, 0, height * (1 - 0.3 * back)))
    for v in new:
        v[band] = 1
    bm.to_mesh(obj.data)
    bm.free()


def puffer(c, L):
    """Horizontal quilting on a winter jacket: soft ridges every 9 cm."""
    return 0.006 * max(0.0, math.cos(2 * math.pi * (c.z - L['pelvis']) / 0.09)) ** 2


# --- Hair, hats and scarves ------------------------------------------------------------------------------------------


def smoothstep(a, b, x):
    t = max(0.0, min(1.0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def head_drop(L, front, back, side=None):
    """How far below the top of the head a hairline or a hat's edge runs at a point: front at the forehead, back at the
    nape, and side over the ears, blended smoothly so the edge is one clean curve that never dips beside the eyes."""

    def drop(c):
        d = front + (back - front) * smoothstep(L['head_y'] - 0.07, L['head_y'] + 0.07, c.y)
        if side is not None:
            k = smoothstep(0.045, 0.072, abs(c.x)) * smoothstep(L['head_y'] - 0.05, L['head_y'] - 0.005, c.y)
            d = max(d, d + (side - d) * k)
        return d

    return drop


def head_rule(L, front, back, side=None):
    """Head vertices above the line head_drop gives."""
    drop = head_drop(L, front, back, side)

    def rule(bone, c):
        return bone in ('head', 'neck_01') and c.z > L['top'] - drop(c)

    return rule


def head_edge(L, front, back, side=None):
    drop = head_drop(L, front, back, side)
    return lambda c: Vector((c.x, c.y, L['top'] - drop(c))) if c.z < L['top'] - drop(c) + 0.03 else None


def brim(obj, up, out, centre):
    """A beanie's turned-up cuff: the lower edge folded outwards and up around the head."""
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    edges = [e for e in bm.edges if e.is_boundary]
    made = bmesh.ops.extrude_edge_only(bm, edges=edges)['geom']
    for v in (g for g in made if isinstance(g, bmesh.types.BMVert)):
        d = Vector((v.co.x - centre.x, v.co.y - centre.y, 0)).normalized()
        v.co = v.co + d * out + Vector((0, 0, up))
    made = bmesh.ops.extrude_edge_only(bm, edges=[e for e in bm.edges if e.is_boundary])['geom']
    for v in (g for g in made if isinstance(g, bmesh.types.BMVert)):
        d = Vector((v.co.x - centre.x, v.co.y - centre.y, 0)).normalized()
        v.co = v.co - d * out * 0.8
    bm.to_mesh(obj.data)
    bm.free()


def bob(obj, L, length):
    """Lets the lower edge of a hair shell fall straight down at the sides and back, as a bob or longer cut."""
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    edges = [e for e in bm.edges if e.is_boundary]
    made = bmesh.ops.extrude_edge_only(bm, edges=edges)['geom']
    for v in (g for g in made if isinstance(g, bmesh.types.BMVert)):
        front = v.co.y < L['head_y'] - 0.07 and abs(v.co.x) < 0.05
        if not front:
            v.co = v.co + Vector((v.co.x * 0.12, 0.01, -length))
    bm.to_mesh(obj.data)
    bm.free()


def scarf(body, dom, L):
    s = shell(body, 'Scarf', select(body, dom, lambda b, c: b == 'neck_01' or (b in TORSO and c.z > L['neck'] - 0.05)), 0.024,
              bulge=lambda c: 0.006 * math.sin(c.z * 90) ** 2, region='collar')
    # A tail hanging down the chest on one side.
    bm = bmesh.new()
    bm.from_mesh(s.data)
    front = [v.co for v in bm.verts if v.co.y < L['head_y'] - 0.06]
    if front:
        y = min(c.y for c in front) - 0.01
        z0 = L['neck'] - 0.05
        verts = [bm.verts.new(Vector(p)) for p in [(0.03, y, z0), (0.11, y, z0), (0.10, y - 0.01, z0 - 0.32), (0.035, y - 0.01, z0 - 0.33),
                                                   (0.03, y + 0.02, z0), (0.11, y + 0.02, z0), (0.10, y + 0.01, z0 - 0.32), (0.035, y + 0.01, z0 - 0.33)]]
        for f in [(0, 1, 2, 3), (7, 6, 5, 4), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)]:
            bm.faces.new([verts[i] for i in f])
        deform = bm.verts.layers.deform.verify()
        neck = s.vertex_groups.find('neck_01')
        chest = s.vertex_groups.find('spine_03')
        for v in verts:
            v[deform][chest] = 0.8
            v[deform][neck] = 0.2
    bm.to_mesh(s.data)
    bm.free()
    return s


# --- Regions and colours ---------------------------------------------------------------------------------------------


def sample_image(img):
    w, h = img.size
    px = list(img.pixels[:])

    def at(u, v):
        x = min(w - 1, max(0, int((u % 1.0) * w)))
        y = min(h - 1, max(0, int((v % 1.0) * h)))
        i = (y * w + x) * 4
        return px[i:i + 3]

    return at


def texture_of(obj):
    for mat in obj.data.materials:
        if mat and mat.use_nodes:
            for n in mat.node_tree.nodes:
                if n.type == 'TEX_IMAGE' and n.image and ('diffuse' in n.image.name.lower() or 'normal' not in n.image.name.lower()):
                    return n.image
    return None


def paint(obj, region_of, colour_of):
    """Writes _REGION and the colour attribute, both per vertex."""
    me = obj.data
    if '_REGION' in me.attributes:
        me.attributes.remove(me.attributes['_REGION'])
    reg = me.attributes.new('_REGION', 'FLOAT', 'POINT')
    col = me.color_attributes.new('Color', 'FLOAT_COLOR', 'POINT')
    me.color_attributes.active_color = col
    for v in me.vertices:
        reg.data[v.index].value = region_of(v) / REGION_SCALE
        c = colour_of(v)
        col.data[v.index].color = (c[0], c[1], c[2], 1.0)


def vertex_uvs(obj):
    me = obj.data
    uv = me.uv_layers.active
    out = [None] * len(me.vertices)
    if uv:
        for loop in me.loops:
            out[loop.vertex_index] = uv.data[loop.index].uv.copy()
    return out


def cloth_shade(obj):
    """Light and shade for cloth: darker in folds and under overhangs, from how much the surface curves inwards."""
    me = obj.data
    bm = bmesh.new()
    bm.from_mesh(me)
    bm.verts.ensure_lookup_table()
    shade = []
    for v in bm.verts:
        if not v.link_edges:
            shade.append(0.85)
            continue
        mean = sum((e.other_vert(v).co for e in v.link_edges), Vector()) / len(v.link_edges)
        concave = (mean - v.co).dot(v.normal)
        shade.append(max(0.62, min(1.0, 0.9 - concave * 30)))
    bm.free()
    return shade


def material(name, rgb):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.diffuse_color = (*rgb, 1)
    return m


# --- Characters ------------------------------------------------------------------------------------------------------

OUTFITS = {
    # Spectators: winter jacket, CC0 trousers and boots; each spectator character has its own beanie and scarf choice.
    'spectator': dict(cc0=['toigo_ankle_boots_{s}'], jacket='puffer', trousers=None),
    # Marshals and recovery and rescue crews: hi-vis jacket and work trousers with reflective bands, gloves, a beanie.
    'crew': dict(cc0=['toigo_ankle_boots_{s}'], jacket='hivis', trousers='work', gloves=True, hat=True),
    # Drivers and co-drivers: one-piece rally suit, gloves and the CC0 full-face helmet.
    'driver': dict(cc0=['toigo_ankle_boots_{s}', 'culturalibre_motorcycle_helmet'], suit=True, gloves=True),
}

CHARACTERS = [
    dict(id='person-male', sex='male', outfit='spectator', hair='short', skin='middleage_caucasian_male', cc0=['toigo_wool_pants'], hat=True, scarf=True,
         macro=dict(gender=1.0, age=0.5, muscle=0.5, weight=0.55, height=0.5, race={'african': 0.2, 'asian': 0.2, 'caucasian': 0.6})),
    dict(id='person-male-2', sex='male', outfit='spectator', hair='crop', skin='old_caucasian_male', cc0=['cortu_cargo_pants'], hat=False, scarf=True,
         macro=dict(gender=1.0, age=0.85, muscle=0.35, weight=0.75, height=0.42, race={'african': 0.1, 'asian': 0.5, 'caucasian': 0.4})),
    dict(id='person-female', sex='female', outfit='spectator', hair='bob', skin='young_caucasian_female', cc0=['toigo_wool_pants'], hat=True, scarf=False,
         macro=dict(gender=0.0, age=0.45, muscle=0.5, weight=0.5, height=0.5, race={'african': 0.2, 'asian': 0.3, 'caucasian': 0.5})),
    dict(id='person-female-2', sex='female', outfit='spectator', hair='long', skin='middleage_african_female', cc0=['cortu_cargo_pants'], hat=True, scarf=True,
         macro=dict(gender=0.0, age=0.6, muscle=0.45, weight=0.68, height=0.45, race={'african': 0.7, 'asian': 0.1, 'caucasian': 0.2})),
    dict(id='person-crew-male', sex='male', outfit='crew', hair='crop', skin='middleage_african_male',
         macro=dict(gender=1.0, age=0.55, muscle=0.62, weight=0.6, height=0.55, race={'african': 0.5, 'asian': 0.1, 'caucasian': 0.4})),
    dict(id='person-crew-female', sex='female', outfit='crew', hair='bob', skin='young_asian_female',
         macro=dict(gender=0.0, age=0.42, muscle=0.55, weight=0.5, height=0.5, race={'african': 0.1, 'asian': 0.6, 'caucasian': 0.3})),
    dict(id='person-driver-male', sex='male', outfit='driver', hair='crop', skin='young_caucasian_male',
         macro=dict(gender=1.0, age=0.4, muscle=0.6, weight=0.5, height=0.52, race={'african': 0.2, 'asian': 0.2, 'caucasian': 0.6})),
    dict(id='person-driver-female', sex='female', outfit='driver', hair='bob', skin='young_caucasian_female2',
         macro=dict(gender=0.0, age=0.38, muscle=0.55, weight=0.45, height=0.5, race={'african': 0.2, 'asian': 0.3, 'caucasian': 0.5})),
]


def build(spec):
    clear()
    outfit = OUTFITS[spec['outfit']]
    macro = dict(proportions=0.5, cupsize=0.5, firmness=0.5, **spec['macro'])
    body = HS.create_human(macro_detail_dict=macro)
    HS.add_builtin_rig(body, 'game_engine')
    rig = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
    proxy = HS.add_mhclo_asset(asset('proxymeshes', spec['sex'] + '_generic', '.proxy'), body, asset_type='Proxymeshes', subdiv_levels=0)
    HS.set_character_skin(asset('skins', spec['skin'], '.mhmat'), body, bodyproxy=proxy, skin_type='MAKESKIN')
    eyes = HS.add_mhclo_asset(asset('eyes', 'low-poly', '.mhclo'), body, asset_type='Eyes', subdiv_levels=0)
    worn = []
    for name in outfit['cc0'] + spec.get('cc0', []):
        name = name.format(s=spec['sex'])
        worn.append(HS.add_mhclo_asset(asset('clothes', name, '.mhclo'), body, asset_type='Clothes', subdiv_levels=0))
    meshes = [proxy, eyes] + worn
    t_pose(rig, meshes)
    L = landmarks(rig, proxy)
    # Which way along y the person faces: the foot bone points to the toes.
    foot = rig.data.bones['foot_l']
    front = 1 if (rig.matrix_world @ foot.tail_local).y > (rig.matrix_world @ foot.head_local).y else -1
    dom = dominant(proxy)
    made = []
    covered = set()

    def cover(rule):
        for i, v in enumerate(proxy.data.vertices):
            if rule(dom[i], v.co):
                covered.add(i)

    hem, cuff = L['pelvis'] - 0.07, L['wrist'] - 0.015
    if outfit.get('suit'):
        rule_top = jacket_rule(L, L['pelvis'] - 0.3, cuff)
        rule_leg = trousers_rule(L, L['pelvis'] + 0.2, L['ankle'] + 0.09)
        rule = lambda b, c: rule_top(b, c) or rule_leg(b, c)
        made.append(shell(proxy, 'Suit', select(proxy, dom, rule), 0.011, region='suit', drape=8))
        hang(made[-1], L, front, fall=0.6, most=0.05)
        collar(made[-1], 0.035, 0.004, 'collar')
        cover(rule)
    if outfit.get('jacket'):
        kind = outfit['jacket']
        rule = jacket_rule(L, hem - (0.06 if kind == 'puffer' else 0.02), cuff)
        bulge = (lambda c: puffer(c, L)) if kind == 'puffer' else None
        jh = hem - (0.06 if kind == 'puffer' else 0.02)
        straight = lambda c, jh=jh: Vector((c.x, c.y, jh)) if c.z < L['pelvis'] + 0.02 else Vector((math.copysign(cuff, c.x), c.y, c.z)) if abs(c.x) > cuff - 0.03 else None
        made.append(shell(proxy, 'Jacket', select(proxy, dom, rule), 0.026 if kind == 'puffer' else 0.017, bulge=bulge, region=kind, edge=straight, drape=14))
        hang(made[-1], L, front)
        collar(made[-1], 0.05 if kind == 'puffer' else 0.035, 0.022 if kind == 'puffer' else 0.006, 'collar')
        cover(rule)
    if outfit.get('trousers') == 'work':
        rule = trousers_rule(L, L['pelvis'] + 0.09, L['ankle'] + 0.08)
        made.append(shell(proxy, 'Trousers', select(proxy, dom, rule), 0.013, region='work', drape=6))
        cover(rule)
    if outfit.get('gloves'):
        rule = lambda b, c: (b.startswith(('hand', 'index', 'middle', 'ring', 'pinky', 'thumb'))) or (b in ARM and abs(c.x) > cuff - 0.05)
        made.append(shell(proxy, 'Gloves', select(proxy, dom, rule), 0.004, region='gloves'))
        cover(rule)
    if any('pants' in n for n in spec.get('cc0', [])):
        cover(trousers_rule(L, L['pelvis'] + 0.05, L['ankle'] + 0.13))
    # The scalp is always under hair or a hat (or a helmet), so it goes too.
    cover(head_rule(L, 0.06, 0.12))
    # Hair, then the hideable beanie and scarf.
    style = spec['hair']
    if style in ('short', 'crop'):
        back = 0.16 if style == 'short' else 0.13
        hair = shell(proxy, 'Hair', select(proxy, dom, head_rule(L, 0.075, back, 0.1)), 0.009 if style == 'short' else 0.005, edge=head_edge(L, 0.075, back, 0.1),
                     bulge=lambda c: 0.004 * (0.5 + 0.5 * math.sin(c.x * 140 + c.y * 90)), region='hair')
    else:
        hair = shell(proxy, 'Hair', select(proxy, dom, head_rule(L, 0.07, 0.15, 0.1)), 0.014, edge=head_edge(L, 0.07, 0.15, 0.1),
                     bulge=lambda c: 0.003 * math.sin(c.x * 120) ** 2, region='hair')
        bob(hair, L, 0.07 if style == 'bob' else 0.17)
    made.append(hair)
    if spec.get('hat', outfit.get('hat')):
        hat_centre = Vector((0, L['head_y'], 0))
        made.append(shell(proxy, 'Hat', select(proxy, dom, head_rule(L, 0.085, 0.125, 0.105)), 0.02, edge=head_edge(L, 0.085, 0.125, 0.105),
                          bulge=lambda c: 0.012 * max(0.0, 1 - (L['top'] - c.z) / 0.05) + 0.003 * math.sin(math.atan2(c.x, c.y) * 18) ** 2, region='hat'))
        brim(made[-1], 0.032, 0.007, hat_centre)
    if spec.get('scarf', outfit.get('scarf')):
        made.append(scarf(proxy, dom, L))
    # The body under the clothes is never seen: remove it, keeping a ring of faces at every hem.
    bm = bmesh.new()
    bm.from_mesh(proxy.data)
    bm.verts.ensure_lookup_table()
    edge_ring = set()
    for v in bm.verts:
        if v.index in covered and any(e.other_vert(v).index not in covered for e in v.link_edges):
            edge_ring.add(v.index)
    deep = covered - edge_ring
    gone = [f for f in bm.faces if all(v.index in deep for v in f.verts)]
    bmesh.ops.delete(bm, geom=gone, context='FACES_ONLY')
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
    bm.to_mesh(proxy.data)
    bm.free()
    # Everything is joined into one mesh at the end, so a person is one draw call. Short hair under a beanie, and any hair under a helmet, is never seen.
    hatted = any(g.name == 'Hat' for g in made) and spec['hair'] in ('short', 'crop')
    for g in [g for g in made if g.name == 'Hair' and (hatted or spec['outfit'] == 'driver')]:
        made.remove(g)
        bpy.data.objects.remove(g, do_unlink=True)
    # Thin everything to the triangle budget before painting, so clothing regions keep clean edges (decimating after
    # painting drags one region's colour across another's triangles). Garments lose about a third, heavy CC0 pieces are
    # cut to 2,400 triangles, and the body takes up what is left of 23,500 for everything a person can show.
    tris_of = lambda o: sum(len(p.vertices) - 2 for p in o.data.polygons)

    def decimate(o, ratio):
        d = o.modifiers.new('Decimate', 'DECIMATE')
        d.ratio = ratio
        bpy.context.view_layer.objects.active = o
        with bpy.context.temp_override(object=o):
            bpy.ops.object.modifier_move_to_index(modifier='Decimate', index=0)
            bpy.ops.object.modifier_apply(modifier='Decimate')

    for g in made:
        ratio = 0.62 if g.name in ('Jacket', 'Suit', 'Trousers') and tris_of(g) > 2500 else 0.7 if g.name in ('Hair', 'Hat') else 1
        if ratio < 1:
            decimate(g, ratio)
    for w in worn:
        if tris_of(w) > 2400:
            decimate(w, 2400 / tris_of(w))
    rest = tris_of(eyes) + sum(tris_of(o) for o in worn + made)
    if tris_of(proxy) + rest > 23500:
        decimate(proxy, (23500 - rest) / tris_of(proxy))
    # Regions and colours.
    skin_img = texture_of(proxy)
    skin_at = sample_image(skin_img) if skin_img else None
    uvs = vertex_uvs(proxy)
    dom_body = dominant(proxy)
    eye_z = max(v.co.z for v in eyes.data.vertices) - 0.012

    def body_region(v):
        b = dom_body[v.index]
        if b == 'head':
            front = v.co.y < L['head_y'] - 0.035
            brow = front and eye_z + 0.008 < v.co.z < eye_z + 0.03 and 0.012 < abs(v.co.x) < 0.058
            if brow:
                return REGION['hair']
            return REGION['face'] if front and v.co.z < eye_z + 0.04 else REGION['head']
        return REGION['skin']

    paint(proxy, body_region, lambda v: skin_at(*uvs[v.index]) if skin_at and uvs[v.index] else (0.85, 0.62, 0.5))
    eye_centres = [Vector((x, 0, 0)) for x in (-1, 1)]
    ex = [v.co for v in eyes.data.vertices]
    for side in (-1, 1):
        pts = [c for c in ex if c.x * side > 0]
        eye_centres[(side + 1) // 2] = sum(pts, Vector()) / max(1, len(pts))

    def eye_colour(v):
        c = eye_centres[1 if v.co.x > 0 else 0]
        d = (v.co - c).normalized()
        look = -d.y
        return (0.04, 0.03, 0.03) if look > 0.93 else (0.25, 0.16, 0.08) if look > 0.8 else (0.86, 0.84, 0.8)

    paint(eyes, lambda v: REGION['eyes'], eye_colour)
    for w in worn:
        img = texture_of(w)
        at = sample_image(img) if img else None
        wuv = vertex_uvs(w)
        wdom = dominant(w)
        name = w.name.lower()

        def worn_region(v, name=name, wdom=wdom):
            if 'helmet' in name:
                return REGION['hat']
            if 'boot' in name or 'shoe' in name:
                return REGION['boots']
            if 'pants' in name or 'trouser' in name:
                return REGION['trousers']
            return REGION['sleeves'] if wdom[v.index] in ARM else REGION['torso']

        lum = lambda c: 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2]
        paint(w, worn_region, lambda v, at=at, wuv=wuv: (lambda g: (g, g, g))(0.35 + 0.65 * min(1.0, lum(at(*wuv[v.index])) * 1.6)) if at and wuv[v.index] else (0.8, 0.8, 0.8))
        # A helmet's visor is the darkest part of its texture: make it the face region, which the game tints as a visor.
        if 'helmet' in name and at:
            reg = w.data.attributes['_REGION']
            for v in w.data.vertices:
                if wuv[v.index] and lum(at(*wuv[v.index])) < 0.06 and v.co.y < L['head_y'] - 0.02:
                    reg.data[v.index].value = REGION['face'] / REGION_SCALE
    for g in made:
        shade = cloth_shade(g)
        gdom = dominant(g)
        band = g.data.attributes.get('band')
        kind = g.get('region')
        bands = []
        if kind in ('hivis', 'suit'):
            bands = [L['pelvis'] + 0.06, L['pelvis'] + 0.28] if kind == 'hivis' else []
        if kind == 'work':
            bands = [L['knee'] - 0.12, L['knee'] - 0.2]
        arm_bands = [L['shoulder'] + 0.12, L['elbow'] + 0.1] if kind in ('hivis',) else []

        def made_region(v, kind=kind, gdom=gdom, band=band, bands=bands, arm_bands=arm_bands):
            c = v.co
            if band and band.data[v.index].value:
                return REGION['collar']
            if kind == 'hair':
                return REGION['hair']
            if kind == 'hat':
                return REGION['hat']
            if kind == 'collar':
                return REGION['collar']
            if kind == 'gloves':
                return REGION['gloves']
            if any(abs(c.z - z) < 0.022 for z in bands) and gdom[v.index] not in ARM:
                return REGION['trim']
            if any(abs(abs(c.x) - x) < 0.02 for x in arm_bands) and gdom[v.index] in ARM:
                return REGION['trim']
            if kind == 'work':
                return REGION['trousers']
            if kind == 'suit' and gdom[v.index] in LEG | {'pelvis'} and c.z < L['pelvis'] + 0.02:
                return REGION['trousers']
            return REGION['sleeves'] if gdom[v.index] in ARM else REGION['torso']

        paint(g, made_region, lambda v, shade=shade: (shade[v.index],) * 3)
        if band:
            g.data.attributes.remove(band)
        for b in [a for a in g.data.attributes if a.name == 'src']:
            g.data.attributes.remove(b)
        g.parent = rig
        g.matrix_parent_inverse = rig.matrix_world.inverted()
        a = g.modifiers.new('Armature', 'ARMATURE')
        a.object = rig
    # One mesh for everything always worn, so a person takes one draw (plus hair, hat and scarf).
    loose = []
    keep = [proxy, eyes] + worn + [g for g in made if g not in loose]
    for m in keep + loose:
        m.data.materials.clear()
        m.data.materials.append(material('cloth', (0.8, 0.8, 0.8)))
    bpy.ops.object.select_all(action='DESELECT')
    for m in keep:
        m.select_set(True)
    bpy.context.view_layer.objects.active = proxy
    bpy.ops.object.join()
    proxy.name = 'Body'
    proxy.data.name = 'Body'
    for g in loose:
        g.data.name = g.name
    bpy.data.objects.remove(body, do_unlink=True)
    for old, new in (('Root', 'root'), ('head', 'Head')):
        if old in rig.data.bones:
            rig.data.bones[old].name = new
    rig.name = 'Armature'
    parts = [o for o in bpy.data.objects if o.type == 'MESH']
    for o in parts:
        for g in list(o.vertex_groups):
            if g.name not in rig.data.bones:
                o.vertex_groups.remove(g)
    tris = sum(len(p.vertices) - 2 for o in parts for p in o.data.polygons)
    print('PARTS', {o.name: sum(len(p.vertices) - 2 for p in o.data.polygons) for o in parts})
    bpy.ops.object.select_all(action='DESELECT')
    rig.select_set(True)
    for o in parts:
        o.select_set(True)
    path = os.path.join(OUT, spec['id'] + '.glb')
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_yup=True, export_skins=True,
                              export_morph=False, export_animations=False, export_attributes=True, export_vertex_color='ACTIVE',
                              export_all_vertex_colors=False, export_materials='EXPORT', export_image_format='NONE')
    print('BUILT', spec['id'], 'triangles', tris, 'meshes', [o.name for o in parts])


if __name__ == '__main__':
    random.seed(7)
    for spec in CHARACTERS:
        if not ONLY or spec['id'] in ONLY:
            build(spec)
