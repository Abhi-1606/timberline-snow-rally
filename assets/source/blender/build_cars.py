# Rebuilds the four Timberline rally cars in Blender and exports each as a .glb for `npm run assets`.
#
#   node tools/car-sources.mjs                       # the designs, from the game's own rally-cars.js
#   /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -P assets/source/blender/build_cars.py
#   npm run assets                                   # LODs and compression into assets/models/
#
# The JSON designs (assets/source/blender/cars/) are made again from the game code and not committed; the .blend
# and exported .glb files next to this script are. Damage stays in the car shader, as for the procedural cars, so
# decals, replays and photos dent alike: the dent shape keys are kept in the .blend for later but not exported.
#
# Our original designs (no real brands): the game's procedural bodywork is split into the separate, pivoted parts
# docs/ART.md names (wheels, brakes, doors, bonnet, boot, bumpers, mirrors, lamps, wipers, mud flaps, spoiler),
# given PBR materials (clear-coat paint named "paint" for the Garage), smoothed, and given damage shape keys.
# Axes: metres, wheels on the ground, the model's left at +X and its front at -Y in Blender (+Z in glTF).
import bpy, bmesh, json, math, os, sys
from mathutils import Matrix, Vector

args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
SRC = args[0] if args else os.path.join(os.path.dirname(__file__), 'cars')
OUT = args[1] if len(args) > 1 else os.path.dirname(os.path.abspath(__file__))
ONLY = os.environ.get('TIMBERLINE_CAR')
DENTS = ['dent-front', 'dent-rear', 'dent-left', 'dent-right']  # shape key order the game relies on

def to_blender(p):
    """Game axes (x right, y up, z forward) to Blender (x left, y back, z up)."""
    return Vector((-p[0], -p[2], p[1]))

def hex_rgb(h):
    h = h.lstrip('#')
    return tuple(int(h[i:i + 2], 16) / 255 for i in (0, 2, 4))

def smoothstep(a, b, t):
    t = max(0.0, min(1.0, (t - a) / (b - a)))
    return t * t * (3 - 2 * t)

