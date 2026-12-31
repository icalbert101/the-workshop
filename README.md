# The Workshop

Make songs on a Windows PC using a local NVIDIA GPU. Describe the sound, add your own lyrics or leave them blank for an instrumental, and save the result as a WAV file. The song engine uses ACE-Step 1.5.

## Install on Windows

[**Download The Workshop for Windows x64**](https://github.com/icalbert101/the-workshop/releases/latest) and run the setup file. The installer is unsigned, so Windows may display an unknown publisher warning. Choose a folder your account can write to. You can skip the source instructions and go straight to [Make your first song](#make-your-first-song).

The desktop installer includes the app. The first setup downloads the engines and models you choose. Song generation requires a CUDA-capable NVIDIA GPU, a current driver, an internet connection for setup and plenty of free disk space. Node.js is only needed when running from source.

## Run the app

Use Windows x64 with Node.js 24 and npm. Choose a short, writable local folder.

Download the source from **Code → Download ZIP** and extract it. Open a terminal in the folder containing `package.json` and run these commands.

```powershell
npm.cmd ci
npm.cmd start
```

For future launches, run `npm.cmd start` in the same folder.

## Make your first song

1. Open **Engine room** and select **Install engine** for the song engine. Leave the app open while it downloads the runtime and models. You can check progress under **Jobs**.
2. Select **Start engine** if the engine is stopped. Wait for **Ready**.
3. Open **AI Song Studio** and describe a sound. Try “A bright, relaxed groove with brushed drums, upright bass and a gentle piano melody.”
4. Leave **Lyrics** blank for an instrumental. Choose **30 seconds** and select **Make a song**.
5. Open **Jobs → Songs** to play the result or save a copy.

If another app is using GPU memory, close it before your first test. The app runs one generation job at a time. The song engine uses a smaller planning model on lower-memory GPUs.

## Other tools

| Tool | What it does | What it uses |
| --- | --- | --- |
| Voice Studio | Read a script aloud or design a voice | Qwen3-TTS |
| Video Fixer | Denoise, sharpen, scale or smooth video | FFmpeg |
| Video Creator | Animate a still photo or generate a short scene | FFmpeg or Wan 2.1 |
| 3D Asset Studio | Turn an image into a textured GLB | A separately configured TripoSR runtime or Cora Asset Factory installation |
| Render Helper | Render a model as a still or turntable | Blender |
| Project Helper | Search a selected folder and ask about matching passages | Local search with optional Ollama |
| Game Maker | Build and play a side-scroller, then export it as HTML | Built-in game engine with optional local AI design |

Use **Engine room → Connect or locate engines** to set local paths or connect to an existing engine. FFmpeg and Blender are separate downloads.

## Local files and privacy

Use **My output folder** to find your work. The desktop app saves jobs and settings in `WorkshopData` under its user data directory. A portable build keeps that folder beside the executable. The browser preview uses `data/` in the project directory.

Jobs can include prompts, lyrics, local paths and excerpts from selected files. Share individual exports and keep the data folders private. Review logs and screenshots before posting them in an issue.

## Development

Run `npm.cmd test` to run the test suite. The media test requires FFmpeg on PATH. Use `npm.cmd run pack` to create an unpacked Windows build in `release/`. Engine and model downloads are separate.

See the [backend notes](backend/README.md), [transfer guide](PORTABLE.md) and [third-party inventory](THIRD-PARTY.md). The transfer guide and inventory describe a separately assembled full installation.
