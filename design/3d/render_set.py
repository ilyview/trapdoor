# Render the Poly Haven chess set (knights softened) on a Limelight board with studio lighting.
# blender -b --factory-startup --python render_set.py -- <in.gltf> <outdir> [smooth_repeat] [samples]
import bpy, sys, math
from mathutils import Vector

argv = sys.argv[sys.argv.index('--') + 1:]
src, outdir = argv[0], argv[1]
repeat = int(argv[2]) if len(argv) > 2 else 14
samples = int(argv[3]) if len(argv) > 3 else 96

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
scene = bpy.context.scene
bpy.data.objects['board'].select_set(True)
bpy.data.objects.remove(bpy.data.objects['board'], do_unlink=True)

def srgb(h):
    c = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple(((x / 12.92) if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4) for x in c) + (1.0,)

# --- black pieces: less glossy. Same remap the web build bakes into the texture: rough' = 0.4 + 0.6 * rough
MATTE = (0.3, 0.6)
bm_ = bpy.data.materials['chess_set_pieces_black']; nt_ = bm_.node_tree; b_ = nt_.nodes['Principled BSDF']
for l in list(b_.inputs['Roughness'].links):
    src_sock = l.from_socket; nt_.links.remove(l)
    mr = nt_.nodes.new('ShaderNodeMath'); mr.operation = 'MULTIPLY_ADD'; mr.inputs[1].default_value = MATTE[1]; mr.inputs[2].default_value = MATTE[0]
    nt_.links.new(src_sock, mr.inputs[0]); nt_.links.new(mr.outputs[0], b_.inputs['Roughness'])

# --- and a touch darker (web build: baseColorFactor 0.45)
DARKEN = 0.45
for l in list(b_.inputs['Base Color'].links):
    src_sock = l.from_socket; nt_.links.remove(l)
    mx = nt_.nodes.new('ShaderNodeMix'); mx.data_type = 'RGBA'; mx.blend_type = 'MULTIPLY'; mx.inputs['Factor'].default_value = 1.0
    mx.inputs[7].default_value = (DARKEN, DARKEN, DARKEN, 1.0)
    nt_.links.new(src_sock, mx.inputs[6]); nt_.links.new(mx.outputs[2], b_.inputs['Base Color'])
    print('DARKEN-LINKED', src_sock.node.name)

b_.inputs['Specular IOR Level'].default_value = 0.3  # web build: KHR_materials_specular factor 0.6 (Blender 0.5 = default)

# --- soften knights: smooth the head (not the base) and drop the normal map that carries eye/nostril detail
for side in ('white', 'black'):
    base_mat = bpy.data.materials['chess_set_pieces_' + side]
    km = base_mat.copy(); km.name = 'knight_' + side
    nt = km.node_tree
    bsdf = nt.nodes['Principled BSDF']
    for l in list(bsdf.inputs['Normal'].links):
        nt.links.remove(l)
    for o in [o for o in scene.objects if o.name.startswith('piece_knight_' + side)]:
        o.data = o.data.copy()
        import bmesh
        bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5); bm.to_mesh(o.data); bm.free()
        if o.data.has_custom_normals:
            bpy.context.view_layer.objects.active = o
            bpy.ops.mesh.customdata_custom_splitnormals_clear()
        o.data.materials[0] = km
        vg = o.vertex_groups.new(name='head')
        vg.add([v.index for v in o.data.vertices if v.co.z > 0.03], 1.0, 'REPLACE')
        # gltf import keeps Y-up meshes rotated by object transform; detect the up axis
        up = max(range(3), key=lambda i: max(v.co[i] for v in o.data.vertices) - min(v.co[i] for v in o.data.vertices))
        if up != 2:
            vg.remove([v.index for v in o.data.vertices])
            vg.add([v.index for v in o.data.vertices if v.co[up] > 0.03], 1.0, 'REPLACE')
        m = o.modifiers.new('soften', 'LAPLACIANSMOOTH')
        m.vertex_group = 'head'; m.lambda_factor = 0.5; m.iterations = repeat; m.use_volume_preserve = True; m.use_normalized = True
        s = o.modifiers.new('shade', 'SUBSURF'); s.levels = 1; s.render_levels = 1
for o in scene.objects:
    if o.type == 'MESH':
        for p in o.data.polygons: p.use_smooth = True

# standard setup: queen on d (her colour), king on e — the source set has them the other way round for this view
for side in ('white', 'black'):
    k, q = bpy.data.objects['piece_king_' + side], bpy.data.objects['piece_queen_' + side]
    k.location.x, q.location.x = q.location.x, k.location.x

# --- board: 8x8 Limelight squares on a dark frame
SQ = 0.05788
light, dark = srgb('#a1978c'), srgb('#4d4640')
def mat(name, col, rough):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value = col; b.inputs['Roughness'].default_value = rough
    return m
mL, mD, mF = mat('sq_light', light, 0.75), mat('sq_dark', dark, 0.75), mat('frame', srgb('#1a1715'), 0.55)
for f in range(8):
    for r in range(8):
        bpy.ops.mesh.primitive_cube_add(size=1, location=((f - 3.5) * SQ, (r - 3.5) * SQ, 0.0174 - 0.003))
        c = bpy.context.object; c.scale = (SQ, SQ, 0.006)
        c.data.materials.append(mD if (f + r) % 2 == 0 else mL)
bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, 0.0174 - 0.012)); fr = bpy.context.object
fr.scale = (SQ * 8 + 0.03, SQ * 8 + 0.03, 0.02); fr.data.materials.append(mF)
m = fr.modifiers.new('bevel', 'BEVEL'); m.width = 0.006; m.segments = 4

# --- studio lighting
world = bpy.data.worlds.new('w'); scene.world = world; world.use_nodes = True
world.node_tree.nodes['Background'].inputs['Color'].default_value = srgb('#121010'); world.node_tree.nodes['Background'].inputs['Strength'].default_value = 1.0
def area(name, loc, power, size, color='#fff1dc'):
    l = bpy.data.lights.new(name, 'AREA'); l.energy = power; l.size = size; l.color = srgb(color)[:3]
    o = bpy.data.objects.new(name, l); scene.collection.objects.link(o); o.location = loc
    d = Vector((0, 0, 0.05)) - Vector(loc); o.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
area('key', (-0.45, 0.55, 0.75), 42, 0.7)
area('fill', (0.6, 0.35, 0.35), 14, 0.6, '#ffffff')
area('rim', (0.2, -0.7, 0.45), 40, 0.5, '#fff1cf')

# --- cameras
def camera(name, loc, target, lens):
    c = bpy.data.cameras.new(name); c.lens = lens; c.dof.use_dof = False
    o = bpy.data.objects.new(name, c); scene.collection.objects.link(o); o.location = loc
    o.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler(); return o
cam_set = camera('cam_set', (0.0, 0.6, 0.36), (0, 0.0, 0.02), 40)
cam_kn = camera('cam_knight', (0.33, 0.43, 0.16), (0.1447, 0.2026, 0.06), 70)

scene.render.engine = 'CYCLES'; scene.cycles.samples = samples; scene.cycles.use_denoising = True; scene.cycles.device = 'CPU'
scene.view_settings.view_transform = 'AgX'; scene.view_settings.look = 'AgX - Medium High Contrast'
for cam, name, res in ((cam_set, 'set', (1400, 900)), (cam_kn, 'knight', (1000, 1000))):
    scene.camera = cam; scene.render.resolution_x, scene.render.resolution_y = res
    scene.render.filepath = f'{outdir}/blender-{name}.png'
    bpy.ops.render.render(write_still=True)
print('DONE')