# --- Materials: named so the game's surface classes pick them up (glass, lamp, metal, rough, paint) -----------
MATS = {}
def material(name, color, metallic=0.0, roughness=0.5, coat=0.0, emission=None, alpha=1.0):
    if name in MATS:
        return MATS[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes.get('Principled BSDF')
    # Colours go in as the game's own values, so the model matches the procedural car exactly.
    b.inputs['Base Color'].default_value = (*color, 1)
    b.inputs['Metallic'].default_value = metallic
    b.inputs['Roughness'].default_value = roughness
    if coat and 'Coat Weight' in b.inputs:
        b.inputs['Coat Weight'].default_value = coat
        b.inputs['Coat Roughness'].default_value = 0.04
    if emission:
        b.inputs['Emission Color'].default_value = (*emission, 1)
        b.inputs['Emission Strength'].default_value = 1.0
    if alpha < 1:
        b.inputs['Alpha'].default_value = alpha
        m.surface_render_method = 'BLENDED'
    m.diffuse_color = (*color, alpha)  # what the solid viewport and previews show
    MATS[name] = m
    return m

def material_for(face, spec):
    kind, colour = face['k'], face['c'].lower()
    rgb = hex_rgb(colour)
    tag = colour.lstrip('#')
    if kind == 'glass':
        return material('glass', rgb, 0.0, 0.05, alpha=0.6)
    if kind == 'lens':
        return material('lamp-' + tag, rgb, emission=rgb)
    if kind == 'tail':
        return material('lamp-tail-' + tag, rgb, emission=rgb)
    if kind == 'brake':
        return material('brake-' + tag, rgb, 0.85, 0.4)
    if kind == 'metal':
        return material('metal-' + tag, rgb, 0.85, 0.32)
    if kind == 'rubber':
        return material('rubber-' + tag, rgb, 0.0, 0.9)
    if kind == 'paint':
        if colour == spec['paint'].lower():
            return material('paint', rgb, 0.08, 0.3, coat=1.0)
        if colour == spec['accent'].lower():
            return material('accent', rgb, 0.08, 0.32, coat=1.0)
        if colour == spec['trim'].lower():
            # Painted in the livery's trim colour (the roof band): the Garage recolours it with the livery.
            return material('paint-trim', rgb, 0.08, 0.32, coat=1.0)
        return material('paint-' + tag, rgb, 0.08, 0.32, coat=1.0)
    # Trim: satin plastic.
    if colour == spec['trim'].lower():
        return material('trim', rgb, 0.0, 0.72)
    return material('trim-' + tag, rgb, 0.0, 0.75)

# --- Which part each face belongs to --------------------------------------------------------------------------
def centre(face):
    pts = face['p']
    return [sum(p[i] for p in pts) / len(pts) for i in range(3)]

def normal(face):
    a, b, c = (Vector(face['p'][i]) for i in range(3))
    n = (b - a).cross(c - a)
    return n.normalized() if n.length > 1e-9 else Vector((0, 1, 0))

def measure(data):
    body = [f for f in data['faces'] if f['w'] < 0]
    glass = [centre(f) for f in body if f['k'] == 'glass']
    paint = [centre(f) for f in body if f['k'] == 'paint']
    zs = [p[2] for f in body for p in f['p']]
    piv = data['pivots']
    front = max(p[2] for p in piv)
    rear = min(p[2] for p in piv)
    radius = max(abs(p[1] - piv[0][1]) for f in data['faces'] if f['w'] == 0 for p in f['p'])
    side = sorted(abs(c[0]) for c in paint if 0.35 < c[1] < 0.8)
    m = dict(
        nose=max(zs), tail=min(zs),
        screen=max(g[2] for g in glass), back=min(g[2] for g in glass),
        roof=max(g[1] for g in glass), belt=min(g[1] for g in glass if abs(g[0]) > 0.5) if any(abs(g[0]) > 0.5 for g in glass) else 0.95,
        half=side[int(len(side) * 0.9)] if side else 0.9,
        front=front, rear=rear, radius=radius, track=abs(piv[0][0]), hub=piv[0][1])
    return m

def classify(face, m):
    x, y, z = centre(face)
    n = normal(face)
    kind = face['k']
    side = 'l' if x < 0 else 'r'  # the car's left is -x in the game's axes
    if face['w'] >= 0:
        return None
    # The wing and roof kit come tagged from the game's builder, so the Garage can swap them.
    if face.get('g') == 'wing':
        return 'spoiler'
    if face.get('g') == 'roof':
        return 'roof-kit'
    if kind == 'lens':
        return ('light-head-' + side) if z > 0 else 'light-reverse'
    if kind == 'tail':
        return 'light-brake-' + side
    if kind == 'glass':
        return 'glass'
    if abs(x) > m['half'] + 0.06 and m['belt'] - 0.15 < y < m['roof'] and m['screen'] - 0.6 < z < m['screen'] + 0.15:
        return 'mirror-' + side
    if kind == 'rubber':
        return 'mudflap-' + ('f' if z > 0 else 'r') + side
    if abs(z - m['screen']) < 0.16 and m['belt'] - 0.12 < y < m['belt'] + 0.1 and abs(x) < m['half'] * 0.85 and kind in ('trim', 'metal'):
        return 'wiper-' + side
    if z > m['nose'] - 0.34 and y < m['belt'] - 0.22:
        return 'bumper-front'
    if z < m['tail'] + 0.3 and y < m['belt'] - 0.3:
        return 'bumper-rear'
    if kind == 'paint' and n.y > 0.45 and m['screen'] + 0.05 < z < m['nose'] - 0.3 and abs(x) < m['half'] * 0.9:
        return 'bonnet'
    if kind == 'paint' and z < m['back'] + 0.02 and y > m['belt'] - 0.35 and abs(x) < m['half'] * 0.88 and (n.y > 0.3 or n.z < -0.4):
        return 'boot'
    if kind in ('paint', 'trim') and abs(n.x) > 0.55 and abs(x) > m['half'] * 0.8 and \
            m['rear'] + m['radius'] + 0.14 < z < m['front'] - m['radius'] - 0.14 and 0.3 < y < m['belt'] + 0.01:
        return 'door-' + side
    return 'body'

# Where each part turns (game axes), from its own faces.
def pivot(name, faces, m):
    pts = [p for f in faces for p in f['p']]
    xs, ys, zs = ([p[i] for p in pts] for i in range(3))
    if name.startswith('door'):
        # Hinged at the front edge, on the outside (the left door is at -x in game axes).
        return [min(xs) if name.endswith('l') else max(xs), (min(ys) + max(ys)) / 2, max(zs)]
    if name == 'bonnet':
        return [0, max(ys), min(zs)]
    if name == 'boot':
        return [0, max(ys), max(zs)]
    if name.startswith('mirror'):
        return [(min(xs) if name.endswith('r') else max(xs)), (min(ys) + max(ys)) / 2, (min(zs) + max(zs)) / 2]
    if name.startswith('wiper'):
        return [min(xs) if name.endswith('r') else max(xs), min(ys), min(zs)]
    if name.startswith('mudflap'):
        return [(min(xs) + max(xs)) / 2, max(ys), (min(zs) + max(zs)) / 2]
    return None

def build_object(name, faces, spec, origin=None):
    bm = bmesh.new()
    mats, index = [], {}
    for f in faces:
        mat = material_for(f, spec)
        if mat.name not in index:
            index[mat.name] = len(mats)
            mats.append(mat)
        # The axis flip mirrors handedness, so each face's corners are reversed to keep it facing out.
        vs = [bm.verts.new(to_blender(p)) for p in reversed(f['p'])]
        try:
            face = bm.faces.new(vs)
            face.material_index = index[mat.name]
        except ValueError:
            pass
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.0006)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    for mat in mats:
        mesh.materials.append(mat)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    if origin is not None:
        o = to_blender(origin)
        mesh.transform(Matrix.Translation(-o))
        obj.location = o
    for poly in mesh.polygons:
        poly.use_smooth = True
    mesh.set_sharp_from_angle(angle=math.radians(38))
    return obj

