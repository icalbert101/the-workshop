import json
import sys
from pathlib import Path

def check_mode(root, suffix):
    from safetensors import safe_open
    try:
        model = Path(root) / ("Qwen3-TTS-12Hz-1.7B-" + suffix)
        assert (model / "config.json").is_file(), "Voice model downloads are missing."
        assert any(model.glob("*.safetensors")), "Voice model weights are missing."
        assert (model / "speech_tokenizer" / "config.json").is_file(), "Voice tokenizer configuration is missing."
        assert any((model / "speech_tokenizer").glob("*.safetensors")), "Voice tokenizer weights are missing."
        for index in model.rglob("*.safetensors.index.json"):
            metadata = json.loads(index.read_text(encoding="utf-8"))
            assert all((index.parent / shard).is_file() for shard in set(metadata["weight_map"].values())), "Voice model download is incomplete."
        for weights in model.rglob("*.safetensors"):
            with safe_open(str(weights), framework="pt", device="cpu") as loaded:
                assert loaded.keys(), "Voice weight file is empty."
        return {"ready": True}
    except Exception as exc:
        return {"ready": False, "detail": str(exc)}


try:
    import torch
    import soundfile
    import qwen_tts
    assert torch.cuda.is_available(), "CUDA is unavailable. Update the NVIDIA driver."
    torch.ones(8, device="cuda").sum().item()
    design = check_mode(sys.argv[1], "VoiceDesign")
    preset = check_mode(sys.argv[1], "CustomVoice")
    if design["ready"] and preset["ready"]:
        detail = "Voice design and preset voices are ready."
    elif design["ready"]:
        detail = "Voice design is ready. Preset voices still need their download."
    else:
        detail = design["detail"]
    print(json.dumps({"ready": design["ready"], "designReady": design["ready"], "presetReady": preset["ready"], "detail": detail, "gpu": torch.cuda.get_device_name(0)}))
except Exception as exc:
    print(json.dumps({"ready": False, "designReady": False, "presetReady": False, "detail": str(exc)}))
