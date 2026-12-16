# Motions Folder (`motions/`)

Drop `.vmd` motion files into this folder (or subfolders up to 2 levels deep), then open the **Expressions** panel and click **Refresh** to play them.

---

## Folder Structure (Optional Props & Backing Audio)

If you have multiple motion sets with their own props or backing tracks, place **each set in its own subfolder**:

```text
motions/
├─ HOW_TO_USE.md
├─ simple_dance.vmd               # Standalone character motion
└─ MySongSet/                     # Motion set with prop + BGM (auto-paired)
   ├─ character_motion.vmd        # Character motion (+ facial morphs)
   ├─ mic_motion.vmd              # Optional prop VMD (name contains mic / prop / weapon / マイク / 话筒 / 麦克风 / 道具)
   ├─ bgm.mp3                     # Optional backing audio (.mp3 / .wav / .ogg / .m4a / .flac)
   └─ prop/
      └─ mic.pmx                  # Optional prop model (.pmx / .pmd, same folder or 1 subfolder)
```

---

## 日本語 / 中文 / 한국어

- **日本語**: `.vmd` をこのフォルダ（またはサブフォルダ）に入れて、表情パネルの「更新」を押すと選択／ランダム再生できます。同じサブフォルダに道具用 `.pmx`・`.vmd` や伴奏音声（`.mp3 / .wav` 等）を入れると自動で同期再生されます（ゲームモード中は音声付き VMD を自動再生しません）。
- **中文**: 將 `.vmd` 放入此資料夾（建議不同套組各自建一個子資料夾），在「表情」面板點「更新」即可選擇或隨機播放。同資料夾內的道具 `.pmx`／`.vmd` 與伴奏音檔（`.mp3 / .wav` 等）會自動配對同步播放（Game Mode 下不會自動播放帶聲音的動作）。
- **한국어**: `.vmd` 파일을 이 폴더(또는 하위 폴더)에 넣고 표정 패널에서「새로고침」을 누르면 선택/무작위 재생됩니다. 같은 하위 폴더에 소품 `.pmx`/`.vmd` 및 음원(`.mp3`/`.wav` 등)을 넣으면 자동으로 동기화됩니다.

> Note: User motion files in `motions/` are excluded by `.gitignore` and are never distributed with this repository.
