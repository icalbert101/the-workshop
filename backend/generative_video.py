"""Real local Wan text-to-video. Setup/download and validation are explicit.

API source: https://huggingface.co/docs/diffusers/v0.35.1/en/api/pipelines/wan
Memory: https://huggingface.co/docs/diffusers/v0.35.1/en/optimization/memory
"""
import argparse
import importlib.util
import json
import os
from pathlib import Path
import sys

MODEL_ID = "Wan-AI/Wan2.1-T2V-1.3B-Diffusers"


def emit(value):
    print(json.dumps(value), flush=True)


def validate_request(request):
    prompt = str(request.get("prompt", "")).strip()
    if not prompt or len(prompt) > 2000:
        raise ValueError("Describe your video in 1 to 2,000 characters.")
    width, height = int(request.get("width", 512)), int(request.get("height", 288))
    frames = int(request.get("frames", 33))
    steps = int(request.get("steps", 40))
    if width % 16 or height % 16 or not (256 <= width <= 832 and 256 <= height <= 480):
        raise ValueError("Use a width from 256 to 832 and height from 256 to 480, both in steps of 16.")
    if frames < 17 or frames > 81 or (frames - 1) % 4:
        raise ValueError("Use 17, 21, 25 ... up to 81 frames (four frames at a time, plus one).")
    if not 20 <= steps <= 60:
        raise ValueError("Use 20 to 60 generation steps.")
    output = Path(str(request.get("output", "")))
    if output.suffix.lower() != ".mp4":
        raise ValueError("Choose an MP4 output file.")
    if not request.get("modelRoot"):
        raise ValueError("The local video model folder is required.")
    return dict(prompt=prompt, width=width, height=height, frames=frames, steps=steps,
                seed=int(request.get("seed", 0)) % (2**32), output=str(output.resolve()),
                modelRoot=str(Path(request["modelRoot"]).resolve()),
                lowMemory=bool(request.get("lowMemory", False)))


def check_model(root):
    root = Path(root)
    if not (root / "model_index.json").is_file():
        raise RuntimeError("Video model is missing. Run video setup and finish its download.")
    json.loads((root / "model_index.json").read_text(encoding="utf-8"))
    for component in ("transformer", "text_encoder", "vae"):
        folder = root / component
        if not (folder / "config.json").is_file() or not any(folder.glob("*.safetensors")):
            raise RuntimeError(f"Video model is incomplete: {component}. Run video setup again to resume.")
        json.loads((folder / "config.json").read_text(encoding="utf-8"))
        if any(weight.stat().st_size < 1000 for weight in folder.glob("*.safetensors")):
            raise RuntimeError(f"Video weights are empty or truncated: {component}.")
        for index_file in folder.glob("*.index.json"):
            index = json.loads(index_file.read_text(encoding="utf-8"))
            for shard in set(index.get("weight_map", {}).values()):
                if not (folder / shard).is_file() or (folder / shard).stat().st_size < 1000:
                    raise RuntimeError(f"Video model is missing a weight file: {shard}.")
    for item in ("scheduler/scheduler_config.json", "tokenizer/tokenizer_config.json"):
        if not (root / item).is_file():
            raise RuntimeError(f"Video model is incomplete: {item}.")
    if not any((root / "tokenizer" / name).is_file() for name in ("spiece.model", "tokenizer.json")):
        raise RuntimeError("Video tokenizer data is missing. Run video setup again.")


def check_ready(root):
    check_model(root)
    for package in ("torch", "diffusers", "transformers", "accelerate", "imageio_ffmpeg"):
        if importlib.util.find_spec(package) is None:
            raise RuntimeError(f"Video package {package} is missing. Run video setup.")
    import torch
    from diffusers import WanPipeline, AutoencoderKLWan  # noqa: F401; test real imports
    import imageio_ffmpeg
    if not torch.cuda.is_available():
        raise RuntimeError("NVIDIA GPU is unavailable. Check the driver and video setup.")
    torch.ones(8, device="cuda").sum().item()
    if not Path(imageio_ffmpeg.get_ffmpeg_exe()).is_file():
        raise RuntimeError("The video encoder is missing. Run video setup.")
    return {"ready": True, "model": MODEL_ID, "gpu": torch.cuda.get_device_name(0),
            "memoryGB": round(torch.cuda.get_device_properties(0).total_memory / 2**30, 1),
            "detail": "Model files, packages and CUDA checked. A finished generation is a separate test."}


def download(root):
    from huggingface_hub import snapshot_download
    emit({"stage": "download", "detail": "Downloading the full Wan video model; this is a large download."})
    snapshot_download(MODEL_ID, local_dir=str(Path(root).resolve()),
                      ignore_patterns=["*.bin", "*.msgpack", "*.h5", "*.onnx"])
    check_model(root)
    emit({"stage": "downloaded", "model": MODEL_ID})


