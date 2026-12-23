# Schatten der Falten: wie offen liegt jede Stelle in der T-Haltung? Cycles, ein Bild in der Abwicklung der Figur
import bpy, sys, os
q, z, n, proben = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4])
bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=q)
s = bpy.context.scene; s.render.engine = 'CYCLES'; s.cycles.device = 'CPU'; s.cycles.samples = proben; s.cycles.use_denoising = False; s.render.threads_mode = 'FIXED'; s.render.threads = 6
for o in bpy.data.objects:      # Frisuren haben kein Skelett
    if o.type == 'ARMATURE': o.data.pose_position = 'REST'
for o in list(bpy.data.objects):
    if o.name.startswith('Icosphere'): bpy.data.objects.remove(o)
o = next(o for o in bpy.data.objects if o.type == 'MESH'); w = bpy.data.worlds.new('w'); s.world = w; w.light_settings.distance = 0.35
b = bpy.data.images.new('ao', n, n, float_buffer=True); b.colorspace_settings.name = 'Non-Color'
for m in o.data.materials:
    k = m.node_tree.nodes.new('ShaderNodeTexImage'); k.image = b; m.node_tree.nodes.active = k
for x in bpy.data.objects: x.select_set(False)
o.select_set(True); bpy.context.view_layer.objects.active = o
bpy.ops.object.bake(type='AO', margin=8, margin_type='EXTEND')
import numpy as np
a = np.empty(n * n * 4, np.float32); b.pixels.foreach_get(a); a = a.reshape(n, n, 4)[::-1, :, 0]; np.save(z, a.astype(np.float16)); print('ao', a.min(), a.mean(), a.max())
