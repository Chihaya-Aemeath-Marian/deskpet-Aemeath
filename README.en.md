# deskpet-Aemeath (v1.0)

[日本語](README.md) | **English**

A **local Windows "Aemeath" 3D desktop AI chat system** built with Electron + Vite + Three.js (`MMDLoader` / `CCDIKSolver` / `MMDAnimationHelper`).  
Supports real-time lip-synced speech synthesis via **GPT-SoVITS v2Pro** (also works seamlessly in text-only mode when TTS is offline) alongside both **Cloud APIs (Google Gemini, OpenAI-compatible)** and **Local LLM Servers (Ollama, llama.cpp, etc.)**.

> [!CAUTION]
> **[Important Copyright & Usage Notice]**  
> This project is an **unofficial fan-made tool for personal use** and is not affiliated with *Wuthering Waves* or Guangzhou Kuro Technology Co., Ltd. (KURO GAMES).  
> This repository contains **NO `.pmx` 3D model data, textures, original voice actor audio, or API keys**. When using external models or audio, you must strictly follow the terms of their official distributors and rights holders. **Commercial use, redistribution, or any rights-infringing usage is strictly prohibited.**

---

## Key Features

### 1. 3D PMX Viewer & Animation
* **Transparent, Frameless, Always-on-Top Window**: Transparent background areas are click-through. Drag the character anywhere on your desktop, zoom with the mouse wheel, and toggle **Full Body / Bust** and window scale (`60%–180%`).
* **Natural Standing Pose & Autonomous Behavior**:
  * Contrapposto leg stance via `CCDIKSolver`, 2-bone analytical arm IK, blinking, breathing, hair/ribbon secondary sway, sleeve-cape gravity drape, and cursor gaze tracking.
  * Autonomous behavior state machine (wandering gaze, idle stance cycling, time-of-day reactions such as yawning/stretching) + **random `.vmd` motion playback** from the `motions/` folder.
* **Seamless Entrance, Exit & Outfit Switching**:
  * On startup, the character walks smoothly onto the screen after model loading finishes.
  * When switching outfits (multiple `.pmx` models supported), she walks off-screen, loads the new model cleanly in the background, and walks back in.
  * On quit, she waves goodbye with a farewell line before leaving.
* **Interactive Hit Zones & Synced Voice Reactions**: Head-patting (left-right swipe or click), cheek tap, and body tap trigger distinct expressions, animations, and localized cached voice lines.
* **Real-Time Lighting Controls**: Adjust brightness, color warmth, and rim light intensity live from the settings panel.

### 2. AI Chat, Voice Synthesis & Audio Reactivity
* **Multi-LLM Profiles**: Independently save and switch between Cloud APIs (Gemini, OpenAI-compatible, etc.) and Local LLM servers.
* **Multi-Language & Multi-Voice Presets (Supported Languages: Japanese / Chinese / English)**:
  * Configure and switch between multiple reference voices (`ref_audio_path`), reference texts, and persona prompts per language.
  * Includes public, AI-usable female Japanese voice samples (F1 / F2) from the **JVNV Corpus (CC BY-SA 4.0)**.
  * **Seamless TTS-Offline Mode**: Works cleanly as text chat even when TTS is not running, automatically scaling speech bubble display duration based on reply length.
* **Microphone Input (STT) & System Audio Reactivity**: Talk via the microphone button, and enable **Music Reaction (`音反応`)** to sway rhythmically to your PC's system audio playback (Windows loopback capture).
* **Scheduled Reminders & Chimes**: Optional 30-minute, 60-minute, or top-of-the-hour break reminders (zero LLM token cost).

### 3. Chat History, Low-Token Long-Term Memory & Cache Management
* **Searchable History & Instant Audio Replay**: Chat logs are saved locally; search by keyword and click **`▶ 再生`** to replay past replies with synced expressions and lip-sync.
* **Scheduled Cache Cleanup**: Cached `.wav` audio is automatically pruned by retention days (default: 7 days) and max size (default: 200 MB) while preserving text history.
* **Low-Token Long-Term Memory & Affection**: Stores up to 15 compact memory notes and affection level (Lv.1–Lv.5) in `memory.json` (toggleable ON/OFF).

---

## Supported 3D Models (Download Separately)

> [!NOTE]
> Because redistribution of 3D model files is prohibited, **no `.pmx` files are included in this repository**. Please download them directly from the official distribution pages below and link them following the setup steps.

