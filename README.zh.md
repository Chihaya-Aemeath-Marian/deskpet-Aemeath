# deskpet-Aemeath (v1.1)

[日本語](README.md) | 简体中文 | [한국어](README.ko.md) | [English](README.en.md)

**爱弥斯桌宠**是一款在 Windows 本地运行的 3D AI 对话应用，基于 Electron、Vite 和 Three.js（`MMDLoader`、`CCDIKSolver`、`MMDAnimationHelper`）构建。

支持云端 API（Gemini、OpenAI 兼容接口等）和本地大语言模型服务（Ollama、llama.cpp 等）。接入 **GPT-SoVITS v2Pro** 后可合成语音并实时同步口型，未接入时仍可使用文字对话。

> [!CAUTION]
> **版权与使用须知**
>
> 本项目是面向个人使用的非官方同人作品，与《鸣潮》（Wuthering Waves）及广州库洛科技有限公司（KURO GAMES）无关联。
>
> 仓库不包含 `.pmx` 模型、贴图、原作配音演员的录音或 API 密钥。使用模型和外部音频时，请遵守官方发布方及权利人的条款，严禁商用、二次分发或侵权使用。

---

## 主要功能

[更新日志](CHANGELOG.md) · [模型目录说明](models/README.md)

### 1. 3D PMX 模型与动画

* **双窗口布局**。人物舞台和控制面板各自独立。缩放人物时，界面的位置和大小保持不变。拖动 Dock 顶部把手可单独移动面板，双击把手可让面板回到人物旁边。
* **透明窗口与置顶**。无边框窗口的透明区域允许点击穿透。拖动人物可移动位置，滚轮和滑块支持 50%–200% 缩放。全身、半身视图按模型实际包围盒取景，减少头部、袖口和衣摆被裁切的情况。多屏布局变化时，越界窗口会移回可用区域。
* **人物右键菜单**。可切换置顶、隐藏人物、显示或收起控制面板，或一键将人物大小复位到 100%。
* **独立隐藏人物（模式 A）**。在 Dock 隐藏人物后，控制面板仍可使用，3D 渲染自动暂停。再次点击可恢复显示。
* **游戏模式**。通过 Dock 的「更多」、托盘菜单或 `Alt+Shift+G` 切换。开启后控制面板隐藏，整个人物窗口允许点击穿透且无法获得焦点，拖动、摸头和右键菜单均停用。退出后恢复正常操作，原先隐藏的人物仍保持隐藏。
* **主题与语言**。在「设置」→「外观」选择「飞行雪绒」（默认亮色）或「靛青宇宙」（暗色）。界面可在中文、日语、英语和韩语间独立切换，不影响对话语言。内置中文台词支持简体和繁体。
* **动态渲染**。待机目标为 30 FPS，交互时为 60 FPS。根据窗口尺寸和缩放状态动态调整渲染像素比（DPR）。
* **自然站姿与自主动作**。通过 `CCDIKSolver` 和分阶段逆向运动学（IK）实现重心偏移和手臂动作，配合眨眼、呼吸、发丝与飘带摆动、衣袖自然下垂和视线跟随。人物会自行转移视线、切换站姿，随时段打哈欠或伸懒腰，也可随机播放 `.vmd` 动作。
* **入场、换装与退场**。模型加载后从屏幕外入场。换装时继续显示当前人物，同时准备新模型及贴图。成功后切换并释放旧模型不再使用的资源，失败时保留原有服装。退出时播放告别台词和挥手动作。
* **分区互动与灯光**。左右轻划或点击头部、轻点脸颊或身体，可触发表情、动作和多语言语音。可实时调整亮度、色温和轮廓光。

### 2. AI 对话、语音合成与音乐律动

* **多组模型配置**。可分别保存并切换云端 API 和本地 LLM 服务。
* **多语言与音色预设**。日语、中文、英语和韩语可分别设置多组参考音频（`ref_audio_path`）、参考文本和角色提示词。随附 JVNV 语料库的 F1、F2 公开女声样本（CC BY-SA 4.0）。未连接 TTS 时仍可文字对话，气泡显示时长随回复长度调整。
* **麦克风输入（STT）与音乐律动**。语音识别跟随对话语言，韩语使用 `ko-KR`。可用性取决于运行环境的语音识别支持。开启音乐律动后，人物会跟随 Windows 回环音频中的节拍摆动。
* **定时提醒**。可选择每 30 分钟、每 60 分钟或每个整点提醒休息，不消耗 LLM 令牌。

### 3. 对话历史、长期记忆与缓存

* **历史搜索与重播**。对话记录保存在本机，支持关键词搜索。播放缓存语音时可重现表情和口型。
* **自动清理**。按保留天数（默认 7 天）和容量上限（默认 200 MB）清理 `.wav` 缓存，保留文字记录。
* **长期记忆与好感度**。可选用精简记忆以减少令牌消耗。`memory.json` 最多保存 15 条简短事实和好感度（Lv.1–Lv.5）。

