"""Read the existing Cora setup; write new assets only into this job folder."""
import json
import shutil
import sys
from pathlib import Path

cora, source, output = [Path(value).resolve() for value in sys.argv[1:4]]
sys.path.insert(0, str(cora))
from asset_factory.config import load_config, set_cache_environment
from asset_factory.backends import TripoSRBackend

cfg = load_config(cora)
# Keep source root for the installed Blender helper; redirect all output paths.
for name in cfg["paths"]:
    cfg["paths"][name] = output / name
    cfg["paths"][name].mkdir(parents=True, exist_ok=True)
set_cache_environment(cfg)
asset = {"id": "workshop_asset", "description": sys.argv[4], "target": {"triangles_lod0": {"max": 10000}}, "intent": {"max_semantic_components": 1}}
result = TripoSRBackend(cfg).generate(asset, source, output / "raw")
shutil.copy2(result["raw_glb"], output / "asset.glb")
(output / "asset-details.json").write_text(json.dumps(result, indent=2), encoding="utf-8")
print("Asset saved to", output / "asset.glb", flush=True)
