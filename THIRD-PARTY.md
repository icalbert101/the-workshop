# Bundled parts and notices

This inventory describes files inspected in the Portable folder used to build the 0.2.0 Install Pack on September 28, 2026. Keep the original license files with every transferred copy.

The app uses Electron, Chromium and Node.js. Their notices are `LICENSE.electron.txt` and `LICENSES.chromium.html` beside the app. The embedded Python engines keep Python's `LICENSE.txt`, package `*.dist-info` license files, and bundled native-library notices. These separate packages have their own terms; the whole bundle is not covered by one license.

Bundled FFmpeg was supplied by imageio-ffmpeg using its Windows 7.1 executable, labeled `7.1-essentials_build-www.gyan.dev`. Its exact build and license are printed by `resources\tools\ffmpeg.exe -version` and `-L`. This build contains GPLv3 components; see tools/LICENSE-FFmpeg.txt. The distributor's source/build information is at https://www.gyan.dev/ffmpeg/builds/ and https://github.com/GyanD/codexffmpeg . Upstream 7.1 source is at https://ffmpeg.org/releases/ffmpeg-7.1.tar.xz . FFmpeg runs as a separate executable.

Voice: Qwen3-TTS 1.7B VoiceDesign and CustomVoice, both speech tokenizers, and an embedded runtime are included. The model README files under `resources/models/voice` identify Apache-2.0. Publisher: https://github.com/QwenLM/Qwen3-TTS .

Songs: embedded Python and ACE-Step 1.5 source; turbo decoder, VAE, Qwen embedding, 1.7B planner and 0.6B planner checkpoints are included. `resources/engines/song/source/LICENSE` is MIT; checkpoint README files identify MIT. Preserve dependency notices in the runtime. Publisher: https://github.com/ace-step/ACE-Step-1.5 .

3D assets: embedded TripoSR runtime/source and weights, background-removal and image-encoder files are included. `resources/engines/asset/source/TripoSR/LICENSE` is MIT. Other model/package terms remain separate; see their retained notices. Publisher: https://github.com/VAST-AI-Research/TripoSR .

Project helper: Ollama 0.34.4 and Qwen3.5:4b model blobs are included. `resources/engines/helper/LICENSE-OLLAMA.txt` is MIT and `LICENSE-MODEL.txt` is Apache-2.0. Additional runtime notices are in `lib/ollama`. Publisher: https://github.com/ollama/ollama .

AI video: Wan2.1-T2V-1.3B-Diffusers and an embedded Python runtime are included. The model README identifies Apache-2.0. Publisher: https://github.com/Wan-Video/Wan2.1 . PyTorch, Diffusers and other package notices stay in the embedded runtime.

Rendering: portable Blender 5.2, libraries and Python files are included under `resources/tools/blender`. `copyright.txt` identifies GNU GPL version 2 or later; detailed notices are in its `license` folder. Publisher source: https://projects.blender.org/blender/blender . Preserve applicable source notices and obligations when redistributing the bundle.

The app artwork is the approved generated Voice Workshop artboard. The procedural Game Maker code and its generated soundtrack use no external song samples or game assets.
