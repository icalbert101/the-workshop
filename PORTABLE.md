# Taking The Workshop to another computer

The finished app can live in one folder. AI engines can be much larger than the app and may need their own setup.

## Folder installer and desktop icon

The transfer pack includes **Install Workshop.cmd** and **Install-Workshop.ps1**. Open **Install Workshop.cmd** from the complete app folder. It copies the app, included engines, and included models to `%LOCALAPPDATA%\Programs\The Workshop`, checks the copied files, and creates **The Workshop** on your desktop. This is a folder installer, not a single EXE installer. It does not need administrator access or change Windows security settings. It does not copy the first person's outputs, settings, model cache, or helper session state.

Installation requires the finished `release-manifest.json` checklist. If that file is missing, a listed engine/model file is incomplete, or a model download is still pending, installation stops with “bundle is still being prepared.” This prevents an unfinished pack being installed. The checklist records build-computer checks; it does not promise identical speed or memory use on another computer.

The embedded song pack keeps its interpreter, packages, source and checkpoints together. Its old build caches and computer-specific Python environments are excluded. A finished embedded song pack does not need to download those weights again after copying.

The destination must be new. If it already exists, the installer stops without replacing it. An interrupted copy may leave an incomplete new folder; keep the source pack until the copied app has opened successfully. To choose a different new folder, run `Install-Workshop.ps1 -Destination "D:\The Workshop"` from PowerShell. To use the copy directly without another large copy, use **Start Workshop.cmd**.

If Windows blocks the launcher or script, keep its security protection enabled. The current app and runtime are unsigned; acceptance on one PC does not guarantee acceptance on another. A publisher-signed build would need a real signing certificate. The folder installer does not establish publisher trust and is not a workaround for a blocked program.

For an **RTX 5060**, the actual available GPU memory shown in the app determines which jobs fit. Close other GPU apps and begin with a short test. A model/runtime being present is not proof that every generation setting works on that GPU. The RTX 5060 must still be tested on that computer. GPU drivers remain a separate installation; do not copy driver files.

## Use a portable copy

1. Copy the **whole** transfer folder from your thumb drive to a writable folder on the other computer, such as `Documents\The Workshop`. Running from a local SSD is faster than a thumb drive.
2. Leave `portable.flag` beside `The Workshop.exe`.
3. Open `Start Workshop.cmd` or `The Workshop.exe`.
4. Open the app and make a short test. The finished full pack includes its engines and models; settings let you choose external tools if desired.

Your outputs and settings stay in `WorkshopData` inside this folder when `portable.flag` is present. Without that flag, the app uses your Windows user profile instead. Keep a backup of `WorkshopData` before updating the app. Closing the app before copying gives you a complete snapshot.

The app does not need an administrator account. Installing or updating the NVIDIA driver may need one. First-time engine downloads need internet. After setup, local jobs can run offline if their engine and all needed model files are present.

## Make the transfer folder from source

First build with `npm run pack`. Then run:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\Make-Transfer.ps1 -Destination "D:\Workshop-Transfer"
```

To include already-downloaded voice models, give the **models folder**, which contains `voice` and possibly `cache`:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\Make-Transfer.ps1 -Destination "D:\Workshop-With-Models" -ModelFolder "C:\MyWorkshop\resources\models" -EngineFolder "C:\MyWorkshop\resources\engines"
```

To include your saved output files too, add `-DataFolder "C:\MyWorkshop\WorkshopData"`. Only do this if you want those files on the other computer. The helper leaves out old app settings, which may contain paths that only work on the first PC. It also skips Python virtual environments. Those contain computer-specific paths. The new embedded runtime under `resources\engines\voice` is different: keep that entire folder, including its packages. The helper copies it intact.

The helper requires a new destination and does not delete files. A failed copy may leave an incomplete new folder; it does not damage the source. A successful copy contains `transfer-manifest.json`. Check its date before handing the folder over.

Plan on a 128 GB thumb drive for the full suite, then confirm it fits the final verified pack size before copying. The full pack size is not final while downloads are running. Format the drive as exFAT or NTFS: FAT32 cannot hold some large engine files. Install to the other PC's SSD. If Windows reports a missing Visual C++ DLL, install Microsoft's official x64 runtime from https://aka.ms/vs/17/release/vc_redist.x64.exe .

The new full pack includes a separate TripoSR asset engine. Do not substitute an old Cora virtual environment: those environments can contain paths and compiled files tied to their original computer. Check the finished pack's validation notes for the tested asset engine.

## What transfers, and what needs setup

| Item | What to do |
|---|---|
| App, game maker, simple file search | Copy the complete app folder |
| Saved games | Copy the exported HTML files; open them in a browser |
| Voice model files | Copy the full `models` folder to avoid downloading again |
| Voice runtime | Use a supplied portable runtime if present, otherwise run voice setup on the new computer |
| Wan video model and runtime | Keep `resources\models\video` and `resources\engines\video` together, or run video setup |
| NVIDIA driver | Install for the destination computer; do not copy driver files |
| ACE-Step song server | Included embedded runtime and checkpoints move together; start from the app |
| TripoSR 3D engine | Included runtime, source and models move together |
| Blender | Included portable copy moves with the tools folder |
| FFmpeg | Keep the bundled copy, or choose a local copy in settings |
| Ollama | Included runtime and helper model move together; start from the app |

An RTX 5060 can have less available memory than an RTX 5080. Check the memory shown by the app instead of guessing from the card name. On an 8 GB card, close other GPU apps and use short voice takes. If the engine still runs out of memory, that setup is not yet supported at the selected model size. The app does not claim that every model will fit or silently replace it with a lower-quality one.

## Prefer an installer?

Run `npm run dist` on the build computer. Copy `Workshop-Setup-0.2.0.exe` from `release` onto the thumb drive. On the destination computer, double-click it and install for the current Windows user. This installs the app; it does not automatically move your separate song server, Cora installation, Blender or downloaded models.

The NSIS EXE is optional and unsigned. It does not include all model and engine folders from the transfer pack, and may be blocked by Windows. The folder installer above includes whatever engines and models are present and gives you a desktop shortcut. It does not register a Windows uninstaller; back up your generated work before manually removing its folder.
