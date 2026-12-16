const labels = {
  outputLanguage: {"zh": "对话与语音输出语言", "ja": "会話と音声出力の言語", "en": "Chat and speech output language", "ko": "대화 및 음성 출력 언어"},
  personaTitle: {"zh": "性格与口吻", "ja": "性格・口調", "en": "Personality and tone", "ko": "성격과 말투"},
  personaLanguage: {"zh": "正在编辑 AI 角色提示词", "ja": "AIキャラクターのプロンプトを編集中", "en": "Editing AI character prompt", "ko": "AI 캐릭터 프롬프트 편집 중"},
  engineTitle: {"zh": "① 本地语音引擎（GPT-SoVITS）", "ja": "① ローカル音声エンジン（GPT-SoVITS）", "en": "① Local speech engine (GPT-SoVITS)", "ko": "① 로컬 음성 엔진 (GPT-SoVITS)"},
  checkingTts: {"zh": "检测中…", "ja": "確認中…", "en": "Checking…", "ko": "확인 중…"},
  engineHint: {"zh": "选择包含 api_v2.py 的目录，启动服务后测试连接。", "ja": "api_v2.py のあるフォルダを選び、起動後に接続を確認します。", "en": "Choose the folder containing api_v2.py, start the service, then test the connection.", "ko": "api_v2.py가 있는 폴더를 선택하고 서비스를 시작한 뒤 연결을 확인하세요."},
  engineDir: {"zh": "GPT-SoVITS 目录", "ja": "GPT-SoVITS フォルダ", "en": "GPT-SoVITS folder", "ko": "GPT-SoVITS 폴더"},
  ttsAddress: {"zh": "TTS 地址", "ja": "TTS アドレス", "en": "TTS URL", "ko": "TTS 주소"},
  startService: {"zh": "启动服务", "ja": "サービスを起動", "en": "Start service", "ko": "서비스 시작"},
  testConnection: {"zh": "测试连接", "ja": "接続テスト", "en": "Test connection", "ko": "연결 테스트"},
  cloneTitle: {"zh": "② 音色克隆预设（按语言编辑）", "ja": "② 言語別の音声クローン設定", "en": "② Voice presets by language", "ko": "② 언어별 음성 복제 설정"},
  cloneHint: {"zh": "选择 3–10 秒清晰无杂音的 .wav 音频，填写录音原话后试听。", "ja": "雑音のない 3～10 秒の .wav を選び、録音内容を入力して試聴します。", "en": "Choose a clean 3–10 second .wav clip and enter its exact transcript to preview the voice.", "ko": "잡음 없는 3~10초 .wav 파일을 선택하고 녹음 내용을 그대로 입력한 뒤 미리 들어 보세요."},
  referenceWav: {"zh": "参考音频 (.wav)", "ja": "参照音声 (.wav)", "en": "Reference (.wav)", "ko": "참조 음성 (.wav)"},
  referenceText: {"zh": "参考台词", "ja": "参照テキスト", "en": "Transcript", "ko": "참조 대사"},
  speechSpeed: {"zh": "语速", "ja": "話す速さ", "en": "Speech speed", "ko": "말하기 속도"},
  previewVoice: {"zh": "试听测试", "ja": "試聴", "en": "Preview voice", "ko": "미리 듣기"},
  previewLine: {"zh": "你好，这是语音试听。", "ja": "こんにちは、音声のテストです。", "en": "Hello, this is a voice test.", "ko": "안녕하세요. 음성 테스트입니다."},
  needReference: {"zh": "请先选择参考音频 (.wav)", "ja": "参照音声 (.wav) を選択してください", "en": "Choose a reference .wav file first.", "ko": "참조 음성(.wav)을 먼저 선택하세요."},
  ttsOffline: {"zh": "TTS 离线，请启动服务并检查地址", "ja": "TTS はオフラインです。起動とアドレスを確認してください", "en": "TTS is offline. Start the service and check the URL.", "ko": "TTS가 오프라인입니다. 서비스와 주소를 확인하세요."},
  previewFailed: {"zh": "试听失败，请检查参考音频和台词", "ja": "試聴できません。参照音声とテキストを確認してください", "en": "Preview failed. Check the reference clip and transcript.", "ko": "미리 듣기 실패. 참조 음성과 대사를 확인하세요."},
  openVoiceSettings: {"zh": "点击前往语音设置", "ja": "クリックして音声設定を開く", "en": "Click to open voice settings", "ko": "클릭하여 음성 설정 열기"},
  motionTitle: {"zh": "动作目录", "ja": "モーションフォルダ", "en": "Motion folder", "ko": "모션 폴더"},
  motionHint: {"zh": "放入 .vmd 后可在表情面板选择或随机播放（同文件夹内的道具 .pmx/.vmd 与伴奏音频会自动同步）。", "ja": ".vmd を入れると表情パネルから選択／ランダム再生できます（同フォルダ内の道具 .pmx/.vmd や伴奏音声も自動連動）。", "en": "Drop .vmd files here to pick or shuffle from Expressions (companion prop .pmx/.vmd and audio in the same folder sync automatically).", "ko": ".vmd 파일을 넣으면 표정 패널에서 선택/무작위 재생할 수 있습니다(같은 폴더의 소품 .pmx/.vmd 및 음원 자동 연동)."},
  motionDir: {"zh": "VMD 动作目录", "ja": "VMD フォルダ", "en": "VMD folder", "ko": "VMD 모션 폴더"},
  gameMode: {"zh": "游戏模式（点击穿透）", "ja": "ゲームモード（クリック透過）", "en": "Game mode (click-through)", "ko": "게임 모드(클릭 통과)"},
  gameModeOn: {"zh": "游戏模式已开启，按 Alt+Shift+G 或点击托盘图标退出", "ja": "ゲームモード ON（Alt+Shift+G またはトレイアイコンで解除）", "en": "Game mode on. Press Alt+Shift+G or click the tray icon to exit.", "ko": "게임 모드가 켜졌습니다. Alt+Shift+G 또는 트레이 아이콘으로 해제하세요."},
  gameModeOff: {"zh": "游戏模式已关闭，已恢复正常操作", "ja": "ゲームモード OFF（通常操作に戻りました）", "en": "Game mode off. Normal controls restored.", "ko": "게임 모드가 꺼졌습니다. 다시 조작할 수 있습니다."},
  showPanel: {zh:'显示控制面板',ja:'操作パネルを表示',en:'Show controls',ko:'제어판 표시'},
  hidePanel: {zh:'收起控制面板',ja:'操作パネルを隠す',en:'Hide controls',ko:'제어판 숨기기'},
  resetSize: {zh:'复位人物大小',ja:'人物サイズをリセット',en:'Reset character size',ko:'캐릭터 크기 초기화'},
  hidePet: {zh:'隐藏人物', ja:'人物を隠す', en:'Hide character', ko:'캐릭터 숨기기'},
  showPet: {zh:'显示人物', ja:'人物を表示', en:'Show character', ko:'캐릭터 표시'},
  hideToTray: {zh:'隐藏到托盘', ja:'トレイに隠す', en:'Hide to tray', ko:'트레이로 숨기기'},
  "title": {
    "zh": "爱弥斯 · 3D 桌宠",
    "ja": "エイメス 3D デスクトップペット",
    "en": "Aemeath · 3D desktop pet",
    "ko": "에이메스 · 3D 데스크톱 펫"
  },
  "panel": {
    "zh": "显示或隐藏面板",
    "ja": "コントロールパネル表示切替",
    "en": "Toggle panel",
    "ko": "패널 표시 전환"
  },
  "top": {
    "zh": "显示在最前",
    "ja": "常に最前面に表示",
    "en": "Always on top",
    "ko": "항상 위에 표시"
  },
  "reset": {
    "zh": "移至右下角",
    "ja": "位置を右下にリセット",
    "en": "Reset to bottom right",
    "ko": "오른쪽 아래로 이동"
  },
  "start": {
    "zh": "启动本地 LLM",
    "ja": "ローカル LLM を起動",
    "en": "Start local LLM",
    "ko": "로컬 LLM 시작"
  },
  "stop": {
    "zh": "停止 LLM",
    "ja": "LLM を停止",
    "en": "Stop LLM",
    "ko": "LLM 중지"
  },
  "tts": {
    "zh": "启动 GPT-SoVITS API",
    "ja": "GPT-SoVITS API を起動",
    "en": "Start GPT-SoVITS API",
    "ko": "GPT-SoVITS API 시작"
  },
  "quit": {
    "zh": "退出",
    "ja": "終了",
    "en": "Quit",
    "ko": "종료"
  },
  "dir": {
    "zh": "请设置 LLAMA_CPP_DIR 或手动启动服务",
    "ja": "環境変数 LLAMA_CPP_DIR が未設定です。llama.cpp フォルダを指定するか、llama-server を手動で起動してください。",
    "en": "Set LLAMA_CPP_DIR or start the server manually",
    "ko": "LLAMA_CPP_DIR을 설정하거나 서버를 직접 시작하세요"
  },
  "exe": {
    "zh": "找不到 llama-server.exe",
    "ja": "llama-server.exe が見つかりません",
    "en": "Missing llama-server.exe",
    "ko": "llama-server.exe 없음"
  },
  "model": {
    "zh": "找不到模型",
    "ja": "モデルファイルが見つかりません",
    "en": "Missing model",
    "ko": "모델 없음"
  },
  "startError": {
    "zh": "LLM 启动失败",
    "ja": "LLM を起動できませんでした",
    "en": "LLM failed to start",
    "ko": "LLM 시작 실패"
  },
  "stopError": {
    "zh": "LLM 停止失败",
    "ja": "LLM を停止できませんでした",
    "en": "LLM failed to stop",
    "ko": "LLM 중지 실패"
  },
  "missingScript": {
    "zh": "找不到 start-gpt-sovits-api.bat",
    "ja": "start-gpt-sovits-api.bat が見つかりません",
    "en": "Missing start-gpt-sovits-api.bat",
    "ko": "start-gpt-sovits-api.bat 없음"
  },
  "pmx": {
    "zh": "选择 PMX 模型",
    "ja": "PMXモデルを選択",
    "en": "Choose PMX model",
    "ko": "PMX 모델 선택"
  },
  "audio": {
    "zh": "选择 GPT-SoVITS 参考音频",
    "ja": "GPT-SoVITS 参照音声を選択",
    "en": "Choose GPT-SoVITS reference audio",
    "ko": "GPT-SoVITS 참조 오디오 선택"
  },
  "vmd": {
    "zh": "选择 VMD 动作目录",
    "ja": "VMD モーションフォルダを選択",
    "en": "Choose VMD folder",
    "ko": "VMD 폴더 선택"
  },
  "key": {
    "zh": "请先设置云端 API Key",
    "ja": "クラウドAPIの API Key が未設定です。設定パネルに入力してください。",
    "en": "Set the cloud API key first",
    "ko": "클라우드 API 키를 설정하세요"
  },
  "empty": {
    "zh": "LLM 返回空响应",
    "ja": "LLM から空の応答が返されました",
    "en": "Empty LLM response",
    "ko": "LLM 응답이 비어 있습니다"
  },
  "cloud": {
    "zh": "云端连接失败，请检查地址、密钥和网络",
    "ja": "クラウドLLMに接続できません。URL・API Key・ネットワークを確認してください",
    "en": "Check cloud URL, key and network",
    "ko": "클라우드 주소, 키 및 네트워크 확인"
  },
  "local": {
    "zh": "请先启动本地 LLM",
    "ja": "ローカルLLMに接続できません。LLMを起動してください",
    "en": "Start the local LLM first",
    "ko": "로컬 LLM을 먼저 시작하세요"
  },
  "ref": {
    "zh": "请先选择参考音频",
    "ja": "参照音声を選択してください",
    "en": "Select reference audio first",
    "ko": "참조 오디오를 먼저 선택하세요"
  },
  "api": {
    "zh": "请启动 GPT-SoVITS api_v2.py",
    "ja": "GPT-SoVITS APIに接続できません。api_v2.pyを起動してください",
    "en": "Start GPT-SoVITS api_v2.py",
    "ko": "GPT-SoVITS api_v2.py를 시작하세요"
  }
};
exports.translate = (lang, key) => labels[key][lang] ?? labels[key].ja;
