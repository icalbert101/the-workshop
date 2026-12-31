"""No GPU needed: validates standalone worker output contracts."""
import importlib.util
import json
import struct
import tempfile
import unittest
from pathlib import Path

spec = importlib.util.spec_from_file_location('asset_portable', Path(__file__).parents[1] / 'backend/asset_portable.py')
worker = importlib.util.module_from_spec(spec)
spec.loader.exec_module(worker)


class PortableAsset(unittest.TestCase):
    def test_relative_pack_paths(self):
        root = Path(tempfile.gettempdir()) / 'different computer' / 'Workshop'
        engine, models, blender = worker.paths(root)
        self.assertEqual(engine, root.resolve() / 'engines/asset')
        self.assertEqual(models, root.resolve() / 'models/asset')
        self.assertEqual(blender, root.resolve() / 'tools/blender/blender.exe')

    def glb(self, scene):
        body = json.dumps(scene).encode()
        body += b' ' * ((-len(body)) % 4)
        return b'glTF' + struct.pack('<IIII', 2, 20 + len(body), len(body), 0x4E4F534A) + body

    def test_output_requires_embedded_texture(self):
        with tempfile.TemporaryDirectory() as folder:
            file = Path(folder) / 'asset.glb'
            file.write_bytes(self.glb({'meshes': [{}], 'textures': [{}], 'images': [{'bufferView': 0}]}))
            self.assertEqual(worker.validate_glb(file)['textures'], 1)
            file.write_bytes(self.glb({'meshes': [{}], 'textures': [{}], 'images': [{'uri': 'texture.png'}]}))
            with self.assertRaisesRegex(ValueError, 'embedded'):
                worker.validate_glb(file)

    def test_truncated_output_rejected(self):
        with tempfile.TemporaryDirectory() as folder:
            file = Path(folder) / 'asset.glb'
            file.write_bytes(self.glb({'meshes': [{}], 'textures': [{}]})[:-1])
            with self.assertRaisesRegex(ValueError, 'Incomplete'):
                worker.validate_glb(file)


if __name__ == '__main__':
    unittest.main()
