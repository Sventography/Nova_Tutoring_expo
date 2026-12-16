"""Bake the ad's original character into an indexed mobile portrait.

From the repository root run
blender -b /path/to/Nova_Portrait.blend -P scripts/export-lighting-model.py

Append -- --stills to also export JPEGs from Nova_Lighting_Lab_Reference
using Blender 4.3.2 and FFmpeg. Run against the original unmodified scene.
The app uses only the committed assets. No Blender dependency at build time.

Preserve facial colors and expression. Decimate each source separately so
small features (eyes, lashes, jewelry) keep their silhouette. Indices and
positions use 16 bits, vertex tints use 8 bits per channel in sRGB.
"""
import base64
import json
from pathlib import Path
import struct
import subprocess
import sys
import zlib

import bpy

out = Path(__file__).resolve().parent.parent / "features/lightingLab/portraitMesh.json"


def export_stills():
    destination = out.parent / "stills"
    destination.mkdir(exist_ok=True)
    frames = Path(bpy.data.filepath).parent / "frames"
    for name in ["00", "08", "16", "fill", "rembrandt"]:
        subprocess.run([
            "ffmpeg", "-loglevel", "error", "-y", "-i", str(frames / f"{name}.png"),
            "-vf", "scale=512:512:flags=lanczos", "-q:v", "3", "-frames:v", "1",
            "-threads", "1", str(destination / f"{name}.jpg")
        ], check=True)

    scene = bpy.context.scene
    scene.cycles.samples = 120
    scene.cycles.use_denoising = False
    scene.render.resolution_x = scene.render.resolution_y = 512
    scene.render.image_settings.file_format = "JPEG"
    scene.render.image_settings.quality = 90
    # Extend the background beyond the wide camera's field of view. The saved
    # scene uses the weaker preset. Restore the ad's additional 0.8 stop of fill.
    bpy.data.objects["BG"].scale = (1.5, 1.5, 1.5)
    bpy.data.objects["Fill"].data.energy *= 2 ** 0.8
    for mm in (22, 85):
        scene.camera.data.type = "PERSP"
        scene.camera.data.lens = mm
        scene.camera.location.y = -(0.875 + mm * 4.45 / 36)
        scene.render.filepath = str(destination / f"lens{mm}.jpg")
        bpy.ops.render.render(write_still=True)
    scene.camera.data.type = "ORTHO"
    scene.camera.location.y = -10
    scene.render.image_settings.color_mode = "BW"
    scene.render.filepath = str(destination / "value.jpg")
    bpy.ops.render.render(write_still=True)


if "--stills" in sys.argv:
    export_stills()


# Approximate per-object vertex budgets for the ad scene's mesh and curve types.
budgets = {
    "Face": 6600, "iris": 760, "Cupid": 440, "eye": 440, "lid": 175,
    "freckle": 12, "Ear": 300, "Concha": 125, "Stud": 90,
    "neck": 320, "shoulders": 550, "collar": 2200, "Silhouette": 820,
    "hair": 85, "eyeliner": 205, "lash": 48, "Brow": 205, "Hoop": 220,
    "Nostril": 80, "lower": 125, "Ear fold": 125, "smile": 130,
}
surfaces = {}
for obj in bpy.context.scene.objects:
    if obj.type not in ("MESH", "CURVE") or obj.name == "BG":
        continue
    group = obj.name.split(".")[0]
    shader = obj.material_slots[0].material.node_tree.nodes["Principled BSDF"]
    color = shader.inputs["Base Color"].default_value
    finish = {"iris": "glass", "Hoop": "gold", "Stud": "gold",
              "Silhouette": "hair", "hair": "hair", "Brow": "hair"}.get(group, "skin")
    if group not in budgets:
        finish = "hair"  # curved locks
    if obj.type == "CURVE":
        obj.data.bevel_resolution = 1
    tree = bpy.context.evaluated_depsgraph_get()
    n = len(obj.evaluated_get(tree).to_mesh().vertices)
    obj.evaluated_get(tree).to_mesh_clear()
    obj.modifiers.new("Mobile", "DECIMATE").ratio = min(1, budgets.get(group, 395) / n)
    tree = bpy.context.evaluated_depsgraph_get()
    baked = obj.evaluated_get(tree)
    geo = baked.to_mesh()
    tone = geo.color_attributes.get("tone")
    assert group not in ("iris", "Face") or (tone and tone.domain == "POINT")
    points, indices = surfaces.setdefault(finish, ([], []))
    offset = len(points)
    for v in geo.vertices:
        x, y, z = obj.matrix_world @ v.co
        rgb = tone.data[v.index].color if tone else color
        points.append((*[round(k * 8192) for k in (x, z, -y)],
                       *[round((max(0, k) ** (1 / 2.2)) * 255) for k in rgb[:3]]))
    for tri in geo.loop_triangles:
        indices.extend(i + offset for i in tri.vertices)
    baked.to_mesh_clear()


def encode(data):
    return base64.b64encode(zlib.compress(data, 9)).decode("ascii")


def pack(surface):
    vertices, faces = surface
    print(len(vertices), "vertices", len(faces) // 3, "triangles")
    # Store vertices in first-use order and deltas between successive indices.
    # Adjacent triangles then mostly contribute runs of -2, -1 and +1.
    order = {}
    stream = [order.setdefault(i, len(order)) for i in faces]
    points = b"".join(struct.pack("<hhhBBB", *vertices[i]) for i in order)
    delta = [i - prev for i, prev in zip(stream, [0, *stream])]
    indices = struct.pack(f"<{len(faces)}h", *delta)
    return {"vertices": encode(points), "indices": encode(indices)}


out.write_text(json.dumps({k: pack(v) for k, v in surfaces.items()}, indent=2) + "\n")
