const labels = {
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
