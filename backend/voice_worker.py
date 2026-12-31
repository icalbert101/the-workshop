"""One CUDA model per job. Uses official Qwen3-TTS APIs, never OS speech."""
import json
import os
import sys
from pathlib import Path


def main():
    # Setup owns network access; a finished portable install can synthesize offline.
    os.environ["HF_HUB_OFFLINE"] = "1"
    import torch
    import soundfile as sf
    from qwen_tts import Qwen3TTSModel

    request = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
    if not torch.cuda.is_available():
        raise RuntimeError("CUDA is unavailable. Install a current NVIDIA driver and rerun Setup Voice.cmd.")
    # A real operation catches an incompatible CUDA wheel before loading gigabytes.
    torch.ones(8, device="cuda").sum().item()
    torch.cuda.synchronize()
    free, total = torch.cuda.mem_get_info()
    # Optional validation ceiling; normal use keeps the real card's capacity.
    limit_mb = int(os.environ.get("WORKSHOP_GPU_MEMORY_LIMIT_MB", "0"))
    if limit_mb > 0:
        torch.cuda.set_per_process_memory_fraction(min(1.0, limit_mb * 1024**2 / total))
    torch.cuda.reset_peak_memory_stats()
    if free < 5 * 1024**3:
        raise RuntimeError("The voice engine needs more free GPU memory. Close other AI apps and try again.")
    torch.manual_seed(request["seed"])
    suffix = "CustomVoice" if request["mode"] == "preset" else "VoiceDesign"
    name = "Qwen3-TTS-12Hz-1.7B-" + suffix
    model_path = Path(request["modelRoot"]) / name
    if not (model_path / "config.json").is_file():
        raise RuntimeError("Voice model files are missing. Run Setup Voice.cmd and let the downloads finish.")
    print(f"Loading {name} on {torch.cuda.get_device_name(0)}", flush=True)
    model = Qwen3TTSModel.from_pretrained(str(model_path), device_map="cuda:0", dtype=torch.bfloat16, attn_implementation="sdpa")
    kwargs = {"text": request["text"], "language": request["language"], "instruct": request["description"], "max_new_tokens": 4096}
    print("Recording your take...", flush=True)
    if request["mode"] == "preset":
        if request["speaker"].lower() not in [s.lower() for s in model.get_supported_speakers()]:
            raise ValueError("Unknown preset voice. Choose Ryan, Aiden, Vivian, Serena, Uncle_Fu, Dylan, Eric, Ono_Anna, or Sohee.")
        wavs, rate = model.generate_custom_voice(speaker=request["speaker"], **kwargs)
    else:
        wavs, rate = model.generate_voice_design(**kwargs)
    sf.write(request["output"], wavs[0], rate, subtype="PCM_24")
    print(json.dumps({"sampleRate": rate, "model": name, "device": torch.cuda.get_device_name(0), "seed": request["seed"], "peakGpuMB": round(torch.cuda.max_memory_allocated() / 1024**2)}), flush=True)


if __name__ == "__main__":
    main()
