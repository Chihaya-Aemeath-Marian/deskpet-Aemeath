# deskpet-Aemeath (v1.1)

[日本語](README.md) | **中文** | [English](README.en.md) | [한국어](README.ko.md)

基于 Electron 39 + Vite + Three.js（`MMDLoader` / `CCDIKSolver` / `MMDAnimationHelper`）构建的 **Windows 本地「爱弥斯」3D 桌面 AI 桌宠**。  
支持**云端 LLM（Gemini / OpenAI 兼容等）**与**本地 LLM（Ollama / llama.cpp 等）**，并支持多组自定义本地兼容 TTS 引擎实时口型同步语音对话（未连接 TTS 也可纯文字使用）。

> **相关文档**：📘 [安装与使用指南（GUIDE.md）](GUIDE.md) ｜ 📝 [v1.1 更新日志（CHANGELOG.md）](CHANGELOG.md) ｜ 💃 [VMD 动作配置指南（motions/HOW_TO_USE.md）](motions/HOW_TO_USE.md)

> [!CAUTION]
> **【版权与使用重要声明】**  
> 本项目为**非官方同人（仅供个人学习与体验）工具**，与《鸣潮（Wuthering Waves）》及广州库洛科技有限公司（KURO GAMES）无任何关联。  
> 本仓库**不包含任何 `.pmx` 3D 模型、贴图、原作声优语音或 API Key**。使用外部模型与语音素材时，请严格遵守官方分发方及权利人的使用条款，**严禁商用、二次分发或任何侵权行为**。

---

## 核心特性

* **3D 渲染与物理表现**：透明置顶双窗口分离架构、全身／半身平滑缩放、屏幕角落防偏移、3 种渲染风格（`精細実機` / `軽量トゥーン` / `原版ソフト`）、按服装独立保存全局与分部位材质参数（顔／目／肌／髪／服／飾・FX）及自定义质感预设、头发／袖子／裙摆布料物理、眼球先行平滑视线追踪、自律动作与头／脸／身 3D 部位互动。
* **增强型 `.vmd` 动作系统**：下拉列表选播／随机播放／VMD 音量调节（0%–100%）、同子目录伴随道具（`.pmx`+`.vmd`）与伴奏音频自动同步、30fps 烘焙动作 60/120 FPS 平滑补帧、起播表情归零与闭眼防叠加保护、结束 0.78 秒全身平滑过渡回站姿。
* **AI 对话与多 TTS 引擎管理**：多组 LLM 配置自由切换、多组自定义本地 TTS 引擎（支持新增／删除、引擎目录与可选 `.bat / .exe` 启动脚本）、对话栏实时语音音量滑块（0%–100%，不影响口型同步）、四语 UI 与对话（日／中 简繁切换／英／韩）、麦克风语音输入（STT）、系统音乐律动反应、定时提醒、本地历史检索回放与低 Token 长期记忆。
* **游戏模式与高刷／多屏／触屏适配**：支持 `30 / 60 / 120 FPS` 帧率选择（游戏模式与待机自动锁定 `30 FPS`）、全屏／无边框游戏自动检测与完全鼠标穿透、混合 DPI 多显示器一键切换（2K / 4K / 竖屏副屏触控如 HYTE Y70 Touch）、28 款可选应用图标。

完整 v1.1 改动请查看 [CHANGELOG.md](CHANGELOG.md)。

---

## 快速开始

> [!NOTE]
> 依据模型分发条款，本仓库不包含 `.pmx` 模型文件。请前往以下官方页面自行下载并在设置中关联或放入 `models/` 目录。

| 服装 | 官方配布页面（《鸣潮》官方 / 模之屋 AplayBox） |
| :--- | :--- |
| **爱弥斯（制服）** | https://www.aplaybox.com/details/model/aSj9BWmAJGLd |
| **爱弥斯（战斗服）** | https://www.aplaybox.com/details/model/VAUBif86B0mu |
| **爱弥斯（幼年）** | https://www.aplaybox.com/details/model/A04Gv0dhsIe2 |

```bash
npm install
npm run build:web
# 之后双击 start-pet.bat（或运行 npx electron .）
```

> [!TIP]
> ### 📘 完整安装・配置・使用指南 → **[打开 GUIDE.md](GUIDE.md)**
> 模型关联、LLM / 本地 TTS 引擎配置、`.vmd` 动作与伴奏目录规则、多屏切换及日常操作的详细步骤，请参阅 **[GUIDE.md](GUIDE.md)**。

---

## 全局快捷键

| 快捷键 | 功能 |
| :--- | :--- |
| `Alt + Shift + A` | 显示操作栏并聚焦到对话输入框 |
| `Alt + Shift + G` | 切换游戏模式（完全鼠标穿透、自动 30 FPS） |
| `Alt + Shift + H` | 隐藏／恢复整个应用（收纳至系统托盘） |

---

## 致谢与引用（Credits & Acknowledgements）

> [!IMPORTANT]
> 为保护原作声优权益与版权，本仓库**仅内置明确允许用于 AI 语音合成的公开语料样本**。自行配置其他参考音频时请尊重版权与声音权益，切勿擅自公开或二次分发。

* **JVNV Corpus（日语情感语音语料库）**：东京大学 猿渡研究室（[litagin/jvnv_corpus_v1_no_nv](https://huggingface.co/datasets/litagin/jvnv_corpus_v1_no_nv) / **CC BY-SA 4.0**）— 内置：`voices/ja/jvnv_F1_happy_regular_02.wav`、`jvnv_F2_happy_regular_02.wav`
* **开源依赖与生态**：[Three.js](https://threejs.org/) (MIT) / Electron (MIT) / Vite (MIT) / TypeScript (Apache-2.0) / [GPT-SoVITS](https://github.com/RVC-Boss/GPT-SoVITS) (MIT) / [llama.cpp](https://github.com/ggml-org/llama.cpp) (MIT) / Ollama (MIT) / Google Gemini API

---

## 安全性与隐私（Security & Privacy）

* **源码完全公开**：不含任何混淆代码或来源不明的预编译 `.exe`。
* **纯本地保存、无遥测**：配置、API Key、聊天记录、长期记忆与语音缓存全部仅存储在本地硬盘。
* **不扫描进程与游戏名称**：全屏自动游戏模式仅检测窗口全屏状态，绝不读取或上传用户的进程列表或正在游玩的游戏名称。
* **完全可控的网络通信**：配合本地 LLM 与本地 TTS 可实现 100% 离线运行。

---

## ⚠️ 版权与免责声明（请务必阅读）

> [!CAUTION]
> * **非官方项目**：本工具为个人非官方二次创作软件。《鸣潮（Wuthering Waves）》及相关角色的一切著作权与知识产权均归 **广州库洛科技有限公司（KURO GAMES）** 所有。
> * **不含模型与个人数据**：本仓库不包含任何 `.pmx` 模型、贴图、`.vmd` 动作、个人语音或 API Key。
> * **遵守素材条款**：请严格遵守官方 `.pmx` 模型及第三方语音素材的使用规范，**禁止二次分发、商用、R18 或违背公序良俗的用途**。
> * **免责声明**：使用本工具及外部模型、语音、API 所产生的一切问题与责任均由**使用者自行承担**，作者不承担任何连带责任。