---

## 支持的 3D 模型（需单独下载）

> [!NOTE]
> 模型禁止二次分发。请从下列官方页面自行下载，并将模型连同贴图解压到对应目录。

官方发布方为《鸣潮 / Wuthering Waves》运营方广州库洛科技有限公司（KURO GAMES）。

| 服装 | 官方发布页面（模之屋 / AplayBox） | 解压目录 |
| :--- | :--- | :--- |
| **爱弥斯（制服）** | https://www.aplaybox.com/details/model/aSj9BWmAJGLd | `models/uniform/` |
| **爱弥斯（战斗服）** | https://www.aplaybox.com/details/model/VAUBif86B0mu | `models/combat/` |
| **爱弥斯（幼少期）** | https://www.aplaybox.com/details/model/A04Gv0dhsIe2 | `models/childhood/` |

---

## 安装与配置

### 1. 准备环境

* 在 Windows 10 / 11 上安装 Node.js，推荐 LTS 版本。
* 从上表下载需要的模型。解压项目后，在首次启动前将模型解压到对应目录，保留贴图的相对路径。
* 如需语音合成，请另行准备 GPT-SoVITS v2Pro。

### 2. 下载与首次启动

1. 通过仓库的 **Code → Download ZIP** 或 **Releases** 下载并解压项目。
2. 在项目根目录打开 PowerShell 或命令提示符，执行以下命令。

   ```shell
   npm install
   npm run build:web
   ```

3. 双击 `start-pet.bat`，也可运行 `npx electron .`。若缺少 `dist/index.html`，批处理会先构建前端，再直接启动 Electron 并退出，运行期间不会保留命令行窗口。
4. 如需避免启动时闪现控制台，构建后可为 `node_modules\electron\dist\electron.exe` 创建 Windows 快捷方式。将参数设为 `.`，起始位置设为项目根目录，图标选择 `assets/aemeath-avatar.ico`。

### 3. 自动关联模型与手动换装

1. 启动时，程序仅为未设置路径或路径已失效的默认服装查找模型。已有有效路径会保留。
2. 优先查找对应目录下的第一个 `.pmx` 文件，再查找其直接子目录。无需手动选路径。若在运行期间解压，请重启应用。
3. 使用其他目录时，在「设置」→「外观」→「服装管理」中选择或新建服装，指定 PMX 文件并点击「保存服装」。在「表情」面板即可换装。

### 4. 配置 AI 对话（LLM）

在「设置」→「AI 对话」→「模型配置」选择服务并保存。配置保存在本地 `pet-config.json` 中，Git 默认忽略该文件。

* **云端 API**。使用 Gemini 或 OpenAI 兼容服务时，填写接口 URL、模型名和 API Key。原项目已测试 `gemini-3.5-flash-lite`。云端推理无需在本机配置高性能推理显卡。
* **本地 LLM**。自行安装并启动 Ollama、llama.cpp 等服务，提供 OpenAI 兼容接口，填写 URL 和模型名并保存。使用本地模型可离线对话，无需支付云端推理费用。硬件配置可参考以下示例。
  * `qwen2.5:7b`（Ollama）建议显存至少 8 GB，内存至少 16 GB。
  * `Qwen4-35B-A3B IQ4_XS`（llama.cpp）建议显存至少 16 GB，内存至少 32 GB。模型全部加载到 GPU 时建议使用 24 GB 显存。

### 5. 配置 GPT-SoVITS（可选）

未接入语音合成时，文字对话、表情和动作仍可使用。

1. 在项目根目录新建 `local-paths.bat`，写入 `set "GPT_SOVITS_DIR=C:\path\to\GPT-SoVITS"`，将示例路径换成实际安装目录。也可直接修改 `start-gpt-sovits-api.bat` 中的路径。
2. 运行 `start-gpt-sovits-api.bat` 或点击「启动 TTS」。默认服务地址为 `http://127.0.0.1:9880`。
3. 在「设置」→「语音」中选择对话语言（日语、中文、英语或韩语），指定参考音频（`.wav`）和参考文本并保存。日语可使用随附的 JVNV 样本。

### 6. 动作与其他设置（可选）

* 将 `.vmd` 动作放入 `motions/`，或在「设置」中指定「动作目录」，即可随机播放。
* 在「表情」面板开启「音乐律动」，让人物跟随电脑播放的音乐摆动。

---

## 全局快捷键

| 快捷键 | 功能 |
| :--- | :--- |
| `Alt+Shift+A` | 退出游戏模式，显示控制面板并聚焦聊天输入框 |
| `Alt+Shift+H` | 隐藏或显示整个应用，保留人物的独立显隐状态 |
| `Alt+Shift+G` | 切换游戏模式，退出后恢复正常鼠标交互 |

点击托盘图标也可退出游戏模式。

---

## 目录结构