def add_dents(obj, m):
    """Damage morphs: each end and each side pushed in, most at the very edge. Order matters to the game."""
    obj.shape_key_add(name='Basis')
    loc = obj.location
    for name in DENTS:
        key = obj.shape_key_add(name=name)
        for i, v in enumerate(obj.data.vertices):
            w = v.co + loc
            left, up, fwd = w.x, w.z, -w.y  # the car's left is +X in Blender
            d = Vector()
            if name == 'dent-front':
                k = smoothstep(m['nose'] - 0.75, m['nose'], fwd)
                d = Vector((0, 0.17 * k ** 1.6, -0.03 * k))
            elif name == 'dent-rear':
                k = smoothstep(m['tail'] + 0.65, m['tail'], fwd)
                d = Vector((0, -0.15 * k ** 1.6, -0.02 * k))
            elif name == 'dent-left':
                k = smoothstep(m['half'] * 0.55, m['half'] + 0.05, left) * (0.55 + 0.45 * math.cos(fwd * 1.6))
                d = Vector((-0.11 * k, 0, -0.01 * k))
            else:
                k = smoothstep(m['half'] * 0.55, m['half'] + 0.05, -left) * (0.55 + 0.45 * math.cos(fwd * 1.6))
                d = Vector((0.11 * k, 0, -0.01 * k))
            key.data[i].co = v.co + d

def build_car(path):
    data = json.load(open(path))
    bpy.ops.wm.read_factory_settings(use_empty=True)
    MATS.clear()
    spec = data['spec']
    m = measure(data)
    parts = {}
    for f in data['faces']:
        if f['w'] >= 0:
            piv = data['pivots'][f['w']]
            name = ('brake-' if f['k'] == 'brake' else 'wheel-') + ('f' if piv[2] > 0 else 'r') + ('l' if piv[0] < 0 else 'r')
        else:
            name = classify(f, m)
        parts.setdefault(name, []).append(f)
    objects = []
    for name, faces in sorted(parts.items()):
        if name.startswith('wheel') or name.startswith('brake'):
            piv = next(data['pivots'][f['w']] for f in faces)
            origin = piv
        else:
            origin = pivot(name, faces, m)
        obj = build_object(name, faces, spec, origin)
        objects.append(obj)
        if any(f['k'] == 'paint' for f in faces) and not name.startswith(('mirror', 'spoiler', 'wiper')):
            add_dents(obj, m)
    # A steering wheel for the cabin seen through the glass (the cockpit view draws its own interior).
    bpy.ops.mesh.primitive_torus_add(major_radius=0.18, minor_radius=0.018, major_segments=32, minor_segments=8)
    wheel = bpy.context.active_object
    wheel.name = 'steering-wheel'
    wheel.data.materials.append(material('trim-steering', (0.05, 0.055, 0.06), 0.0, 0.8))
    wheel.location = to_blender([-0.39, m['belt'] + 0.05, m['screen'] - 0.62])
    wheel.rotation_euler = (math.radians(70), 0, 0)
    for poly in wheel.data.polygons:
        poly.use_smooth = True
    root = bpy.data.objects.new(data['id'], None)
    bpy.context.collection.objects.link(root)
    for o in list(bpy.context.collection.objects):
        if o is not root and o.parent is None:
            o.parent = root
    os.makedirs(OUT, exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, data['id'] + '.blend'))
    counts = [export(data['id'] + '.glb')]
    # Distant versions: every part simplified towards the budget (~15k, ~4k triangles); the far one drops small
    # parts first. Made here rather than by the pipeline, which cannot collapse the many small separate panels.
    for level, target, drop in ((1, 14000, ()), (2, 3800, ('wiper', 'mudflap', 'brake', 'roof-kit', 'steering'))):
        for o in list(bpy.context.collection.objects):
            if o.type == 'MESH' and o.name.startswith(drop):
                bpy.data.objects.remove(o)
        decimate(target)
        counts.append(export(data['id'] + '-lod%d.glb' % level))
    print('BUILT', data['id'], 'triangles', counts, 'parts', ' '.join(sorted(parts)))

def triangles():
    return sum(len(p.vertices) - 2 for o in bpy.context.collection.objects if o.type == 'MESH' for p in o.data.polygons)

def decimate(target):
    for _ in range(4):
        total = triangles()
        if total <= target:
            return
        ratio = max(0.05, target / total * 0.97)
        for o in bpy.context.collection.objects:
            if o.type != 'MESH':
                continue
            if o.data.shape_keys:
                o.shape_key_clear()
            mod = o.modifiers.new('lod', 'DECIMATE')
            mod.decimate_type = 'COLLAPSE'
            mod.ratio = ratio
            mod.use_collapse_triangulate = True
            bpy.context.view_layer.objects.active = o
            bpy.ops.object.modifier_apply(modifier=mod.name)

def export(name):
    bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, name), export_format='GLB', export_yup=True,
                              export_apply=True, export_morph=False, export_cameras=False, export_lights=False)
    return triangles()

for file in sorted(os.listdir(SRC)):
    if file.endswith('.json') and (not ONLY or file == ONLY + '.json'):
        build_car(os.path.join(SRC, file))
