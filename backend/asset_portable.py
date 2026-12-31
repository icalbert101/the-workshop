"""Portable TripoSR worker. CLI: asset_portable.py REQUEST.json | --check ROOT.

Request: {input, output, resourcesRoot}. All pack paths derive from resourcesRoot;
no installed Cora, Python, CUDA toolkit or Blender installation is consulted.
"""
import json
import os
import struct
import subprocess
import sys
from pathlib import Path


def paths(root):
    root = Path(root).resolve()
    return root / 'engines/asset', root / 'models/asset', root / 'tools/blender/blender.exe'


def environment(root):
    engine, models, blender = paths(root)
    os.environ.update(HF_HOME=str(models / 'cache'), HF_HUB_CACHE=str(models / 'cache/hub'),
                      HF_HUB_OFFLINE='1', TRANSFORMERS_OFFLINE='1',
                      CUDA_PATH=str(engine / 'bundled-cuda'),
                      ASSET_FACTORY_BLENDER=str(blender),
                      ASSET_FACTORY_BLENDER_SCRIPT=str(engine / 'source/asset_factory_blender.py'))
    sys.path.insert(0, str(engine / 'source'))
    sys.path.insert(0, str(engine / 'source/TripoSR'))
    return engine, models, blender


def check(root):
    engine, models, blender = environment(root)
    required = [engine / 'python.exe', engine / 'source/TripoSR/run.py', blender,
                models / 'triposr/model.ckpt', models / 'triposr/config.yaml',
                models / 'rembg/models/u2net/u2net.onnx']
    for file in required:
        if not file.is_file() or file.stat().st_size == 0:
            raise RuntimeError(f'Asset pack file missing: {file}')
    import torch
    import onnxruntime as ort
    import torchmcubes
    from tsr.system import TSR
    assert torch.cuda.is_available(), 'Update the NVIDIA driver: CUDA is unavailable.'
    assert torch.ones(8, device='cuda').sum().item() == 8
    assert 'CUDAExecutionProvider' in ort.get_available_providers(), 'GPU background-removal runtime is missing.'
    axis = torch.linspace(-1, 1, 16, device='cuda')
    z, y, x = torch.meshgrid(axis, axis, axis, indexing='ij')
    vertices, faces = torchmcubes.marching_cubes(x*x + y*y + z*z - 0.45, 0)
    assert vertices.is_cuda and faces.is_cuda and faces.numel(), 'GPU surface extraction is unavailable.'
    return {'ready': True, 'gpu': torch.cuda.get_device_name(0),
            'vramGB': round(torch.cuda.get_device_properties(0).total_memory / 1024**3, 2)}


def validate_glb(file):
    data = Path(file).read_bytes()
    if len(data) < 20 or data[:4] != b'glTF' or struct.unpack_from('<I', data, 4)[0] != 2:
        raise ValueError('The engine did not produce a valid GLB file.')
    if struct.unpack_from('<I', data, 8)[0] != len(data):
        raise ValueError('Incomplete GLB output.')
    size, kind = struct.unpack_from('<II', data, 12)
    if kind != 0x4E4F534A:
        raise ValueError('Missing GLB scene description.')
    scene = json.loads(data[20:20 + size])
    if not scene.get('meshes') or not scene.get('textures'):
        raise ValueError('Missing textured mesh in output.')
    if any('uri' in image for image in scene.get('images', [])):
        raise ValueError('Texture is not embedded in the portable GLB.')
    return {'bytes': len(data), 'meshes': len(scene['meshes']), 'textures': len(scene['textures'])}


def run(request):
    root = Path(request.get('resourcesRoot', Path(__file__).resolve().parent.parent))
    status = check(root)
    engine, models, blender = environment(root)
    source = Path(request['input']).resolve()
    output = Path(request['output']).resolve()
    output.mkdir(parents=True, exist_ok=True)
    from image_prep import prepare_isolated_rgba
    print('Removing the background...', flush=True)
    prep = prepare_isolated_rgba(source, output / 'input-rgba.png', mode='gpu_u2net',
                                shared_model_cache=models / 'cache', profile_prefix=output / 'background')
    print('Building your 3D shape...', flush=True)
    flags = subprocess.CREATE_NO_WINDOW if os.name == 'nt' else 0
    subprocess.run([sys.executable, str(engine / 'source/TripoSR/run.py'), str(output / 'input-rgba.png'),
                    '--device', 'cuda', '--pretrained-model-name-or-path', str(models / 'triposr'),
                    '--input-alpha', '--chunk-size', '2048', '--mc-resolution', '256',
                    '--target-triangles', '10000', '--max-components', '1', '--model-save-format', 'obj',
                    '--bake-texture', '--texture-resolution', '1024', '--output-dir', str(output / 'raw')],
                   check=True, cwd=engine / 'source/TripoSR', creationflags=flags)
    print('Packing the texture and finished model...', flush=True)
    subprocess.run([str(blender), '--background', '--factory-startup', '--python',
                    str(engine / 'source/asset_factory_blender.py'), '--', '--mode', 'bind_texture',
                    '--input', str(output / 'raw/0/mesh.obj'), '--texture', str(output / 'raw/0/texture.png'),
                    '--output', str(output / 'asset.glb'), '--report', str(output / 'blender-report.json')],
                   check=True, creationflags=flags)
    result = {**validate_glb(output / 'asset.glb'), **status, 'background': prep,
              'engine': 'TripoSR portable', 'hardwareTested': status['gpu']}
    (output / 'asset-details.json').write_text(json.dumps(result, indent=2, default=str), encoding='utf-8')
    print(json.dumps(result, default=str), flush=True)


if __name__ == '__main__':
    if sys.argv[1] == '--check':
        print(json.dumps(check(sys.argv[2])))
    else:
        run(json.loads(Path(sys.argv[1]).read_text(encoding='utf-8-sig')))
