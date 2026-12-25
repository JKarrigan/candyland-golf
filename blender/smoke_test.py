"""Checks the toolkit end to end: outline -> candy-cane rail -> bake -> GLB -> reload -> render."""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *

s = reset(48)
h = holes()[1]
f = distance_field(h['fairway'])
rail = contours(f, 12)
print('loops', len(rail), [len(r) for r in rail])


def cane(n, p):
    uv = n.uv()
    t = n.math('FRACT', n.math('ADD', n.math('MULTIPLY', n.sep(uv, 0), 4.0), n.sep(uv, 1)))
    edge = n.math('MULTIPLY', n.range(t, 0.04, 0.08, smooth=True), n.range(t, 0.5, 0.46, smooth=True))
    n.put(p.inputs['Base Color'], n.mix(edge, '#fff8f2', '#e3163f'))
    n.put(p.inputs['Roughness'], n.range(n.noise(n.obj(), 30), 0.3, 0.7, 0.16, 0.34))
    n.put(p.inputs['Normal'], n.bump(edge, 0.006))


m = material('cane', cane, Coat_Weight=1.0, Subsurface_Weight=0.1, Subsurface_Scale=0.05)
o = sweep('rail', [to3(x, y, 10) for x, y in rail[0]], ring(0.12, 32), closed=True, mat=m)

bpy.ops.mesh.primitive_uv_sphere_add(segments=64, ring_count=32, radius=0.5, location=(3.5, -3, 0.5))
b = bpy.context.object
b.data.polygons.foreach_set('use_smooth', [True] * len(b.data.polygons))
b.data.materials.append(material('drop', lambda n, p: (
    n.put(p.inputs['Normal'], n.bump(n.voronoi(n.obj(), 26), 0.03)),
    n.put(p.inputs['Base Color'], n.mix(n.noise(n.obj(), 9), '#ff2f6b', '#ff7fa6'))), Roughness=0.4, Subsurface_Weight=0.4))
bake_pbr(b, 'smoke', 512)
out = export_glb([b], os.path.join(BUILD, 'smoke.glb'))
bpy.data.objects.remove(b)
# The importer trips over the export-only node group, so load GLBs into a file without it.
bpy.data.node_groups.remove(bpy.data.node_groups['glTF Material Output'])
bpy.ops.import_scene.gltf(filepath=out)
print('reimported', [(x.name, tuple(round(v, 2) for v in x.location)) for x in bpy.context.selected_objects])
bpy.ops.mesh.primitive_plane_add(size=40, location=(5, -3, 0))
bpy.context.object.data.materials.append(material('floor', Base_Color='#ffc4d9', Roughness=0.6))
studio()
camera((5, -10, 6), (5, -3, 0), 40)
render('smoke.png', 960, 540)
