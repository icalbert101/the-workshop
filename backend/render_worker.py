"""Render imported geometry in a simple studio; no input .blend scripts execute."""
import json
import math
import sys
from pathlib import Path
import bpy
from mathutils import Vector, Matrix

params = json.loads(Path(sys.argv[sys.argv.index("--") + 1]).read_text(encoding="utf-8"))
bpy.ops.object.select_all(action="SELECT")
bpy.ops.object.delete(use_global=False)
source = params["input"]
if Path(source).suffix.lower() in (".glb", ".gltf"):
    bpy.ops.import_scene.gltf(filepath=source)
else:
    bpy.ops.wm.obj_import(filepath=source)
objects = [obj for obj in bpy.context.scene.objects if obj.type == "MESH"]
if not objects:
    raise RuntimeError("This file contains no mesh to render.")
corners = [obj.matrix_world @ Vector(corner) for obj in objects for corner in obj.bound_box]
low = Vector(tuple(min(v[i] for v in corners) for i in range(3)))
high = Vector(tuple(max(v[i] for v in corners) for i in range(3)))
center = (low + high) / 2
span = max(high - low)
if span <= 0:
    raise RuntimeError("The model has no visible size.")
world_matrices = [(obj, obj.matrix_world.copy()) for obj in objects]
normalization = Matrix.Scale(1 / span, 4) @ Matrix.Translation(-center)
for obj, world in world_matrices:
    obj.parent = None
    obj.matrix_world = normalization @ world
bpy.context.view_layer.update()
scene = bpy.context.scene
scene.render.engine = "CYCLES"
scene.cycles.samples = params["samples"]
try:
    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type = "OPTIX"
    prefs.get_devices()
    devices = [dev for dev in prefs.devices if dev.type == "OPTIX"]
    for dev in prefs.devices:
        dev.use = dev.type == "OPTIX"
    if devices:
        scene.cycles.device = "GPU"
    else:
        print("Using Blender CPU rendering; no OptiX device was found.", flush=True)
except Exception:
    print("Using Blender CPU rendering; GPU render setup was unavailable.", flush=True)
scene.render.resolution_x = params["size"]
scene.render.resolution_y = params["size"]
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = "PNG"
backgrounds = {"warm": (0.14, 0.12, 0.10), "light": (0.8, 0.8, 0.8), "dark": (0.015, 0.02, 0.025), "transparent": (0.14, 0.12, 0.10)}
background = params.get("background", "warm")
if background not in backgrounds:
    raise ValueError("Choose a listed background.")
scene.world.use_nodes = True
scene.world.node_tree.nodes['Background'].inputs['Color'].default_value = (*backgrounds[background], 1)
scene.render.film_transparent = background == "transparent" and not params["turntable"]
scene.render.image_settings.color_mode = 'RGBA'
angles = {"front": (0, -2.3, 0.6), "three-quarter": (1.6, -2.0, 1.2), "high": (1.6, -2.0, 2.8)}
angle = params.get("angle", "three-quarter")
if angle not in angles:
    raise ValueError("Choose a listed camera angle.")
bpy.ops.object.camera_add(location=angles[angle])
camera = bpy.context.object
camera.rotation_euler = (Vector((0, 0, 0)) - camera.location).to_track_quat("-Z", "Y").to_euler()
camera.data.type = "ORTHO"
camera.data.ortho_scale = 1.8
scene.camera = camera
for location, energy, size, color in [((2, -3, 4), 500, 4, (1, .84, .64)), ((-3, -1, 2), 350, 3, (.65, .78, 1)), ((1, 3, 3), 650, 3, (1, .95, .86))]:
    bpy.ops.object.light_add(type="AREA", location=location)
    lamp = bpy.context.object
    lamp.data.energy = energy
    lamp.data.shape = "DISK"
    lamp.data.size = size
    lamp.data.color = color
    lamp.rotation_euler = (-lamp.location).to_track_quat("-Z", "Y").to_euler()
if params["turntable"]:
    frame_dir = Path(params["output"]).parent / "frames"
    frame_dir.mkdir(exist_ok=True)
    for frame in range(72):
        angle = frame / 72 * math.tau
        camera.location = (2.3 * math.sin(angle), -2.3 * math.cos(angle), angles[params.get("angle", "three-quarter")][2])
        camera.rotation_euler = (-camera.location).to_track_quat("-Z", "Y").to_euler()
        scene.render.filepath = str(frame_dir / f"{frame:04d}.png")
        bpy.ops.render.render(write_still=True)
else:
    scene.render.filepath = params["output"]
    bpy.ops.render.render(write_still=True)
