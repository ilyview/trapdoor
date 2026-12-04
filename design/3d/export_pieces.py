# Export the 12 Trapdoor pieces (one of each type per colour) from the Poly Haven set as a raw GLB.
# Knights: merge doubles, smooth the head, no normal map. Material tweaks for black happen in the gltf-transform step.
# blender -b --factory-startup --python export_pieces.py -- <in.gltf> <out.glb> [smooth_repeat]
import bpy, sys, bmesh

argv = sys.argv[sys.argv.index('--') + 1:]
src, out = argv[0], argv[1]
repeat = int(argv[2]) if len(argv) > 2 else 14
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
scene = bpy.context.scene
keep = {
    'piece_king_white': 'wK', 'piece_queen_white': 'wQ', 'piece_rook_white_01': 'wR', 'piece_bishop_white_01': 'wB',
    'piece_knight_white_01': 'wN', 'piece_pawn_white_01': 'wP',
    'piece_king_black': 'bK', 'piece_queen_black': 'bQ', 'piece_rook_black_01': 'bR', 'piece_bishop_black_01': 'bB',
    'piece_knight_black_01': 'bN', 'piece_pawn_black_01': 'bP',
}
for o in list(scene.objects):
    if o.name not in keep:
        bpy.data.objects.remove(o, do_unlink=True)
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
    m = o.modifiers.new('soften', 'LAPLACIANSMOOTH')
    m.vertex_group = 'head'; m.lambda_factor = 0.5; m.iterations = repeat; m.use_volume_preserve = True; m.use_normalized = True
for o in scene.objects:
    o.name = keep[o.name]
    o.location = (0, 0, 0)
    for p in o.data.polygons:
        p.use_smooth = True
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_apply=True, export_yup=True, use_selection=False)
print('EXPORTED', [o.name for o in scene.objects])
