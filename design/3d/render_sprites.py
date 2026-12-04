# Render the 12 flat-board piece sprites from the same Poly Haven set the 3D board uses.
# Front view, slightly from above, orthographic, transparent background; black pieces get a stronger rim
# so they read on dark squares (direction contract). Same knight softening and black finish as render_set.py.
# blender -b --factory-startup --python render_sprites.py -- <chess_set_1k.gltf> <outdir> [size] [samples]
import bpy, sys, math, bmesh
from mathutils import Vector

argv = sys.argv[sys.argv.index('--') + 1:]
src, outdir = argv[0], argv[1]
size = int(argv[2]) if len(argv) > 2 else 320
samples = int(argv[3]) if len(argv) > 3 else 64
KNIGHT_TURN = float(argv[4]) if len(argv) > 4 else -90

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
scene = bpy.context.scene
names = {
    'piece_king_white': 'wK', 'piece_queen_white': 'wQ', 'piece_rook_white_01': 'wR', 'piece_bishop_white_01': 'wB',
    'piece_knight_white_01': 'wN', 'piece_pawn_white_01': 'wP',
    'piece_king_black': 'bK', 'piece_queen_black': 'bQ', 'piece_rook_black_01': 'bR', 'piece_bishop_black_01': 'bB',
    'piece_knight_black_01': 'bN', 'piece_pawn_black_01': 'bP',
}
for o in list(scene.objects):
    if o.name not in names:
        bpy.data.objects.remove(o, do_unlink=True)

# black finish (matches build-pieces.mjs: rough' = 0.3 + 0.6 r, base x0.45, lower specular)
bm_ = bpy.data.materials['chess_set_pieces_black']; nt_ = bm_.node_tree; b_ = nt_.nodes['Principled BSDF']
for l in list(b_.inputs['Roughness'].links):
    s = l.from_socket; nt_.links.remove(l)
    mr = nt_.nodes.new('ShaderNodeMath'); mr.operation = 'MULTIPLY_ADD'; mr.inputs[1].default_value = 0.6; mr.inputs[2].default_value = 0.3
    nt_.links.new(s, mr.inputs[0]); nt_.links.new(mr.outputs[0], b_.inputs['Roughness'])
for l in list(b_.inputs['Base Color'].links):
    s = l.from_socket; nt_.links.remove(l)
    mx = nt_.nodes.new('ShaderNodeMix'); mx.data_type = 'RGBA'; mx.blend_type = 'MULTIPLY'; mx.inputs['Factor'].default_value = 1.0
    mx.inputs[7].default_value = (0.45, 0.45, 0.45, 1.0)
    nt_.links.new(s, mx.inputs[6]); nt_.links.new(mx.outputs[2], b_.inputs['Base Color'])
b_.inputs['Specular IOR Level'].default_value = 0.3

# knights: no normal map, merged + smoothed head
for side in ('white', 'black'):
    km = bpy.data.materials['chess_set_pieces_' + side].copy(); km.name = 'knight_' + side
    b = km.node_tree.nodes['Principled BSDF']
    for l in list(b.inputs['Normal'].links):
        km.node_tree.links.remove(l)
    o = bpy.data.objects['piece_knight_' + side + '_01']
    bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5); bm.to_mesh(o.data); bm.free()
    bpy.context.view_layer.objects.active = o
    if o.data.has_custom_normals:
        bpy.ops.mesh.customdata_custom_splitnormals_clear()
    o.data.materials[0] = km
    vg = o.vertex_groups.new(name='head'); vg.add([v.index for v in o.data.vertices if v.co.z > 0.03], 1.0, 'REPLACE')
    m = o.modifiers.new('soften', 'LAPLACIANSMOOTH'); m.vertex_group = 'head'; m.lambda_factor = 0.5; m.iterations = 30
    m.use_volume_preserve = True; m.use_normalized = True
    s = o.modifiers.new('shade', 'SUBSURF'); s.levels = 1; s.render_levels = 1
