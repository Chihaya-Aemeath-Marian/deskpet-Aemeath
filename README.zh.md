# deskpet-Aemeath (v1.1)

[日本語](README.md) | **中文** | [English](README.en.md) | [한국어](README.ko.md)

基于 Electron + Vite + Three.js（`MMDLoader` / `CCDIKSolver` / `MMDAnimationHelper`）构建的 **Windows 本地「爱弥斯」3D 桌面 AI 聊天系统**。  
支持通过 **GPT-SoVITS v2Pro** 实现实时口型同步语音合成（未连接语音系统时也可流畅进行纯文字对话），并同时支持**云端 API（Gemini / OpenAI 兼容等）**与**本地 LLM 服务器（Ollama / llama.cpp 等）**。

> [!CAUTION]
> **【版权与使用重要声明】**  
> 本项目为**非官方粉丝自制（个人使用）工具**，与原作《鸣潮（Wuthering Waves）》及广州库洛科技有限公司（KURO GAMES）无任何关联。  
> 本仓库**不包含任何 `.pmx` 3D 模型数据、贴图、原作声优语音或 API Key**。使用外部模型或语音时，请务必遵守官方发布方与权利人的相关协议，**严禁商用、二次分发或任何侵权行为**。

---

## 主要功能

### 1. 3D PMX 视图与动画
* **分离窗口与透明置顶显示**：
  * 将 3D 角色舞台与悬浮控制栏／面板分离，透明背景区域支持鼠标穿透。角色与控制栏均可自由拖拽到桌面任意位置（双击控制栏顶部手柄可自动吸附回角色身旁）。
  * **全身 / 半身切换**：带平滑镜头推拉动画的一键切换；支持滚轮或设置滑块调整角色大小（50%–200%）。
  * **角色右键菜单**：在角色身上右键即可快速操作置顶、游戏模式、隐藏角色、仅隐藏／显示 UI、重置大小、隐藏到托盘。
* **自然站姿与自主行为**：
  * `CCDIKSolver` 自然前后脚站姿、二段解析 IK 手臂动作、眨眼、呼吸、头发／丝带二次摆动、袖纱重力自然下垂、光标视线跟随。
  * 自主行为状态机（自动视线游走、待机姿势切换、按时段打哈欠／伸懒腰等）＋ **`.vmd` 动作目录随机播放**。
* **流畅进退场与换装演出**：启动、切换服装（支持注册多套 `.pmx`）与退出时均有自然过渡与多语言台词反馈。
* **部位互动与实时打光**：摸头（左右滑动／点击）、点脸颊、点身体均会触发不同表情与动作；支持实时调节亮度、色温与轮廓光。

### 2. 游戏模式、双主题与四语言界面
* **游戏模式（完全点击穿透 / `Alt + Shift + G`）**：
  * 开启后自动隐藏控制面板，并让角色窗口完全鼠标穿透，不干扰操作。
  * **全屏游戏自动识别（支持 Windows 10 / 11）**：检测到独占全屏或无边框／窗口化全屏游戏处于前台时自动开启游戏模式，退出或切出后自动恢复（自动排除浏览器与常规桌面软件，不会误触发）。
* **4 语言界面与双主题**：
  * 界面语言：**日本語（默认）／中文（支持简体／繁体切换）／English／한국어**。
  * 主题：**飞行雪绒**（浅色）／**靛青宇宙**（深色）。

### 3. AI 对话、语音合成与音乐律动
* **多 LLM 配置档**：可为云端 API（Gemini / OpenAI 兼容等）与本地 LLM 服务器分别保存配置并随时切换。
* **多语言对话与多语音预设（日语／中文／英语／韩语）**：
  * 每种语言均可配置多组参考音频（`ref_audio_path`）、参考文本与角色性格设定。
  * 内置公开且允许用于 AI 语音合成的 **JVNV 语料库（CC BY-SA 4.0）** 女性日语示例音频（F1 / F2）。
  * **离线 TTS 也能正常使用**：未启动语音服务时文字对话、表情与动作照常运行，气泡显示时长会根据回复字数自动判定。
* **麦克风语音输入（STT）与系统音乐律动**：支持麦克风语音输入，开启 **音反应 ON** 后可跟随电脑播放的音乐（Windows 系统音频回环）摇摆。
* **定时提醒与整点报时**：支持每 30 分钟／每 60 分钟／整点休息提醒（不消耗 LLM Token）。

### 4. 对话历史、省 Token 长期记忆与缓存管理
* **历史搜索与语音缓存重播**：本地保存聊天记录，支持关键词搜索与 **`▶ 播放`** 一键重现当时表情、口型与语音。
* **自动定期清理缓存**：`.wav` 音频缓存按保留天数（默认 7 天）与容量上限（默认 200 MB）自动清理，文字记录永久保留。
* **省 Token 长期记忆与好感度**：在 `memory.json` 中保存最多 15 条简短记忆与好感度（Lv.1–Lv.5，可随时开关）。

---

## 适配 3D 模型（请自行下载并关联）