```text
deskpet-Aemeath/
├── electron/
│   ├── main.cjs              # 主进程、IPC、自定义协议和缓存
│   ├── config.cjs            # 配置与模型自动索引
│   ├── windows.cjs           # 窗口显隐与定位
│   ├── i18n.cjs              # 原生菜单翻译
│   └── preload.cjs           # 渲染进程桥接
├── src/
│   ├── main.ts               # 控制面板、对话、历史、语音及提醒
│   ├── stage.ts              # 人物舞台与交互
│   ├── ui/                   # Dock 与操作面板
│   ├── i18n/                 # 四种界面语言词典
│   ├── styles.css            # 透明界面样式
│   ├── types.ts              # TypeScript 类型定义
│   └── pet/
│       ├── PmxPetViewer.ts   # Three.js PMX 渲染、IK、自主动作与口型同步
│       ├── RenderScheduler.ts # 帧率与 DPR 调度
│       ├── OutfitLoader.ts    # 服装加载与切换
│       ├── ModelResources.ts  # 3D 资源释放
│       ├── TtsClient.ts      # Web Audio 播放与频谱口型分析
│       └── SystemAudioBeat.ts# 系统回环音频与节拍检测
├── assets/                   # 任务栏与托盘图标
├── models/                   # uniform/、combat/、childhood/（模型需另行下载）
├── voices/ja/                # JVNV 公开语音样本 (CC BY-SA 4.0)
├── motions/                  # 用户添加的 .vmd 动作
├── start-pet.bat             # 桌宠启动脚本
├── start-gpt-sovits-api.bat  # GPT-SoVITS API 启动脚本
├── start-ollama.bat          # Ollama 服务启动脚本
└── pet-config.example.json   # 配置示例
```

---

## 引用与致谢（Credits & Acknowledgements）

感谢以下开源项目、公开语音语料库及其贡献者。

### 随附语音素材

> [!IMPORTANT]
> 为保护原作配音演员的权益和著作权，仓库仅随附明确允许用于 AI 语音合成的公开语料库样本。
>
> 自行配置参考音频时，请尊重著作权、声音权益及各项使用条款。请勿侵权使用、擅自公开或再次分发生成的语音。使用者须自行承担相应责任。

* **JVNV Corpus（日语情感语音语料库）**
  * 制作与权利归属为东京大学猿渡研究室。使用 [litagin/jvnv_corpus_v1_no_nv](https://huggingface.co/datasets/litagin/jvnv_corpus_v1_no_nv) 移除非语言声音的版本。
  * 随附文件为 `voices/ja/jvnv_F1_happy_regular_02.wav` 和 `voices/ja/jvnv_F2_happy_regular_02.wav`。
  * 许可证为 **CC BY-SA 4.0**。

### 依赖库与外部服务（Open-Source & APIs）

* **Three.js**（[threejs.org](https://threejs.org/) / MIT License）— `MMDLoader`・`TGALoader`・`CCDIKSolver`・`MMDAnimationHelper`
* **Electron**（MIT License） / **Vite**（MIT License） / **TypeScript**（Apache-2.0）
* **GPT-SoVITS**（[RVC-Boss/GPT-SoVITS](https://github.com/RVC-Boss/GPT-SoVITS) / MIT License）— 本地多语言语音合成
* **llama.cpp**（[ggml-org/llama.cpp](https://github.com/ggml-org/llama.cpp) / MIT License） / **Ollama**（MIT License）— 本地 LLM 推理
* **Google Gemini API** — 云端 LLM 服务

---

## 安全与隐私（Security & Privacy）

* **源码公开**。仓库不包含混淆代码或来源不明的预编译 `.exe` 文件。可在本地审阅源码、构建并运行应用。
* **本地存储，无遥测**。配置、API 密钥、聊天记录、长期记忆和语音缓存保存在本机。应用不会将这些文件作为遥测数据上传给开发者或第三方。
* **服务连接**。启用云端对话时，请求会发送至用户配置的 LLM API。语音输入使用运行环境提供的识别功能，音频处理位置取决于具体实现。如需离线使用，请搭配本地 LLM、本地 TTS 和文字输入。

---

## 版权与使用注意事项（请务必阅读）

> [!CAUTION]
> * **非官方项目**。本工具是个人制作的非官方同人程序。角色及《鸣潮》（Wuthering Waves）相关著作权和知识产权均归广州库洛科技有限公司（KURO GAMES）所有。
> * **未随附模型及个人数据**。仓库不含 `.pmx` 模型、贴图、`.vmd` 动作、个人音频文件或 API 密钥。
> * **遵守模型条款**。请自行从官方页面获取模型，遵守禁止二次分发、商用、R18 用途及违反公序良俗等规定。
> * **保护配音演员及声音权益**。随附音频仅来自允许 AI 语音合成的公开语料库（JVNV Corpus / CC BY-SA 4.0）。未经授权，请勿使用、公开或分发受著作权或声音权益保护的音频。
> * **免责声明**。因使用本工具、外部模型、外部音频或各类 API 产生的任何问题或损害，制作者均不承担责任。请使用者自行承担责任并妥善使用。
