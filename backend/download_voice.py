import sys
from pathlib import Path
from huggingface_hub import snapshot_download

root = Path(sys.argv[1])
for suffix in ("VoiceDesign", "CustomVoice"):
    name = "Qwen3-TTS-12Hz-1.7B-" + suffix
    print("Downloading", name, flush=True)
    snapshot_download("Qwen/" + name, local_dir=str(root / name))
# Each model snapshot already includes speech_tokenizer/; no duplicate third copy.