> [!NOTE]
> 因官方协议禁止二次分发模型文件，本仓库**不包含任何 `.pmx` 模型**。请从以下官方发布页面自行下载后，按下方步骤在软件内关联使用。

官方发布：**《鸣潮 / Wuthering Waves》官方（广州库洛科技有限公司 / KURO GAMES）**

| 服装名称 | 官方发布页（模之屋 / AplayBox） |
| :--- | :--- |
| **爱弥斯（制服）** | https://www.aplaybox.com/details/model/aSj9BWmAJGLd |
| **爱弥斯（战斗服）** | https://www.aplaybox.com/details/model/VAUBif86B0mu |
| **爱弥斯（幼年期）** | https://www.aplaybox.com/details/model/A04Gv0dhsIe2 |

---

## 安装与配置步骤

### 1. 环境准备
* 在 Windows 10 / 11 安装 **Node.js（推荐 LTS 版本）**。
* 从上方官方链接下载 3D 模型（`.pmx`）并解压到本地任意文件夹。
* （如需语音播报）请自行准备 **GPT-SoVITS v2Pro**。

### 2. 下载与首次启动
1. 点击本仓库页面右上角 **`<> Code` → `Download ZIP`**（或前往 **Releases**）直接下载压缩包并解压。
2. 在解压后的文件夹内打开终端（PowerShell / 命令提示符），运行：
   ```bash
   npm install
   npm run build:web
   ```
3. 运行 **`start-pet.bat`**（或 `npx electron .`）启动程序。

### 3. 关联 3D 模型（服装）
1. 点击底部控制栏 **`设置` → `外观`（服装管理）**。
2. 选择服装槽位，点击 `PMX模型` 旁的 **`选择`** 指定已解压的 `.pmx` 文件（也可点击 **`新建`** 添加其他 PMX 模型）。
3. 点击 **`保存`**，之后即可在 **`表情`** 面板一键切换服装。

### 4. 配置 AI 对话（LLM）
进入 **`设置` → `AI对话`**，选择使用方式并点击 **`保存`**（配置仅保存在本地 `pet-config.json`，不会被 Git 追踪）：

* **云端 API（Gemini / OpenAI 兼容等）**
  * 填入您所使用的 API 的 `LLM URL`、`模型名称` 与 `API Key`（已使用 `gemini-3.5-flash-lite` 验证通过，无需高配显卡）。
* **本地 LLM 服务器**
  * 指在您自己的电脑上运行 AI 模型，并通过 **Ollama**、**llama.cpp** 等工具提供 OpenAI 兼容本地接口，可离线免费对话（*具体搭建方式请根据您的设备环境自行检索*）。
  * 启动本地服务后，在软件内填入对应 URL 与模型名称保存即可。
  * **参考硬件建议**：
    * `qwen2.5:7b`（Ollama）：建议显存 8GB 及以上（内存 16GB 及以上）
    * `Qwen4-35B-A3B IQ4_XS`（llama.cpp）：建议显存 16GB 及以上＋内存 32GB 及以上（全显存加载建议 24GB 显存）

### 5. 配置语音系统（GPT-SoVITS，可选）
*注：即使不连接语音系统，文字对话、表情与所有动作均可正常使用。*
1. 将 **`start-gpt-sovits-api.bat`** 中的 `C:\path\to\GPT-SoVITS` 修改为您的 GPT-SoVITS 文件夹路径（或在同目录创建会被 Git 忽略的 `local-paths.bat`，写入 `set "GPT_SOVITS_DIR=您的路径"`）。
2. 运行 **`start-gpt-sovits-api.bat`**（或在软件内点击 **`启动TTS`**）启动服务（默认 `http://127.0.0.1:9880`）。
3. 在 **`设置` → `语音`** 选择语言标签，指定 `参考音频 (.wav)` 与 `参考文本` 并 **`保存`**（日语可直接使用内置的 JVNV 公开示例音频）。

### 6. 动作与其他自定义（可选）
* 将 `.vmd` 动作文件放入 `motions/` 文件夹，或在 **`设置` → `语音` → `VMD目录`** 中指定路径即可随机播放。
* 在 **`表情`** 面板开启 **`音反应 ON`** 即可跟随电脑播放的音乐律动。

---

## 全局快捷键

| 快捷键 | 功能 |
| :--- | :--- |
| `Alt + Shift + A` | 将控制面板置前并聚焦聊天输入框 |
| `Alt + Shift + G` | 开关游戏模式（完全点击穿透） |
| `Alt + Shift + H` | 隐藏到托盘／恢复显示整个程序 |

---

## 目录结构