Official Distributor: ***Wuthering Waves* Official (Guangzhou Kuro Technology Co., Ltd. / KURO GAMES)**

| Outfit | Official Distribution Page (AplayBox) |
| :--- | :--- |
| **Aemeath (Uniform)** | https://www.aplaybox.com/details/model/aSj9BWmAJGLd |
| **Aemeath (Battle Outfit)** | https://www.aplaybox.com/details/model/VAUBif86B0mu |
| **Aemeath (Child)** | https://www.aplaybox.com/details/model/A04Gv0dhsIe2 |

---

## Setup & Configuration Guide

### 1. Prerequisites
* Install **Node.js (LTS recommended)** on Windows 10 / 11.
* Download the 3D `.pmx` models from the official AplayBox links above and extract them to any local folder.
* *(Optional, for voice output)* Prepare **GPT-SoVITS v2Pro** separately.

### 2. Download & First Launch
1. Download the archive directly via **`<> Code` → `Download ZIP`** at the top-right of this repository page (or from **Releases**) and extract it to any folder.
2. Open a terminal (PowerShell / Command Prompt) inside the extracted folder and run:
   ```bash
   npm install
   npm run build:web
   ```
3. Launch the app via **`start-pet.bat`** (or `npx electron .`).

### 3. Link 3D Models (Outfits)
1. Open **`設定` (Settings) → `衣装管理` (Outfit Management)** from the bottom bar.
2. Select an outfit slot (`制服`, `戦闘服`, `小エイメス`), click **`選択` (Browse)** next to `PMXモデル`, and select your extracted `.pmx` file (you can also add any other PMX model via **`新規` (New)**).
3. Click **`保存` (Save)**. You can now switch outfits with animated transitions from the **`衣装`** dropdown in the **`表情`** panel.

### 4. Configure AI Chat (LLM)
Open **`設定` (Settings) → `LLM設定` (LLM Settings)**, choose your preferred backend, and click **`保存` (Save)** (saved locally in `pet-config.json`, ignored by Git):

* **Cloud API (Gemini / OpenAI-compatible, etc.)**
  * Enter the `LLM URL`, `LLMモデル`, and `API Key` for the API you use (tested with `gemini-3.5-flash-lite`; no heavy GPU required for the LLM).
* **Local LLM Server**
  * A local LLM server runs an AI model directly on your own PC and exposes an OpenAI-compatible local API (via tools like **Ollama** or **llama.cpp**), allowing offline chat with zero API fees *(please look up setup instructions for your preferred runner and hardware)*.
  * Once your local server is running, enter its URL and model name in the app and save.
  * **Suggested Hardware Guidelines**:
    * `qwen2.5:7b` (Ollama): ~8 GB+ VRAM (16 GB+ RAM)
    * `Qwen4-35B-A3B IQ4_XS` (llama.cpp): ~16 GB+ VRAM + 32 GB+ RAM (24 GB VRAM recommended for full GPU offload)

### 5. Configure Voice System — GPT-SoVITS (Optional)
*Note: Text chat, expressions, and all motions work normally even without TTS connected.*
1. Edit `C:\path\to\GPT-SoVITS` inside **`start-gpt-sovits-api.bat`** to point to your own GPT-SoVITS folder (or create a gitignored `local-paths.bat` in the same directory containing `set "GPT_SOVITS_DIR=your\path\to\GPT-SoVITS"`).
2. Start the API server via **`start-gpt-sovits-api.bat`** (or **`TTS起動`** in-app; default `http://127.0.0.1:9880`).
3. Open **`設定` → `言語設定` (JA / ZH / EN)**, specify your `参照音声 (.wav)` and `参照文`, and click **`保存`** (Japanese works out-of-the-box with the bundled public JVNV voice samples).

### 6. Motions & Customization (Optional)
* Place your `.vmd` motion files in `motions/` or pick a custom folder via **`設定` → `VMDフォルダ`** to enable random VMD playback.
* Toggle **`音反応 ON`** in the **`表情`** panel to make the character sway to your PC's music playback.

---

## Global Shortcuts

| Shortcut | Action |
| :--- | :--- |
| `Alt + Shift + A` | Bring the desktop pet to the front and focus the chat input |
| `Alt + Shift + H` | Toggle desktop pet visibility (Show / Hide) |

---

## Project Structure

