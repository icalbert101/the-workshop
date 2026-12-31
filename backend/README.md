# Workshop backend

The server calls `handleApi(req, res, url, {root, dataDir})` from `api.mjs`. Root is the installed app resources directory. Data goes into dataDir. Call `shutdown()` before exit to stop child processes. The host server must bind to loopback and enforce same-origin/session authorization on writes.

## Routes

- `GET /api/status`: `{gpu, tools, busy, engines}`. GPU entries have name, totalMB, freeMB, driver. Engine keys: voice, song, asset, videoFix, videoCreate, videoGenerate, render, helper. Each has ready, label, optional detail. Voice performs a real dependency/CUDA/model check, cached for one minute; it does not imply the final audio has been auditioned.
- `GET/POST /api/settings`: allowed keys ffmpeg, blender, voicePython, setupPython, coraRoot, songUrl, ollamaUrl, ollamaModel. Engine URLs are loopback HTTP only.
- `POST /api/jobs`: a flat object described below. Returns HTTP 202 and a job. Only one job runs at once. A competing submission receives 409.
- `GET /api/jobs`: `{jobs:[...]}`; `GET /api/jobs/:id`: individual job. Job fields: id, type, status (queued/running/complete/failed/cancelled), log, error, outputs. Each output has name, url, bytes, path. Jobs are written to their output directory when finished.
- `POST /api/jobs/:id/cancel`: cancels subprocess jobs, including the Windows child tree. External ACE-Step jobs cannot be cancelled through this integration and return 409; stop them in that engine.
- `GET /api/output/:id/:filename`: serves only allowlisted media within the job directory.

## Job inputs

|type|fields|
|---|---|
|voice|text (max 3000 characters), voiceMode design/preset, description, speaker, language, optional seed|
|setup-voice|none; downloads runtime packages and two voice models|
|song|prompt, lyrics, duration seconds (10–180)|
|asset|input image path, description; existing Cora install required|
|video-fix|input video path, clean, sharpen, scale:2, smooth|
|video-create|input image path, optional audio path, duration 3–120 seconds|
|video-generate|prompt, frames (17–81 in steps of 4 plus 1), optional seed; requires Wan setup|
|setup-video|none; downloads separate Wan runtime and model|
|render|input GLB/GLTF/OBJ path, size 256–2048, samples 16–128, turntable boolean|
|project-search|folder, question, answer boolean (requires configured Ollama model for generated answer)|

## What is real / what needs setup

Voice uses Qwen3-TTS 1.7B VoiceDesign to invent a voice from a description and 1.7B CustomVoice for presets. No browser/Windows speech fallback. English-native presets Ryan and Aiden are a useful starting point. Both modes support instructions for emotion and delivery. These are quality-focused model choices, not a claim that an independent listening test proved them universally best.

The official Qwen project recommends isolated Python 3.12 and documents these exact APIs. The setup uses CUDA 12.8 PyTorch wheels for current RTX 40/50 series and PyTorch SDPA attention to avoid compiling FlashAttention on Windows. Inference loads one model at a time. An 8GB card may need short takes and other GPU apps closed; memory fit and speed must be checked on that actual machine. The app does not silently switch to a smaller model. Dial settings should be translated into spoken-style instructions, not labelled exact acoustic measurements.

Run `powershell -NoProfile -ExecutionPolicy Bypass -File backend/setup-voice.ps1`. Setup downloads the official embedded Python 3.12 runtime into `engines/voice`, with relative library paths so it can move with the suite. It does not require system Python and does not modify the Cora environment.

Models live under app `models/`, runtime under `engines/voice/`. Copy both folders with the app for transfer. This embedded runtime is not a Python virtual environment; any legacy `runtimes/voice` venv is not portable. First setup needs internet and several GB of storage. The destination needs a current NVIDIA driver. The optional song engine is separate: install ACE-Step 1.5 from its official project, launch its REST API at port 8001, and set songUrl if different.

Video Fixer performs real FFmpeg filtering, not neural restoration. Video Creator makes a pan/zoom video from a still and optional music. Its separate Generate Scene mode uses Wan 2.1 text-to-video after an explicit large model download. This engine has a separate Python environment so it cannot break the voice packages. Blender renders an imported model with studio lighting and can make a 72-frame turntable. Project Helper reads matching passages with file and line references; an installed Ollama model can turn those into an answer. Cora integration invokes its verified TripoSR path with new output folders, leaving its original assets/config untouched; moving Cora to a second computer requires its own CUDA backend setup.

## Primary sources checked

- Qwen models, APIs, Python version and preset languages: https://github.com/QwenLM/Qwen3-TTS
- CUDA wheel installation: https://pytorch.org/get-started/locally/
- ACE-Step REST fields and task polling: https://github.com/ace-step/ACE-Step-1.5/blob/main/docs/en/API.md
- ACE-Step hardware setup: https://github.com/ace-step/ACE-Step-1.5/blob/main/docs/en/INSTALL.md

Source inspection is not an end-to-end model test. Record installed-package versions and actual smoke-test results when provisioning.