```text
deskpet-Aemeath/
├── electron/
│   ├── main.cjs              # Electron 主进程、IPC、自定义协议与缓存管理
│   ├── preload.cjs           # 安全渲染进程桥接
│   ├── config.cjs            # 配置校验、规范化与持久化
│   ├── windows.cjs           # 窗口显隐、控制栏停靠与右键菜单定义
│   ├── win32-frame.cjs       # Win10 / Win11 透明无框窗口修正
│   ├── fullscreen-watch.cjs  # 全屏／无边框游戏自动检测（游戏模式联动）
│   ├── bounds.cjs            # 多显示器边界与锚点计算
│   └── i18n.cjs              # 主进程与托盘 4 语言字典
├── src/
│   ├── main.ts               # 控制面板与对话逻辑
│   ├── stage.ts              # 3D 角色舞台窗口控制
│   ├── types.ts              # TypeScript 类型定义
│   ├── i18n/                 # 4 语言界面词典（ja / zh / en / ko）
│   ├── content/              # 多语言互动与提醒台词
│   ├── ui/                   # 控制栏、面板、设置页、视口与气泡
│   ├── styles/               # 双主题与样式表
│   ├── state/                # 配置同步状态
│   └── pet/
│       ├── PmxPetViewer.ts   # Three.js MMD/PMX 渲染、二段解析 IK、自主动作与口型同步
│       ├── framing.ts        # 全身／半身镜头构图计算
│       ├── RenderScheduler.ts# 自适应省电渲染调度器
│       ├── TtsClient.ts      # Web Audio 播放与频谱口型解析
│       └── SystemAudioBeat.ts# Windows 系统音频回环与节拍检测
├── assets/                   # 任务栏与系统托盘图标
├── voices/ja/                # JVNV 公开语音样本 (CC BY-SA 4.0)
├── motions/                  # 用户自定义 .vmd 动作目录
├── start-pet.bat             # 一键启动脚本
├── start-gpt-sovits-api.bat  # GPT-SoVITS API 启动脚本（需按需修改路径）
├── start-ollama.bat          # Ollama 本地服务启动脚本
└── pet-config.example.json   # 配置文件示例
```

---

## 引用、借用与鸣谢（Credits & Acknowledgements）

### 内置语音素材
> [!IMPORTANT]
> 为保护原作声优的权益与版权，本仓库**仅内置官方明确允许用于 AI 语音合成的公开语料音频**。  
> 若您在本地自行配置其他参考音频，请尊重版权、声音权与相关条款，严禁未经授权公开发布、二次分发或侵权使用（一切后果由使用者自行承担）。

* **JVNV Corpus（日语情感语音语料库）**
  * 权利方／作者：东京大学 猿渡研究室（使用 [litagin/jvnv_corpus_v1_no_nv](https://huggingface.co/datasets/litagin/jvnv_corpus_v1_no_nv) 去非言语版本）
  * 内置文件：`voices/ja/jvnv_F1_happy_regular_02.wav`、`voices/ja/jvnv_F2_happy_regular_02.wav`
  * 协议：**CC BY-SA 4.0**

### 使用的开源库与工具
* **Three.js**（[threejs.org](https://threejs.org/) / MIT License）— `MMDLoader`、`TGALoader`、`CCDIKSolver`、`MMDAnimationHelper`
* **Electron**（MIT License） / **Vite**（MIT License） / **TypeScript**（Apache-2.0）
* **GPT-SoVITS**（[RVC-Boss/GPT-SoVITS](https://github.com/RVC-Boss/GPT-SoVITS) / MIT License）— 本地多语言 TTS
* **llama.cpp**（[ggml-org/llama.cpp](https://github.com/ggml-org/llama.cpp) / MIT License） / **Ollama**（MIT License）— 本地 LLM 推理
* **Google Gemini API** — 云端 LLM 对接

---

## 安全性与隐私（Security & Privacy）

* **全部源码公开**：本仓库不含任何混淆代码或不明预编译 `.exe`，您可以完整审查所有源码后在本地自行构建运行。
* **纯本地存储、零遥测**：您的配置、API Key、聊天记录、长期记忆与音频缓存均仅保存在本地电脑中，不会向作者或第三方服务器上传任何数据。
* **网络访问完全受控**：对外请求仅连接您主动填写的云端 LLM API；搭配本地 LLM 与本地 TTS 可实现 100% 离线运行。

---

## ⚠️ 版权与注意事项（请务必阅读）

> [!CAUTION]
> * **非官方项目**：本工具为个人非官方二次创作程序，角色与《鸣潮（Wuthering Waves）》的全部版权与知识产权归 **广州库洛科技有限公司（KURO GAMES）** 所有。
> * **不含模型与个人数据**：本仓库**不包含 `.pmx` 3D 模型、贴图、`.vmd` 动作、个人语音或 API Key**。
> * **遵守模型使用条款**：自行从官方页面下载的 `.pmx` 模型，请严格遵守禁止二次分发、禁止商用、禁止 R18 及违背公序良俗等规定。
> * **保护声优与音频版权**：仅内置允许 AI 使用的公开语料（JVNV Corpus / CC BY-SA 4.0），严禁未经授权使用、公开或分发受版权及声音权保护的音频。
> * **免责声明**：因使用本工具及外部模型、音频或 API 产生的任何纠纷或损失，作者概不负责，请全部**由使用者自行承担责任**。