def generate(request):
    p = validate_request(request)
    check_ready(p["modelRoot"])
    # No model/network access during generation. Setup owns all downloads.
    os.environ["HF_HUB_OFFLINE"] = "1"
    import torch
    from diffusers import AutoencoderKLWan, WanPipeline, UniPCMultistepScheduler
    from diffusers.utils import export_to_video
    import imageio_ffmpeg

    total_gb = torch.cuda.get_device_properties(0).total_memory / 2**30
    limit_mb = int(os.environ.get("WORKSHOP_GPU_MEMORY_LIMIT_MB", "0"))
    if limit_mb > 0:
        torch.cuda.set_per_process_memory_fraction(min(1.0, limit_mb / 1024 / total_gb))
        total_gb = min(total_gb, limit_mb / 1024)
    torch.cuda.reset_peak_memory_stats()
    small_card = total_gb <= 10 or p["lowMemory"]
    if total_gb <= 10 and (p["width"] * p["height"] > 512 * 288 or p["frames"] > 33):
        raise ValueError("For this GPU, start at 512 × 288 and 33 frames or fewer. Larger clips need more GPU memory.")
    ffmpeg = request.get("ffmpeg")
    if ffmpeg:
        if not Path(ffmpeg).is_file():
            raise ValueError("The selected FFmpeg file is missing.")
        os.environ["IMAGEIO_FFMPEG_EXE"] = str(Path(ffmpeg).resolve())
    else:
        os.environ["IMAGEIO_FFMPEG_EXE"] = imageio_ffmpeg.get_ffmpeg_exe()
    emit({"stage": "loading", "model": MODEL_ID, "memoryMode": "low memory" if small_card else "balanced"})
    vae = AutoencoderKLWan.from_pretrained(p["modelRoot"], subfolder="vae", torch_dtype=torch.float32, local_files_only=True)
    pipe = WanPipeline.from_pretrained(p["modelRoot"], vae=vae, torch_dtype=torch.bfloat16, local_files_only=True)
    pipe.scheduler = UniPCMultistepScheduler.from_config(pipe.scheduler.config, flow_shift=3.0)
    pipe.vae.enable_tiling()
    if small_card:
        # The text encoder is larger than an 8GB GPU: move submodules, not the whole model.
        pipe.enable_sequential_cpu_offload()
    else:
        pipe.enable_model_cpu_offload()

    def progress(_pipe, step, _time, values):
        emit({"stage": "generating", "step": step + 1, "steps": p["steps"]})
        return values

    try:
        frames = pipe(prompt=p["prompt"], negative_prompt="blurred, low quality, distorted, subtitles, watermark",
                      width=p["width"], height=p["height"], num_frames=p["frames"],
                      num_inference_steps=p["steps"], guidance_scale=5.0,
                      generator=torch.Generator(device="cpu").manual_seed(p["seed"]),
                      callback_on_step_end=progress).frames[0]
        Path(p["output"]).parent.mkdir(parents=True, exist_ok=True)
        export_to_video(frames, p["output"], fps=16)
    except torch.cuda.OutOfMemoryError as exc:
        raise RuntimeError("The GPU ran out of memory. Close other GPU apps, choose low memory mode, and try the shortest clip.") from exc
    finally:
        del pipe
        torch.cuda.empty_cache()
    if not Path(p["output"]).is_file() or Path(p["output"]).stat().st_size == 0:
        raise RuntimeError("The video encoder did not create a usable file.")
    emit({"stage": "complete", "output": p["output"], "seed": p["seed"], "frames": p["frames"],
          "fps": 16, "seconds": p["frames"] / 16, "model": MODEL_ID,
          "peakGpuMB": round(torch.cuda.max_memory_allocated() / 1024**2)})


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("request", nargs="?")
    parser.add_argument("--check", metavar="MODEL_FOLDER")
    parser.add_argument("--download", metavar="MODEL_FOLDER")
    parser.add_argument("--validate", metavar="REQUEST_JSON")
    args = parser.parse_args()
    if args.check:
        emit(check_ready(args.check))
    elif args.download:
        download(args.download)
    elif args.validate:
        emit(validate_request(json.loads(Path(args.validate).read_text(encoding="utf-8-sig"))))
    elif args.request:
        generate(json.loads(Path(args.request).read_text(encoding="utf-8-sig")))
    else:
        parser.error("Pass a request JSON file or --check MODEL_FOLDER.")


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        emit({"ready": False, "error": str(error)})
        raise SystemExit(1)