for o in scene.objects:
    for p in o.data.polygons: p.use_smooth = True

# lights: warm key from front-left-top, fill, strong rim from behind (rim strength per colour)
world = bpy.data.worlds.new('w'); scene.world = world; world.use_nodes = True
world.node_tree.nodes['Background'].inputs['Color'].default_value = (0.02, 0.018, 0.016, 1); world.node_tree.nodes['Background'].inputs['Strength'].default_value = 1.0
def area(name, loc, power, size, color=(1.0, 0.94, 0.86)):
    l = bpy.data.lights.new(name, 'AREA'); l.energy = power; l.size = size; l.color = color
    o = bpy.data.objects.new(name, l); scene.collection.objects.link(o); o.location = loc
    o.rotation_euler = (Vector((0, 0, 0.04)) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler(); return l
key = area('key', (-0.25, -0.35, 0.35), 12, 0.4)
fill = area('fill', (0.35, -0.25, 0.15), 4, 0.4, (1, 1, 1))
rim = area('rim', (0.0, 0.35, 0.25), 10, 0.3, (1.0, 0.95, 0.82))

cam_d = bpy.data.cameras.new('cam'); cam_d.type = 'ORTHO'
cam = bpy.data.objects.new('cam', cam_d); scene.collection.objects.link(cam); scene.camera = cam
tilt = math.radians(12)  # look slightly down so the top of the piece shows

scene.render.engine = 'CYCLES'; scene.cycles.samples = samples; scene.cycles.use_denoising = True; scene.cycles.device = 'CPU'
scene.render.film_transparent = True
scene.render.image_settings.file_format = 'PNG'; scene.render.image_settings.color_mode = 'RGBA'
scene.render.resolution_x = scene.render.resolution_y = size
scene.view_settings.view_transform = 'AgX'; scene.view_settings.look = 'AgX - Medium High Contrast'

objs = {names[o.name]: o for o in scene.objects if o.name in names}
# one shared scale: tallest piece (king) fills ~92% of the frame height, so pieces keep their relative sizes
def bounds(o):
    pts = [o.matrix_world @ Vector(c) for c in o.bound_box]
    return Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts))), Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
king_lo, king_hi = bounds(objs['wK'])
H = king_hi.z - king_lo.z
cam_d.ortho_scale = H / 0.95
for code, o in objs.items():
    for other in objs.values():
        other.hide_render = other is not o
    lo, hi = bounds(o)
    c = (lo + hi) / 2
    # frame: piece base sits at 5% from the bottom; centre horizontally
    target_z = lo.z + cam_d.ortho_scale * 0.475
    d = 1.0
    cam.location = Vector((c.x, c.y - d * math.cos(tilt), target_z + d * math.sin(tilt)))
    cam.rotation_euler = (Vector((c.x, c.y, target_z)) - cam.location).to_track_quat('-Z', 'Y').to_euler()
    # knights in profile, head facing left (classic diagram convention)
    if code[1] == 'N':
        o.rotation_mode = 'XYZ'; o.rotation_euler.z += math.radians(KNIGHT_TURN)
        bpy.context.view_layer.update(); lo, hi = bounds(o); c = (lo + hi) / 2
    black = code[0] == 'b'
    rim.energy = 22 if black else 8
    fill.energy = 6 if black else 4
    for L in ('key', 'fill', 'rim'):
        lob = bpy.data.objects[L]; base = {'key': (-0.25, -0.35, 0.35), 'fill': (0.35, -0.25, 0.15), 'rim': (0.0, 0.35, 0.25)}[L]
        lob.location = Vector((c.x + base[0], c.y + base[1], lo.z + base[2]))
        lob.rotation_euler = (Vector((c.x, c.y, lo.z + 0.04)) - lob.location).to_track_quat('-Z', 'Y').to_euler()
    scene.render.filepath = f'{outdir}/{code}.png'
    bpy.ops.render.render(write_still=True)
    print('SPRITE', code, round(hi.z - lo.z, 4))
print('DONE')