```text
deskpet-Aemeath/
├── electron/
│   ├── main.cjs              # Electron main process, IPC, custom protocol & cache manager
│   └── preload.cjs           # Secure renderer preload bridge
├── src/
│   ├── main.ts               # UI, chat, history, voice reactions & reminders
│   ├── styles.css            # Transparent overlay UI styling
│   ├── types.ts              # TypeScript type definitions
│   └── pet/
│       ├── PmxPetViewer.ts   # Three.js MMD/PMX renderer, IK, autonomous motions & lip-sync
│       ├── TtsClient.ts      # Web Audio playback & spectral vowel lip-sync
│       └── SystemAudioBeat.ts# Windows system audio loopback & beat detector
├── assets/                   # Taskbar & system tray icons
├── voices/ja/                # Public JVNV Corpus voice samples (CC BY-SA 4.0)
├── motions/                  # User folder for custom .vmd motion files
├── start-pet.bat             # One-click launch script
├── start-gpt-sovits-api.bat  # GPT-SoVITS API launcher (configure path)
├── start-ollama.bat          # Ollama local server launcher
└── pet-config.example.json   # Example configuration template
```

---

## Credits & Acknowledgements

We gratefully acknowledge the following open-source libraries, public voice corpora, and tools used in this project:

### Bundled Voice Samples
> [!IMPORTANT]
> To protect the rights and copyrights of the original voice actors, this repository bundles **only public corpus audio explicitly licensed for AI speech synthesis**.  
> If you configure your own reference audio locally, please respect all copyrights, voice rights, and terms of service, and strictly refrain from unauthorized publication, redistribution, or rights-infringing use (all usage is solely at the user's own responsibility).

* **JVNV Corpus (Japanese Emotional Speech Corpus)**
  * Creator / Rights Holder: Saruwatari Lab, The University of Tokyo (non-verbal-removed version from [litagin/jvnv_corpus_v1_no_nv](https://huggingface.co/datasets/litagin/jvnv_corpus_v1_no_nv))
  * Bundled files: `voices/ja/jvnv_F1_happy_regular_02.wav`, `voices/ja/jvnv_F2_happy_regular_02.wav`
  * License: **CC BY-SA 4.0**

### Libraries & Integrations (Open-Source & APIs)
* **Three.js** ([threejs.org](https://threejs.org/) / MIT License) — `MMDLoader`, `TGALoader`, `CCDIKSolver`, `MMDAnimationHelper`
* **Electron** (MIT License) / **Vite** (MIT License) / **TypeScript** (Apache-2.0)
* **GPT-SoVITS** ([RVC-Boss/GPT-SoVITS](https://github.com/RVC-Boss/GPT-SoVITS) / MIT License) — Local multilingual TTS
* **llama.cpp** ([ggml-org/llama.cpp](https://github.com/ggml-org/llama.cpp) / MIT License) / **Ollama** (MIT License) — Local LLM inference
* **Google Gemini API** — Cloud LLM integration

---

## Security & Privacy

* **100% Open Source**: This repository contains no obfuscated code or precompiled mystery `.exe` binaries. You can inspect every file and build/run it directly in your own environment.
* **Local-First & Zero Telemetry**: Your settings, API keys, chat history, memory notes, and audio cache are stored strictly on your local PC. Nothing is ever sent to the author or any tracking server.
* **User-Controlled Network Access**: Outbound requests only go to the Cloud LLM API you explicitly configure (if used). With a local LLM + local TTS, the entire app runs 100% offline.

---

## ⚠️ Copyright & Important Notices (Please Read Carefully)

> [!CAUTION]
> * **Unofficial Fan Project**: This is an unofficial personal fan-made tool. All copyrights and intellectual property rights for the character and *Wuthering Waves* belong to **Guangzhou Kuro Technology Co., Ltd. (KURO GAMES)**.
> * **No Models or Personal Data Included**: This repository contains **NO `.pmx` 3D models, textures, `.vmd` motions, personal audio files, or API keys**.
> * **Model Terms Compliance**: You must comply with all terms of the official `.pmx` distributions (no redistribution, no commercial use, no R-18 or inappropriate usage).
> * **Voice Actor & Audio Rights Protection**: Only public AI-permitted corpus audio (JVNV Corpus / CC BY-SA 4.0) is included. Strictly refrain from unauthorized use, sharing, or redistribution of copyrighted or voice-actor-owned audio.
> * **Disclaimer**: The author assumes no responsibility for any issues, disputes, or damages arising from the use of this software or any external models, audio, or APIs. Use entirely **at your own responsibility**.
