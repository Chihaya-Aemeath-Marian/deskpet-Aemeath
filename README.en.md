# deskpet-Aemeath (v1.1)

[日本語](README.md) | [中文](README.zh.md) | **English** | [한국어](README.ko.md)

A **Windows local 3D desktop AI companion for Aemeath**, built with Electron 39 + Vite + Three.js (`MMDLoader` / `CCDIKSolver` / `MMDAnimationHelper`).  
Supports both **cloud LLM APIs (Gemini / OpenAI-compatible)** and **local LLM servers (Ollama / llama.cpp)**, plus **multi-profile local compatible TTS engines** with real-time lip-sync (also works in text-only mode without TTS).

> **Docs**: 📘 [Setup & Usage Guide (GUIDE.md)](GUIDE.md) | 📝 [v1.1 Changelog (CHANGELOG.md)](CHANGELOG.md) | 💃 [VMD Folder Guide (motions/HOW_TO_USE.md)](motions/HOW_TO_USE.md)

> [!CAUTION]
> **Copyright & Non-Official Notice**  
> This is an **unofficial fan-made project for personal use only**, unaffiliated with *Wuthering Waves* or KURO GAMES.  
> **No `.pmx` 3D models, textures, official voice actor audio, or API keys are included** in this repository. Please follow all official distribution terms and **never use external assets for commercial purposes, redistribution, or infringement**.

---

## Key Features

* **3D Viewer & Physics**: Split transparent always-on-top windows, smooth Full/Bust zoom, corner-safe scaling & panel toggle, 3 render styles (`enhanced` / `cel` / `classic`), per-outfit global & per-part material tuning (`face / eye / skin / hair / cloth / accent`) + saved custom look presets, cloth & hair/ribbon secondary physics, smooth eye-leading gaze, autonomous idle & 3D body hit zones.
* **Enhanced `.vmd` Playback**: VMD selector with play/random/refresh & volume control (0%–100%), automatic companion prop (`.pmx` + `.vmd`) & backing audio sync, smooth 60/120 FPS SLERP interpolation for 30fps baked VMDs, clean startup morph reset & eye-closure clamp, and universal 0.78s full-skeleton SLERP exit transition.
* **AI Chat & Multi-Profile TTS**: Multi-profile LLM & custom local TTS engine manager (add/delete profiles, engine folder + optional `.bat / .exe` launch script), quick Voice Volume slider (0%–100%) in both Talk & Voice settings (preserving lip-sync accuracy), 4-language UI & chat (`ja / zh / en / ko`), mic STT, system audio beat reaction, timed reminders, searchable voice-cached history & low-token memory.
* **Game Mode, High-FPS & Multi-Monitor/Touch**: Selectable `30 / 60 / 120 FPS` (Game Mode & idle auto-lock to `30 FPS`), auto fullscreen/borderless game detection with full click-through, mixed-DPI multi-monitor switcher (2K / 4K / portrait secondary touchscreens like HYTE Y70 Touch), and 28 selectable app icons.

See [CHANGELOG.md](CHANGELOG.md) for the full v1.1 changelog.

---

## Quick Start

> [!NOTE]
> Because model redistribution is prohibited, `.pmx` files are not bundled. Download the official models below and link them in Settings (or place them in `models/`).

| Outfit | Official Distribution Page (Wuthering Waves / AplayBox) |
| :--- | :--- |
| **Aemeath (Uniform)** | https://www.aplaybox.com/details/model/aSj9BWmAJGLd |
| **Aemeath (Combat)** | https://www.aplaybox.com/details/model/VAUBif86B0mu |
| **Aemeath (Childhood)** | https://www.aplaybox.com/details/model/A04Gv0dhsIe2 |

```bash
npm install
npm run build:web
# Then run start-pet.bat (or npx electron .)
```

> [!TIP]
> ### 📘 Full Setup, Configuration & Usage Guide → **[Open GUIDE.md](GUIDE.md)**
> For step-by-step instructions on model linking, LLM / local TTS setup, `.vmd` motion folder pairing, multi-monitor switching, and daily controls, please read **[GUIDE.md](GUIDE.md)**.

---

## Global Shortcuts

| Shortcut | Action |
| :--- | :--- |
| `Alt + Shift + A` | Bring control panel forward and focus chat input |
| `Alt + Shift + G` | Toggle Game Mode (full click-through, 30 FPS lock) |
| `Alt + Shift + H` | Show / hide the entire app to system tray |

---

## Credits & Acknowledgements

> [!IMPORTANT]
> To protect voice actors' rights, this repository **only bundles publicly licensed AI-permitted corpus samples**. When supplying your own reference audio, please respect copyright and voice rights and do not redistribute unauthorized audio.

* **JVNV Corpus**: Saruwatari Lab, The University of Tokyo ([litagin/jvnv_corpus_v1_no_nv](https://huggingface.co/datasets/litagin/jvnv_corpus_v1_no_nv) / **CC BY-SA 4.0**) — bundled: `voices/ja/jvnv_F1_happy_regular_02.wav`, `jvnv_F2_happy_regular_02.wav`
* **Open-Source & APIs**: [Three.js](https://threejs.org/) (MIT) / Electron (MIT) / Vite (MIT) / TypeScript (Apache-2.0) / [GPT-SoVITS](https://github.com/RVC-Boss/GPT-SoVITS) (MIT) / [llama.cpp](https://github.com/ggml-org/llama.cpp) (MIT) / Ollama (MIT) / Google Gemini API

---

## Security & Privacy

* **100% Open Source**: No obfuscated code or prebuilt `.exe` binaries.
* **Local-Only & Zero Telemetry**: Config, API keys, chat history, memory, and audio cache stay strictly on your local PC.
* **No Process / Game-Title Sniffing**: Fullscreen Game Mode only checks display fullscreen state; it never reads or reports running process lists or game names.
* **Offline Capable**: Works completely offline with a local LLM and local TTS server.

---

## ⚠️ Copyright & Disclaimer

> [!CAUTION]
> * **Unofficial Fan Project**: All rights to *Wuthering Waves* and its characters belong to **KURO GAMES**.
> * **No Models or Personal Data Included**: This repository contains no `.pmx` models, textures, `.vmd` motions, personal voices, or API keys.
> * **Compliance**: Always obey the official `.pmx` and audio terms (no redistribution, commercial use, R18, or policy-violating usage).
> * **Disclaimer**: Provided "as is" without warranty; all usage of this tool, external models, audio, and APIs is solely at the user's own responsibility.
