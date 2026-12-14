import './styles.css';
import { PmxPetViewer } from './pet/PmxPetViewer';
import { TtsPlayer } from './pet/TtsClient';
import { SystemAudioBeatDetector } from './pet/SystemAudioBeat';
import type {
  ChatMessage,
  ExpressionId,
  HistoryEntry,
  LanguageCode,
  LightingConfig,
  MemoryState,
  MotionId,
  PetConfig,
  ViewMode
} from './types';

const VALID_EXPRESSIONS = new Set<ExpressionId>([
  'normal',
  'smile',
  'happy',
  'wink',
  'angry',
  'sad',
  'surprised',
  'tsun',
  'star',
  'heart'
]);

const VALID_MOTIONS = new Set<MotionId>([
  'none',
  'wave',
  'nod',
  'tilt',
  'happy',
  'shy',
  'stretch',
  'yawn',
  'lookAround',
  'swayDance',
  'pet',
  'farewell'
]);

const EXPRESSIONS: Array<{ id: ExpressionId; label: string }> = [
  { id: 'normal', label: '通常' },
  { id: 'smile', label: '笑い' },
  { id: 'happy', label: 'にこり' },
  { id: 'wink', label: 'ウィンク' },
  { id: 'angry', label: '怒り' },
  { id: 'sad', label: '困る' },
  { id: 'surprised', label: 'びっくり' },
  { id: 'tsun', label: 'じと目' },
  { id: 'star', label: '星目' },
  { id: 'heart', label: 'はぁと' }
];

const MOTIONS: Array<{ id: Exclude<MotionId, 'none'>; label: string }> = [
  { id: 'pet', label: 'なでなで' },
  { id: 'wave', label: '手を振る' },
  { id: 'nod', label: 'うなずく' },
  { id: 'tilt', label: '首かしげ' },
  { id: 'happy', label: '喜ぶ' },
  { id: 'shy', label: '照れる' },
  { id: 'stretch', label: '背伸び' },
  { id: 'yawn', label: 'あくび' },
  { id: 'lookAround', label: 'きょろきょろ' },
  { id: 'swayDance', label: 'ゆらゆら' }
];

const REACTION_LINES: Record<LanguageCode, { pet: string[]; face: string[]; body: string[] }> = {
  ja: {
    pet: [
      'えへへ…くすぐったいよ～♪',
      'わぁ…もっと撫でてくれてもいいんだよ？',
      'ふふ、あなたの手、あったかいね～',
      'ん～…なんだか安心するなぁ♪'
    ],
    face: [
      'わっ、急につつかないでよ～！照れちゃうじゃない…',
      'もう、ほっぺ触るなんてずるいよ～',
      'えっ、顔に何かついてる？…べ、別に照れてないよ！'
    ],
    body: [
      'きゃっ！？びっくりしたぁ、いきなり触らないでよ～',
      'こらっ、どこ触ってるの！油断しないでね？',
      'ふーん、構ってほしいの？ちゃんと話しかけてよね～'
    ]
  },
  zh: {
    pet: [
      '欸嘿嘿…有點癢耶～',
      '哇…再多摸一會兒也可以喔？',
      '呼呼，你的手好溫暖喔～',
      '嗯～…不知怎麼覺得好安心呢'
    ],
    face: [
      '哇，不要突然戳我啦！會害羞的…',
      '真是的，戳臉頰太犯規了啦～',
      '欸，臉上有東西嗎？…才、才沒有害羞呢！'
    ],
    body: [
      '呀！？嚇我一跳，不要突然碰人家啦～',
      '喂，你在碰哪裡呀！別以為我不會生氣喔？',
      '哼～想找我玩的話，要好好跟我說話才行喔～'
    ]
  },
  en: {
    pet: [
      'Hehe, that tickles!',
      'Aww, you can pet me a little longer if you want.',
      'Your hand feels so warm.',
      'Mmm, that makes me feel so safe.'
    ],
    face: [
      'Hey, do not poke my cheek out of nowhere! That is embarrassing!',
      'Poking my face like that is totally unfair.',
      'Wait, is something on my face? I am not blushing!'
    ],
    body: [
      'Eek! You startled me! Do not touch me so suddenly!',
      'Hey, watch where your hands are going!',
      'Oh, you want attention? Just talk to me properly!'
    ]
  }
};

const REMINDER_LINES: Record<LanguageCode, string[]> = {
  ja: [
    'ねえねえ、あなた！そろそろ少し目を休めて、お水でも飲もうよ～',
    'ずっと画面を見っぱなしじゃない？ちょっと背伸びして休憩しよっ！',
    'おつかれさま！無理しすぎると私が心配になっちゃうから、少し休んでね。'
  ],
  zh: [
    '欸欸，該讓眼睛休息一下，順便喝口水囉～',
    '一直盯著螢幕會累的喔？一起伸個懶腰休息一下吧！',
    '辛苦啦！太勉強自己我會擔心的，先稍微休息一下吧。'
  ],
  en: [
    'Hey! Time to rest your eyes and grab a sip of water!',
    'You have been staring at the screen for a while. Let us stretch and take a short break!',
    'Good job working so hard! Take a little rest so I do not worry about you.'
  ]
};

const HOURLY_CHIME: Record<LanguageCode, (h: number) => string> = {
  ja: (h) => `${h}時だよ！ちょうど区切りがいいし、少し休憩しようね～`,
  zh: (h) => `現在 ${h} 點囉！剛好告一個段落，稍微休息一下吧～`,
  en: (h) => `It is ${h} o'clock! A great time to take a quick breather!`
};

const FAREWELL_LINES: Record<LanguageCode, string> = {
  ja: 'ちょっと充電するから、待てでね',
  zh: '我先去充一下電喔，等我一下下～',
  en: "I'm going to recharge for a bit, wait for me!"
};

const ENTER_LINES: Record<LanguageCode, string> = {
  ja: 'やっほー！お待たせ、今日も一緒にいようね♪',
  zh: '呀呼！久等啦，今天也要一起待著喔♪',
  en: "Hey there! Thanks for waiting, let's hang out today!"
};

const OUTFIT_OUT_LINES: Record<LanguageCode, string> = {
  ja: 'ちょっと着替えてくるね、すぐ戻るよ～♪',
  zh: '我去換一下衣服喔，馬上回來～♪',
  en: "I'll go change outfits real quick, be right back!"
};

const OUTFIT_IN_LINES: Record<LanguageCode, string> = {
  ja: 'お待たせ！この衣装、どうかな？似合ってる？',
  zh: '久等啦！這套衣服怎麼樣，適合我嗎？',
  en: 'Ta-da! How do I look in this outfit?'
};

const LANG_META: Record<
  LanguageCode,
  { short: string; label: string; bcp47: string; placeholderAi: string; placeholderTts: string }
> = {
  ja: {
    short: '日本語',
    label: '日本語設定',
    bcp47: 'ja-JP',
    placeholderAi: 'エイメスに話しかける（Enterで送信）',
    placeholderTts: '読み上げる日本語を入力（Enter）'
  },
  zh: {
    short: '中国語',
    label: '中国語設定',
    bcp47: 'zh-TW',
    placeholderAi: '中国語で話しかける（Enterで送信）',
    placeholderTts: '読み上げる中国語を入力（Enter）'
  },
  en: {
    short: '英語',
    label: '英語設定',
    bcp47: 'en-US',
    placeholderAi: '英語で話しかける（Enterで送信）',
    placeholderTts: '読み上げる英語を入力（Enter）'
  }
};

function affectionLevel(val: number): number {
  return val >= 80 ? 5 : val >= 60 ? 4 : val >= 40 ? 3 : val >= 20 ? 2 : 1;
}

async function bootstrap() {
  const canvas = document.getElementById('pet-canvas') as HTMLCanvasElement;
  const bubbleEl = document.getElementById('speech-bubble') as HTMLDivElement;
  const uiRoot = document.getElementById('ui-root') as HTMLDivElement;

  let vmdCount = 0;
  const viewer = new PmxPetViewer(canvas, (vmdName) => {
    const vmdStatusEl = document.getElementById('vmd-status');
    if (vmdStatusEl) {
      vmdStatusEl.textContent = vmdName ? `再生中: ${vmdName}` : `VMD ${vmdCount}件`;
    }
  });
  const ttsPlayer = new TtsPlayer((frame) => viewer.setLipSync(frame));
  let config: PetConfig = await window.petAPI.loadConfig();
  let memoryState: MemoryState = await window.petAPI.memoryLoad();

  const calcReadingDurationMs = (text: string, lang: LanguageCode = config.activeLang || 'ja'): number => {
    const clean = (text || '').replace(/\s+/g, ' ').trim();
    const len = clean.length;
    if (len === 0) return 3000;
    const ms = lang === 'en' ? 2400 + len * 85 : 2200 + len * 210;
    return Math.max(3500, Math.min(22000, Math.round(ms)));
  };

  let bubbleTimer: number | null = null;
  const showBubble = (text: string, durationMs?: number) => {
    const ms = durationMs ?? calcReadingDurationMs(text);
    bubbleEl.textContent = text;
    bubbleEl.classList.remove('hidden');
    if (bubbleTimer) window.clearTimeout(bubbleTimer);
    bubbleTimer = window.setTimeout(() => {
      bubbleEl.classList.add('hidden');
    }, ms);
  };

  uiRoot.innerHTML = `
    <div id="panel-talk" class="ui-card">
      <div class="row wrap">
        <span id="llm-dot" class="status-dot"></span>
        <span id="llm-status" class="status-text">LLM</span>
        <span id="tts-dot" class="status-dot" style="margin-left:4px;"></span>
        <span id="tts-status" class="status-text">TTS</span>
        <span id="affection-badge" class="badge" style="margin-left:4px;" title="好感度">♥ Lv.1</span>
        <button id="btn-lang-quick" class="btn" style="margin-left:auto;" title="会話・音声言語を切替">日本語</button>
        <select id="voice-quick-select" class="input" style="flex:0 1 auto;max-width:118px;padding:4px 6px;font-size:11px;" title="使用する音声プリセットを切替"></select>
        <button id="btn-mode-toggle" class="btn active">AI会話</button>
        <button id="btn-toggle-llm" class="btn">LLM起動</button>
        <button id="btn-clear-chat" class="btn" title="短期会話記憶をリセット">記憶消去</button>
        <button id="btn-start-api" class="btn">TTS起動</button>
      </div>
      <div class="row">
        <button id="btn-mic" class="btn" title="マイク音声入力">🎤</button>
        <input id="talk-input" class="input" type="text" placeholder="エイメスに話しかける（Enterで送信）" />
        <button id="btn-speak" class="btn primary">送信</button>
      </div>
      <div id="talk-error" class="error-text" style="display:none;"></div>
    </div>

    <div id="panel-expr" class="ui-card hidden">
      <div id="expr-list" class="row wrap"></div>
      <div class="divider"></div>
      <div id="motion-list" class="row wrap"></div>
      <div class="divider"></div>
      <div class="row wrap">
        <span class="label" style="min-width:34px;">衣装</span>
        <select id="outfit-quick-select" class="input" style="max-width:120px;padding:4px 6px;font-size:11.5px;"></select>
        <button id="btn-auto-behavior" class="btn active">自律動作 ON</button>
        <button id="btn-beat-react" class="btn">音反応 OFF</button>
        <button id="btn-vmd-random" class="btn">VMDランダム</button>
        <button id="btn-vmd-stop" class="btn">VMD停止</button>
        <span id="vmd-status" class="status-text" style="margin-left:auto;">VMD 0件</span>
      </div>
    </div>

    <div id="panel-history" class="ui-card hidden">
      <div class="row wrap">
        <button id="subtab-hist" class="btn active">会話履歴</button>
        <button id="subtab-mem" class="btn">長期記憶</button>
        <span id="audio-cache-size" class="status-text" style="margin-left:auto;">音声 0MB</span>
      </div>
      <div id="view-hist">
        <div class="row wrap" style="margin-bottom:6px;">
          <input id="history-search" class="input" type="text" placeholder="履歴を検索…" />
          <span id="history-count" class="status-text">0件</span>
          <button id="btn-audio-clean" class="btn" title="音声キャッシュのみ消去（テキスト履歴は残ります）">音声整理</button>
          <button id="btn-history-clear" class="btn">全消去</button>
        </div>
        <div id="history-list" class="history-list"></div>
      </div>
      <div id="view-mem" style="display:none;">
        <div class="row wrap" style="margin-bottom:6px;">
          <span id="mem-affection-text" class="status-text">好感度 Lv.1 (10/100)</span>
          <button id="btn-mem-toggle" class="btn active" style="margin-left:auto;">長期記憶 ON</button>
        </div>
        <div class="row" style="margin-bottom:6px;">
          <input id="mem-add-input" class="input" type="text" placeholder="覚えさせたい事を手動追加（例：好物：ラーメン）" />
          <button id="btn-mem-add" class="btn primary">追加</button>
        </div>
        <div id="mem-list" class="history-list"></div>
      </div>
    </div>

    <div id="panel-settings" class="ui-card hidden">
      <div class="row">
        <span class="label">ウィンドウ</span>
        <input id="cfg-scale" type="range" min="60" max="180" step="5" value="100" style="flex:1;" />
        <span id="cfg-scale-val" class="status-text" style="min-width:38px;text-align:right;">100%</span>
      </div>
      <div class="row">
        <span class="label">サイズ</span>
        <button class="btn size-preset" data-scale="75">小</button>
        <button class="btn size-preset" data-scale="100">中</button>
        <button class="btn size-preset" data-scale="130">大</button>
        <button class="btn size-preset" data-scale="160">特大</button>
      </div>

      <div class="divider"></div>

      <div class="row">
        <span class="label">衣装管理</span>
        <select id="cfg-outfit-select" class="input"></select>
        <button id="btn-outfit-add" class="btn">新規</button>
        <button id="btn-outfit-del" class="btn">削除</button>
      </div>
      <div class="row">
        <span class="label">衣装名</span>
        <input id="cfg-outfit-name" class="input" type="text" placeholder="例：制服 / 戦闘服" />
      </div>
      <div class="row">
        <span class="label">PMXモデル</span>
        <input id="cfg-pmx" class="input" type="text" readonly />
        <button id="btn-pick-pmx" class="btn">選択</button>
      </div>

      <div class="divider"></div>

      <div class="row">
        <span class="label">明るさ</span>
        <input id="cfg-light-bright" type="range" min="0.6" max="1.6" step="0.05" value="1.0" style="flex:1;" />
        <span id="cfg-light-bright-val" class="status-text" style="min-width:34px;text-align:right;">1.0</span>
      </div>
      <div class="row">
        <span class="label">色温度</span>
        <input id="cfg-light-warm" type="range" min="-1" max="1" step="0.1" value="0" style="flex:1;" />
        <span id="cfg-light-warm-val" class="status-text" style="min-width:34px;text-align:right;">0.0</span>
      </div>
      <div class="row">
        <span class="label">リム光</span>
        <input id="cfg-light-rim" type="range" min="0" max="2" step="0.1" value="1.0" style="flex:1;" />
        <span id="cfg-light-rim-val" class="status-text" style="min-width:34px;text-align:right;">1.0</span>
      </div>

      <div class="divider"></div>

      <div class="row">
        <span class="label">言語設定</span>
        <button class="btn lang-tab" data-lang="ja">日本語設定</button>
        <button class="btn lang-tab" data-lang="zh">中国語設定</button>
        <button class="btn lang-tab" data-lang="en">英語設定</button>
      </div>
      <div class="row">
        <span class="label">音声選択</span>
        <select id="cfg-voice-select" class="input"></select>
        <button id="btn-voice-add" class="btn">新規</button>
        <button id="btn-voice-del" class="btn">削除</button>
      </div>
      <div class="row">
        <span class="label">音声名</span>
        <input id="cfg-voice-name" class="input" type="text" placeholder="プリセット名（例：エイメス / JVNV F1）" />
      </div>
      <div class="row">
        <span class="label">参照音声</span>
        <input id="cfg-ref" class="input" type="text" placeholder="この音声の参照ファイル (.wav) を選択" />
        <button id="btn-pick-ref" class="btn">選択</button>
      </div>
      <div class="row">
        <span class="label">参照文</span>
        <input id="cfg-prompt" class="input" type="text" placeholder="参照音声のセリフ（任意）" />
      </div>
      <div class="row" style="align-items:flex-start;">
        <span class="label" style="padding-top:4px;">性格・口調</span>
        <textarea id="cfg-sysprompt" class="textarea" placeholder="例：明るく甘えん坊で、語尾に「〜だよ」を使う。一人称は「私」。"></textarea>
      </div>

      <div class="divider"></div>

      <div class="row">
        <span class="label">LLM設定</span>
        <select id="cfg-llm-select" class="input"></select>
        <button id="btn-llm-add" class="btn">新規</button>
        <button id="btn-llm-del" class="btn">削除</button>
      </div>
      <div class="row">
        <span class="label">設定名</span>
        <input id="cfg-llm-name" class="input" type="text" placeholder="例：Gemini / サブPC" />
      </div>
      <div class="row">
        <span class="label">LLM URL</span>
        <input id="cfg-llm-url" class="input" type="text" placeholder="https://generativelanguage.googleapis.com/v1beta/openai" />
      </div>
      <div class="row">
        <span class="label">LLMモデル</span>
        <input id="cfg-llm-model" class="input" type="text" placeholder="gemini-3.5-flash-lite" />
      </div>
      <div class="row">
        <span class="label">API Key</span>
        <input id="cfg-llm-key" class="input" type="password" placeholder="クラウドAPI利用時に入力（ローカルは不要）" />
      </div>

      <div class="divider"></div>

      <div class="row">
        <span class="label">VMDフォルダ</span>
        <input id="cfg-vmd-dir" class="input" type="text" readonly placeholder="VMDモーションフォルダを選択" />
        <button id="btn-pick-vmd" class="btn">選択</button>
      </div>
      <div class="row">
        <span class="label">TTS URL</span>
        <input id="cfg-url" class="input" type="text" />
      </div>
      <div class="row">
        <span class="label">声かけ</span>
        <select id="cfg-reminder" class="input" style="max-width:120px;">
          <option value="0">OFF</option>
          <option value="30">30分ごと</option>
          <option value="60">60分ごと</option>
          <option value="-1">毎時0分(時報)</option>
        </select>
        <span class="status-text" style="margin-left:auto;font-size:10.5px;">Alt+Shift+A / H / G</span>
      </div>
      <div class="row">
        <span class="label">音声保持</span>
        <select id="cfg-cache-days" class="input" style="max-width:95px;">
          <option value="3">3日</option>
          <option value="7">7日</option>
          <option value="14">14日</option>
          <option value="30">30日</option>
          <option value="0">無制限</option>
        </select>
        <span class="label" style="min-width:56px;">上限(MB)</span>
        <input id="cfg-cache-mb" class="input" type="number" min="20" max="5000" step="20" style="max-width:80px;" />
      </div>
      <div class="row">
        <button id="btn-save-cfg" class="btn primary">保存</button>
        <button id="btn-reload-model" class="btn">モデル再読込</button>
      </div>
    </div>

    <div id="pill-bar" class="ui-pill">
      <button id="tab-talk" class="btn pill-btn active">話す</button>
      <button id="tab-expr" class="btn pill-btn">表情</button>
      <button id="tab-history" class="btn pill-btn">履歴</button>
      <button id="btn-view" class="btn pill-btn">全身</button>
      <button id="btn-size-down" class="btn pill-btn" title="ウィンドウ縮小">－</button>
      <button id="btn-size-up" class="btn pill-btn" title="ウィンドウ拡大">＋</button>
      <button id="btn-game-mode" class="btn pill-btn" title="ゲームモード（クリック透過・Alt+Shift+G で解除）">🎮</button>
      <button id="tab-settings" class="btn pill-btn">設定</button>
      <button id="btn-hide-ui" class="btn pill-btn" title="パネルを隠す（Alt+Shift+Aで再表示）">✕</button>
    </div>
  `;

  // Panel refs
  const panelTalk = document.getElementById('panel-talk') as HTMLDivElement;
  const panelExpr = document.getElementById('panel-expr') as HTMLDivElement;
  const panelHistory = document.getElementById('panel-history') as HTMLDivElement;
  const panelSettings = document.getElementById('panel-settings') as HTMLDivElement;
  const pillBar = document.getElementById('pill-bar') as HTMLDivElement;

  const tabTalk = document.getElementById('tab-talk') as HTMLButtonElement;
  const tabExpr = document.getElementById('tab-expr') as HTMLButtonElement;
  const tabHistory = document.getElementById('tab-history') as HTMLButtonElement;
  const tabSettings = document.getElementById('tab-settings') as HTMLButtonElement;
  const btnView = document.getElementById('btn-view') as HTMLButtonElement;
  const btnSizeDown = document.getElementById('btn-size-down') as HTMLButtonElement;
  const btnSizeUp = document.getElementById('btn-size-up') as HTMLButtonElement;
  const btnGameMode = document.getElementById('btn-game-mode') as HTMLButtonElement;
  const btnHideUi = document.getElementById('btn-hide-ui') as HTMLButtonElement;

  // Talk refs
  const llmDot = document.getElementById('llm-dot') as HTMLSpanElement;
  const llmStatus = document.getElementById('llm-status') as HTMLSpanElement;
  const ttsDot = document.getElementById('tts-dot') as HTMLSpanElement;
  const ttsStatus = document.getElementById('tts-status') as HTMLSpanElement;
  const affectionBadge = document.getElementById('affection-badge') as HTMLSpanElement;
  const btnLangQuick = document.getElementById('btn-lang-quick') as HTMLButtonElement;
  const voiceQuickSelect = document.getElementById('voice-quick-select') as HTMLSelectElement;
  const btnModeToggle = document.getElementById('btn-mode-toggle') as HTMLButtonElement;
  const btnToggleLlm = document.getElementById('btn-toggle-llm') as HTMLButtonElement;
  const btnClearChat = document.getElementById('btn-clear-chat') as HTMLButtonElement;
  const btnStartApi = document.getElementById('btn-start-api') as HTMLButtonElement;
  const btnMic = document.getElementById('btn-mic') as HTMLButtonElement;
  const talkInput = document.getElementById('talk-input') as HTMLInputElement;
  const btnSpeak = document.getElementById('btn-speak') as HTMLButtonElement;
  const talkError = document.getElementById('talk-error') as HTMLDivElement;

  // Expr & Motion refs
  const exprList = document.getElementById('expr-list') as HTMLDivElement;
  const motionList = document.getElementById('motion-list') as HTMLDivElement;
  const outfitQuickSelect = document.getElementById('outfit-quick-select') as HTMLSelectElement;
  const btnAutoBehavior = document.getElementById('btn-auto-behavior') as HTMLButtonElement;
  const btnBeatReact = document.getElementById('btn-beat-react') as HTMLButtonElement;
  const btnVmdRandom = document.getElementById('btn-vmd-random') as HTMLButtonElement;
  const btnVmdStop = document.getElementById('btn-vmd-stop') as HTMLButtonElement;
  const vmdStatus = document.getElementById('vmd-status') as HTMLSpanElement;

  // History & Memory refs
  const subtabHist = document.getElementById('subtab-hist') as HTMLButtonElement;
  const subtabMem = document.getElementById('subtab-mem') as HTMLButtonElement;
  const viewHist = document.getElementById('view-hist') as HTMLDivElement;
  const viewMem = document.getElementById('view-mem') as HTMLDivElement;
  const historySearch = document.getElementById('history-search') as HTMLInputElement;
  const historyCount = document.getElementById('history-count') as HTMLSpanElement;
  const audioCacheSizeEl = document.getElementById('audio-cache-size') as HTMLSpanElement;
  const btnAudioClean = document.getElementById('btn-audio-clean') as HTMLButtonElement;
  const btnHistoryClear = document.getElementById('btn-history-clear') as HTMLButtonElement;
  const historyListEl = document.getElementById('history-list') as HTMLDivElement;
  const memAffectionText = document.getElementById('mem-affection-text') as HTMLSpanElement;
  const btnMemToggle = document.getElementById('btn-mem-toggle') as HTMLButtonElement;
  const memAddInput = document.getElementById('mem-add-input') as HTMLInputElement;
  const btnMemAdd = document.getElementById('btn-mem-add') as HTMLButtonElement;
  const memListEl = document.getElementById('mem-list') as HTMLDivElement;

  // Settings refs
  const cfgScale = document.getElementById('cfg-scale') as HTMLInputElement;
  const cfgScaleVal = document.getElementById('cfg-scale-val') as HTMLSpanElement;
  const cfgOutfitSelect = document.getElementById('cfg-outfit-select') as HTMLSelectElement;
  const btnOutfitAdd = document.getElementById('btn-outfit-add') as HTMLButtonElement;
  const btnOutfitDel = document.getElementById('btn-outfit-del') as HTMLButtonElement;
  const cfgOutfitName = document.getElementById('cfg-outfit-name') as HTMLInputElement;
  const cfgPmx = document.getElementById('cfg-pmx') as HTMLInputElement;
  const cfgLightBright = document.getElementById('cfg-light-bright') as HTMLInputElement;
  const cfgLightBrightVal = document.getElementById('cfg-light-bright-val') as HTMLSpanElement;
  const cfgLightWarm = document.getElementById('cfg-light-warm') as HTMLInputElement;
  const cfgLightWarmVal = document.getElementById('cfg-light-warm-val') as HTMLSpanElement;
  const cfgLightRim = document.getElementById('cfg-light-rim') as HTMLInputElement;
  const cfgLightRimVal = document.getElementById('cfg-light-rim-val') as HTMLSpanElement;
  const cfgVoiceSelect = document.getElementById('cfg-voice-select') as HTMLSelectElement;
  const btnVoiceAdd = document.getElementById('btn-voice-add') as HTMLButtonElement;
  const btnVoiceDel = document.getElementById('btn-voice-del') as HTMLButtonElement;
  const cfgVoiceName = document.getElementById('cfg-voice-name') as HTMLInputElement;
  const cfgRef = document.getElementById('cfg-ref') as HTMLInputElement;
  const cfgPrompt = document.getElementById('cfg-prompt') as HTMLInputElement;
  const cfgSysPrompt = document.getElementById('cfg-sysprompt') as HTMLTextAreaElement;
  const cfgLlmSelect = document.getElementById('cfg-llm-select') as HTMLSelectElement;
  const btnLlmAdd = document.getElementById('btn-llm-add') as HTMLButtonElement;
  const btnLlmDel = document.getElementById('btn-llm-del') as HTMLButtonElement;
  const cfgLlmName = document.getElementById('cfg-llm-name') as HTMLInputElement;
  const cfgLlmUrl = document.getElementById('cfg-llm-url') as HTMLInputElement;
  const cfgLlmModel = document.getElementById('cfg-llm-model') as HTMLInputElement;
  const cfgLlmKey = document.getElementById('cfg-llm-key') as HTMLInputElement;
  const cfgVmdDir = document.getElementById('cfg-vmd-dir') as HTMLInputElement;
  const cfgUrl = document.getElementById('cfg-url') as HTMLInputElement;
  const cfgReminder = document.getElementById('cfg-reminder') as HTMLSelectElement;
  const cfgCacheDays = document.getElementById('cfg-cache-days') as HTMLSelectElement;
  const cfgCacheMb = document.getElementById('cfg-cache-mb') as HTMLInputElement;
  const btnPickPmx = document.getElementById('btn-pick-pmx') as HTMLButtonElement;
  const btnPickVmd = document.getElementById('btn-pick-vmd') as HTMLButtonElement;
  const btnPickRef = document.getElementById('btn-pick-ref') as HTMLButtonElement;
  const btnSaveCfg = document.getElementById('btn-save-cfg') as HTMLButtonElement;
  const btnReloadModel = document.getElementById('btn-reload-model') as HTMLButtonElement;

  let activeTab: 'talk' | 'expr' | 'history' | 'settings' | 'none' = 'talk';
  let uiVisible = !config.gameMode;
  let gameMode = Boolean(config.gameMode);
  let editingLang: LanguageCode = config.activeLang || 'ja';

  const draftProfiles = {
    ja: { ...config.langProfiles.ja, voices: config.langProfiles.ja.voices.map((v) => ({ ...v })) },
    zh: { ...config.langProfiles.zh, voices: config.langProfiles.zh.voices.map((v) => ({ ...v })) },
    en: { ...config.langProfiles.en, voices: config.langProfiles.en.voices.map((v) => ({ ...v })) }
  };
  let draftOutfits = config.outfits.map((o) => ({ ...o }));
  let editingOutfitId = config.activeOutfitId || draftOutfits[0]?.id || 'uniform';
  let draftLlmProfiles = config.llmProfiles.map((p) => ({ ...p }));
  let editingLlmId = config.activeLlmId || draftLlmProfiles[0]?.id || 'gemini';

  const syncTabs = () => {
    panelTalk.classList.toggle('hidden', !uiVisible || activeTab !== 'talk');
    panelExpr.classList.toggle('hidden', !uiVisible || activeTab !== 'expr');
    panelHistory.classList.toggle('hidden', !uiVisible || activeTab !== 'history');
    panelSettings.classList.toggle('hidden', !uiVisible || activeTab !== 'settings');
    pillBar.style.display = uiVisible ? 'flex' : 'none';

    tabTalk.classList.toggle('active', activeTab === 'talk');
    tabExpr.classList.toggle('active', activeTab === 'expr');
    tabHistory.classList.toggle('active', activeTab === 'history');
    tabSettings.classList.toggle('active', activeTab === 'settings');
    btnGameMode.classList.toggle('active', gameMode);
  };

  const toggleTab = (tab: 'talk' | 'expr' | 'history' | 'settings') => {
    activeTab = activeTab === tab ? 'none' : tab;
    syncTabs();
  };

  tabTalk.addEventListener('click', () => toggleTab('talk'));
  tabExpr.addEventListener('click', () => toggleTab('expr'));
  tabHistory.addEventListener('click', () => toggleTab('history'));
  tabSettings.addEventListener('click', () => toggleTab('settings'));
  btnGameMode.addEventListener('click', () => {
    void window.petAPI.setGameMode(!gameMode);
  });

  btnHideUi.addEventListener('click', () => {
    uiVisible = false;
    syncTabs();
    showBubble('パネルを隠しました（Alt+Shift+A またはタスクトレイで再表示）', 3000);
  });

  window.petAPI.onGameModeChanged((enabled) => {
    gameMode = enabled;
    config.gameMode = enabled;
    if (enabled) {
      uiVisible = false;
      syncTabs();
      showBubble('ゲームモード ON（クリック透過・Alt+Shift+G またはトレイで解除）', 3400);
    } else {
      uiVisible = true;
      syncTabs();
      showBubble('ゲームモード OFF（通常操作に戻りました）', 2400);
    }
  });

  window.petAPI.onToggleUI(() => {
    uiVisible = !uiVisible;
    if (uiVisible && activeTab === 'none') activeTab = 'talk';
    syncTabs();
  });

  window.petAPI.onFocusChat(() => {
    uiVisible = true;
    activeTab = 'talk';
    syncTabs();
    talkInput.focus();
  });

  // Expression buttons
  const renderExprButtons = () => {
    exprList.innerHTML = '';
    const current = viewer.getExpression();
    for (const item of EXPRESSIONS) {
      const btn = document.createElement('button');
      btn.className = `btn${current === item.id ? ' active' : ''}`;
      btn.textContent = item.label;
      btn.addEventListener('click', () => {
        viewer.setExpression(item.id);
        renderExprButtons();
      });
      exprList.appendChild(btn);
    }
  };
  renderExprButtons();

  // Temporary reaction helper with synchronized cached TTS voice (head pat / face tap / body tap)
  let reactionRestoreTimer: number | null = null;
  let reactionTtsBusy = false;

  const speakReactionLine = async (cacheKey: string, text: string, lang: LanguageCode) => {
    if (reactionTtsBusy) return;
    reactionTtsBusy = true;
    try {
      const fileName = `${cacheKey}.wav`;
      const cached = await window.petAPI.audioCacheRead(fileName);
      if (cached.ok && cached.audioBase64) {
        await ttsPlayer.playBase64(cached.audioBase64);
        return;
      }

      const profile = config.langProfiles[lang] || config.langProfiles.ja;
      if (!ttsOnline || !profile?.refAudioPath) return;

      const ttsRes = await ttsPlayer.speak({
        text,
        ttsUrl: config.ttsUrl,
        textLang: profile.textLang || lang,
        refAudioPath: profile.refAudioPath,
        promptText: profile.promptText,
        promptLang: profile.promptLang || lang,
        speedFactor: config.speedFactor || 1.0
      });
      if (ttsRes.ok && ttsRes.audioBase64) {
        await window.petAPI.audioCacheSave(cacheKey, ttsRes.audioBase64);
        refreshAudioStats();
      }
    } finally {
      reactionTtsBusy = false;
    }
  };

  const triggerReaction = (
    kind: 'pet' | 'face' | 'body',
    expr: ExpressionId,
    motion: MotionId,
    durationMs = 3000
  ) => {
    const lang: LanguageCode = config.activeLang || 'ja';
    const pool = REACTION_LINES[lang]?.[kind] || REACTION_LINES.ja[kind];
    const idx = Math.floor(Math.random() * pool.length);
    const line = pool[idx];

    const prevExpr = viewer.getExpression();
    viewer.setExpression(expr);
    renderExprButtons();
    viewer.playMotion(motion);
    const readMs = Math.max(durationMs, calcReadingDurationMs(line, lang));
    showBubble(line, readMs);

    const activeVoiceId = (config.langProfiles[lang]?.activeVoiceId || 'default').replace(/[^a-zA-Z0-9_-]/g, '');
    const cacheKey = `react-${lang}-${activeVoiceId}-${kind}-${idx}`;
    speakReactionLine(cacheKey, line, lang);

    if (reactionRestoreTimer) window.clearTimeout(reactionRestoreTimer);
    reactionRestoreTimer = window.setTimeout(() => {
      if (viewer.getExpression() === expr && prevExpr !== expr) {
        viewer.setExpression(prevExpr);
        renderExprButtons();
      }
    }, durationMs);
  };

  const triggerHeadPet = async () => {
    triggerReaction('pet', 'happy', 'pet', 3000);
    memoryState = await window.petAPI.memoryAddAffection(2);
    renderMemoryUI();
  };

  const triggerFaceTap = () => {
    triggerReaction('face', 'tsun', 'shy', 2800);
  };

  const triggerBodyTap = () => {
    const expr: ExpressionId = Math.random() < 0.5 ? 'surprised' : 'tsun';
    triggerReaction('body', expr, 'tilt', 2800);
  };

  for (const m of MOTIONS) {
    const btn = document.createElement('button');
    btn.className = 'btn';
    btn.textContent = m.label;
    btn.addEventListener('click', () => {
      if (m.id === 'pet') triggerHeadPet();
      else viewer.playMotion(m.id);
    });
    motionList.appendChild(btn);
  }

  // Graceful farewell on quit (matches active language & voice)
  let farewellRunning = false;
  window.petAPI.onFarewell(async () => {
    if (farewellRunning) return;
    farewellRunning = true;

    const lang: LanguageCode = config.activeLang || 'ja';
    const profile = config.langProfiles[lang] || config.langProfiles.ja;
    const farewellText = FAREWELL_LINES[lang] || FAREWELL_LINES.ja;
    const voiceId = (profile?.activeVoiceId || 'default').replace(/[^a-zA-Z0-9_-]/g, '');
    const cacheId = `farewell-${lang}-${voiceId}`;

    uiVisible = false;
    syncTabs();
    viewer.setExpression('smile');
    viewer.playMotion('farewell');
    showBubble(farewellText, 6000);

    try {
      const cached = await window.petAPI.audioCacheRead(`${cacheId}.wav`);
      if (cached.ok && cached.audioBase64) {
        await ttsPlayer.playBase64(cached.audioBase64);
      } else if (ttsOnline && profile && profile.refAudioPath) {
        const ttsRes = await ttsPlayer.speak({
          text: farewellText,
          ttsUrl: config.ttsUrl,
          textLang: profile.textLang || lang,
          refAudioPath: profile.refAudioPath,
          promptText: profile.promptText,
          promptLang: profile.promptLang || lang,
          speedFactor: config.speedFactor || 1.0
        });
        if (ttsRes.ok && ttsRes.audioBase64) {
          await window.petAPI.audioCacheSave(cacheId, ttsRes.audioBase64);
        } else {
          await new Promise((r) => window.setTimeout(r, 2200));
        }
      } else {
        await new Promise((r) => window.setTimeout(r, Math.min(3200, calcReadingDurationMs(farewellText, lang))));
      }
    } catch {
      await new Promise((r) => window.setTimeout(r, 1800));
    }

    canvas.classList.add('leaving');
    await new Promise((r) => window.setTimeout(r, 700));
    window.petAPI.farewellDone();
  });

  // Autonomous behavior, PC system audio beat detector, and VMD library
  let autoBehaviorOn = config.autoBehavior !== false;
  const syncAutoBtn = () => {
    btnAutoBehavior.textContent = autoBehaviorOn ? '自律動作 ON' : '自律動作 OFF';
    btnAutoBehavior.classList.toggle('active', autoBehaviorOn);
    viewer.setAutoBehavior(autoBehaviorOn);
  };
  syncAutoBtn();

  btnAutoBehavior.addEventListener('click', async () => {
    autoBehaviorOn = !autoBehaviorOn;
    syncAutoBtn();
    config = await window.petAPI.saveConfig({ autoBehavior: autoBehaviorOn });
  });

  const beatDetector = new SystemAudioBeatDetector(
    (frame) => viewer.setMusicReaction(frame.beat, frame.energy, frame.beatSide),
    (active) => {
      btnBeatReact.textContent = active ? '音反応 ON' : '音反応 OFF';
      btnBeatReact.classList.toggle('active', active);
    }
  );

  btnBeatReact.addEventListener('click', async () => {
    if (beatDetector.isRunning()) {
      beatDetector.stop();
      showBubble('システム音反応をオフにしました', 1800);
    } else {
      const res = await beatDetector.start();
      if (!res.ok) showBubble(res.error || '音反応を開始できませんでした', 3500);
      else showBubble('PCの音楽に合わせて揺れるよ～♪', 2400);
    }
  });

  const refreshVmdLibrary = async (dirPath?: string) => {
    const list = await window.petAPI.listVmdFiles(dirPath || config.vmdDir);
    vmdCount = list.length;
    viewer.setVmdLibrary(list);
    vmdStatus.textContent = `VMD ${vmdCount}件`;
  };

  btnVmdRandom.addEventListener('click', async () => {
    if (vmdCount === 0) {
      showBubble('設定からVMDフォルダを選択するか、motionsフォルダに.vmdを入れてください', 3500);
      return;
    }
    const name = await viewer.playRandomVmd(18);
    if (name) showBubble(`VMD再生: ${name}`, 2500);
  });

  btnVmdStop.addEventListener('click', () => {
    viewer.stopVmd();
    showBubble('VMD再生を停止しました', 1800);
  });

  // View mode & window size
  let viewMode: ViewMode = config.viewMode || 'full';
  const syncViewBtn = () => {
    btnView.textContent = viewMode === 'full' ? '全身' : 'バスト';
    viewer.setViewMode(viewMode);
  };
  btnView.addEventListener('click', async () => {
    viewMode = viewMode === 'full' ? 'bust' : 'full';
    syncViewBtn();
    config = await window.petAPI.saveConfig({ viewMode });
  });

  const BASE_W = 420;
  const BASE_H = 620;
  let currentScalePct = Math.round(((config.windowWidth || BASE_W) / BASE_W) * 100);
  currentScalePct = Math.max(60, Math.min(180, currentScalePct));

  const applyWindowScale = async (pct: number) => {
    currentScalePct = Math.max(60, Math.min(180, Math.round(pct)));
    cfgScale.value = String(currentScalePct);
    cfgScaleVal.textContent = `${currentScalePct}%`;
    const nextW = Math.round((BASE_W * currentScalePct) / 100);
    const nextH = Math.round((BASE_H * currentScalePct) / 100);
    config = await window.petAPI.setWindowSize(nextW, nextH);
  };

  cfgScale.value = String(currentScalePct);
  cfgScaleVal.textContent = `${currentScalePct}%`;
  cfgScale.addEventListener('input', () => applyWindowScale(Number(cfgScale.value)));
  btnSizeDown.addEventListener('click', () => applyWindowScale(currentScalePct - 10));
  btnSizeUp.addEventListener('click', () => applyWindowScale(currentScalePct + 10));
  document.querySelectorAll<HTMLButtonElement>('.size-preset').forEach((btn) => {
    btn.addEventListener('click', () => applyWindowScale(Number(btn.dataset.scale || 100)));
  });

  // Helper: wait for N ms + 2 animation frames so GPU textures/shaders finish uploading before reveal
  const waitRendered = async (delayMs: number) => {
    await new Promise((r) => window.setTimeout(r, delayMs));
    await new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));
  };

  // Outfit / Model switcher with seamless walk-out -> hidden load -> settle delay -> walk-in!
  let outfitSwitching = false;

  const loadCurrentModel = async (mode: 'startup' | 'outfit' | 'silent' = 'silent') => {
    if (!config.pmxPath || outfitSwitching) return;
    outfitSwitching = true;

    const lang: LanguageCode = config.activeLang || 'ja';
    const voiceId = (config.langProfiles[lang]?.activeVoiceId || 'default').replace(/[^a-zA-Z0-9_-]/g, '');

    try {
      if (mode === 'outfit') {
        // 1. Announce outfit change with synced voice & walk off-screen
        const outLine = OUTFIT_OUT_LINES[lang] || OUTFIT_OUT_LINES.ja;
        viewer.setExpression('smile');
        viewer.playMotion('walk');
        showBubble(outLine, 2600);
        speakReactionLine(`outfit-out-${lang}-${voiceId}`, outLine, lang);
        await new Promise((r) => window.setTimeout(r, 320));
        canvas.classList.add('walk-out');
        await new Promise((r) => window.setTimeout(r, 680));
      } else if (mode === 'startup') {
        canvas.classList.add('offscreen');
      }

      // 2. Load new PMX silently while off-screen (never show loading process!)
      await viewer.loadPmx(config.pmxPath);
      viewer.setLighting(config.lighting);
      syncViewBtn();

      // 3. Entrance settle delay so textures & shaders are 100% ready before stepping into view
      await waitRendered(mode === 'startup' ? 420 : 480);

      // 4. Walk smoothly into view!
      canvas.classList.remove('walk-out');
      canvas.classList.add('offscreen');
      void canvas.offsetWidth; // force reflow before smooth walk-in transition
      viewer.playMotion('walk');
      canvas.classList.remove('offscreen');

      await new Promise((r) => window.setTimeout(r, 700));

      if (mode === 'outfit') {
        const inLine = OUTFIT_IN_LINES[lang] || OUTFIT_IN_LINES.ja;
        viewer.setExpression('happy');
        renderExprButtons();
        viewer.playMotion('wave');
        showBubble(inLine, 3800);
        speakReactionLine(`outfit-in-${lang}-${voiceId}`, inLine, lang);
        window.setTimeout(() => {
          if (viewer.getExpression() === 'happy') {
            viewer.setExpression('normal');
            renderExprButtons();
          }
        }, 3600);
      } else if (mode === 'startup') {
        const enterLine = ENTER_LINES[lang] || ENTER_LINES.ja;
        viewer.setExpression('smile');
        renderExprButtons();
        viewer.playMotion('wave');
        showBubble(enterLine, 3800);
        speakReactionLine(`enter-${lang}-${voiceId}`, enterLine, lang);
        window.setTimeout(() => {
          if (viewer.getExpression() === 'smile') {
            viewer.setExpression('normal');
            renderExprButtons();
          }
        }, 3600);
      }
    } catch (err) {
      console.error(err);
      canvas.classList.remove('offscreen', 'walk-out');
      showBubble(`モデル読み込み失敗：${String(err)}`, 6000);
    } finally {
      outfitSwitching = false;
    }
  };

  const getEditingOutfit = () => draftOutfits.find((o) => o.id === editingOutfitId) || draftOutfits[0];

  const flushEditingOutfit = () => {
    const o = getEditingOutfit();
    if (o) {
      o.name = cfgOutfitName.value.trim() || o.name || '衣装';
      o.pmxPath = cfgPmx.value.trim();
    }
  };

  const renderOutfitSelects = () => {
    outfitQuickSelect.innerHTML = '';
    cfgOutfitSelect.innerHTML = '';
    for (const o of draftOutfits) {
      const opt1 = document.createElement('option');
      opt1.value = o.id;
      opt1.textContent = o.name;
      outfitQuickSelect.appendChild(opt1);

      const opt2 = document.createElement('option');
      opt2.value = o.id;
      opt2.textContent = o.name;
      cfgOutfitSelect.appendChild(opt2);
    }
    outfitQuickSelect.value = config.activeOutfitId;
    const cur = getEditingOutfit();
    cfgOutfitSelect.value = cur.id;
    cfgOutfitName.value = cur.name;
    cfgPmx.value = cur.pmxPath;
    btnOutfitDel.disabled = draftOutfits.length <= 1;
  };

  outfitQuickSelect.addEventListener('change', async () => {
    const nextId = outfitQuickSelect.value;
    const picked = draftOutfits.find((o) => o.id === nextId);
    if (!picked) return;
    editingOutfitId = nextId;
    config = await window.petAPI.saveConfig({ activeOutfitId: nextId, pmxPath: picked.pmxPath, outfits: draftOutfits });
    renderOutfitSelects();
    await loadCurrentModel('outfit');
  });

  cfgOutfitSelect.addEventListener('change', () => {
    flushEditingOutfit();
    editingOutfitId = cfgOutfitSelect.value;
    renderOutfitSelects();
  });

  btnOutfitAdd.addEventListener('click', () => {
    flushEditingOutfit();
    const id = `outfit-${Date.now().toString(36)}`;
    draftOutfits.push({ id, name: `衣装 ${draftOutfits.length + 1}`, pmxPath: '' });
    editingOutfitId = id;
    renderOutfitSelects();
  });

  btnOutfitDel.addEventListener('click', async () => {
    if (draftOutfits.length <= 1) return;
    draftOutfits = draftOutfits.filter((o) => o.id !== editingOutfitId);
    editingOutfitId = draftOutfits[0].id;
    config = await window.petAPI.saveConfig({
      activeOutfitId: editingOutfitId,
      pmxPath: draftOutfits[0].pmxPath,
      outfits: draftOutfits
    });
    renderOutfitSelects();
    await loadCurrentModel();
  });

  // Live lighting sliders
  const applyLightingFromUI = () => {
    const lighting: LightingConfig = {
      brightness: Number(cfgLightBright.value),
      warmth: Number(cfgLightWarm.value),
      rim: Number(cfgLightRim.value)
    };
    cfgLightBrightVal.textContent = lighting.brightness.toFixed(2);
    cfgLightWarmVal.textContent = lighting.warmth.toFixed(1);
    cfgLightRimVal.textContent = lighting.rim.toFixed(1);
    viewer.setLighting(lighting);
  };

  cfgLightBright.value = String(config.lighting?.brightness ?? 1.0);
  cfgLightWarm.value = String(config.lighting?.warmth ?? 0.0);
  cfgLightRim.value = String(config.lighting?.rim ?? 1.0);
  applyLightingFromUI();

  cfgLightBright.addEventListener('input', applyLightingFromUI);
  cfgLightWarm.addEventListener('input', applyLightingFromUI);
  cfgLightRim.addEventListener('input', applyLightingFromUI);

  // Multi-LLM Profile Manager
  const getEditingLlm = () => draftLlmProfiles.find((p) => p.id === editingLlmId) || draftLlmProfiles[0];

  const flushEditingLlm = () => {
    const p = getEditingLlm();
    if (p) {
      p.name = cfgLlmName.value.trim() || p.name || 'LLM';
      p.url = cfgLlmUrl.value.trim();
      p.model = cfgLlmModel.value.trim();
      p.apiKey = cfgLlmKey.value.trim();
    }
  };

  const renderLlmSelect = () => {
    cfgLlmSelect.innerHTML = '';
    for (const p of draftLlmProfiles) {
      const opt = document.createElement('option');
      opt.value = p.id;
      opt.textContent = p.name;
      cfgLlmSelect.appendChild(opt);
    }
    const cur = getEditingLlm();
    cfgLlmSelect.value = cur.id;
    cfgLlmName.value = cur.name;
    cfgLlmUrl.value = cur.url;
    cfgLlmModel.value = cur.model;
    cfgLlmKey.value = cur.apiKey && cur.apiKey !== 'llama' && cur.apiKey !== 'ollama' ? cur.apiKey : '';
    btnLlmDel.disabled = draftLlmProfiles.length <= 1;
  };

  cfgLlmSelect.addEventListener('change', async () => {
    flushEditingLlm();
    editingLlmId = cfgLlmSelect.value;
    renderLlmSelect();
    const cur = getEditingLlm();
    config = await window.petAPI.saveConfig({
      activeLlmId: cur.id,
      llmProfiles: draftLlmProfiles,
      llmUrl: cur.url,
      llmModel: cur.model,
      llmApiKey: cur.apiKey
    });
    refreshServiceHealth();
    showBubble(`LLMを「${cur.name}」に切り替えました`, 2000);
  });

  btnLlmAdd.addEventListener('click', () => {
    flushEditingLlm();
    const id = `llm-${Date.now().toString(36)}`;
    draftLlmProfiles.push({
      id,
      name: `カスタム ${draftLlmProfiles.length + 1}`,
      url: 'http://192.168.1.100:8088/v1',
      model: '',
      apiKey: ''
    });
    editingLlmId = id;
    renderLlmSelect();
  });

  btnLlmDel.addEventListener('click', async () => {
    if (draftLlmProfiles.length <= 1) return;
    draftLlmProfiles = draftLlmProfiles.filter((p) => p.id !== editingLlmId);
    editingLlmId = draftLlmProfiles[0].id;
    renderLlmSelect();
    const cur = getEditingLlm();
    config = await window.petAPI.saveConfig({
      activeLlmId: cur.id,
      llmProfiles: draftLlmProfiles,
      llmUrl: cur.url,
      llmModel: cur.model,
      llmApiKey: cur.apiKey
    });
    refreshServiceHealth();
  });

  // Multi-language & multi-voice preset UI
  const getActiveVoiceOf = (lang: LanguageCode) => {
    const p = draftProfiles[lang];
    return p.voices.find((v) => v.id === p.activeVoiceId) || p.voices[0];
  };

  const flushEditingProfileToDraft = () => {
    const p = draftProfiles[editingLang];
    const v = getActiveVoiceOf(editingLang);
    if (v) {
      v.name = cfgVoiceName.value.trim() || v.name || '音声';
      v.refAudioPath = cfgRef.value.trim();
      v.promptText = cfgPrompt.value.trim();
      p.refAudioPath = v.refAudioPath;
      p.promptText = v.promptText;
    }
    p.textLang = editingLang;
    p.promptLang = editingLang;
    p.systemPrompt = cfgSysPrompt.value.trim();
  };

  const renderQuickVoiceSelect = () => {
    const activeLang = config.activeLang || 'ja';
    const p = config.langProfiles[activeLang];
    voiceQuickSelect.innerHTML = '';
    for (const v of p.voices) {
      const opt = document.createElement('option');
      opt.value = v.id;
      opt.textContent = v.name;
      voiceQuickSelect.appendChild(opt);
    }
    voiceQuickSelect.value = p.activeVoiceId;
  };

  const renderLangTabs = () => {
    document.querySelectorAll<HTMLButtonElement>('.lang-tab').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.lang === editingLang);
    });
    const p = draftProfiles[editingLang];
    cfgVoiceSelect.innerHTML = '';
    for (const v of p.voices) {
      const opt = document.createElement('option');
      opt.value = v.id;
      opt.textContent = v.name;
      cfgVoiceSelect.appendChild(opt);
    }
    const active = getActiveVoiceOf(editingLang);
    cfgVoiceSelect.value = active.id;
    btnVoiceDel.disabled = p.voices.length <= 1;

    cfgVoiceName.value = active.name || '';
    cfgRef.value = active.refAudioPath || '';
    cfgPrompt.value = active.promptText || '';
    cfgSysPrompt.value = p.systemPrompt || '';
  };

  cfgVoiceSelect.addEventListener('change', async () => {
    flushEditingProfileToDraft();
    const p = draftProfiles[editingLang];
    p.activeVoiceId = cfgVoiceSelect.value;
    const active = getActiveVoiceOf(editingLang);
    p.refAudioPath = active.refAudioPath;
    p.promptText = active.promptText;
    renderLangTabs();
    config = await window.petAPI.saveConfig({ langProfiles: draftProfiles });
    renderQuickVoiceSelect();
    showBubble(`音声を「${active.name}」に切り替えました`, 1800);
  });

  voiceQuickSelect.addEventListener('change', async () => {
    flushEditingProfileToDraft();
    const activeLang = config.activeLang || 'ja';
    const p = draftProfiles[activeLang];
    p.activeVoiceId = voiceQuickSelect.value;
    const active = getActiveVoiceOf(activeLang);
    p.refAudioPath = active.refAudioPath;
    p.promptText = active.promptText;
    config = await window.petAPI.saveConfig({ langProfiles: draftProfiles });
    if (editingLang === activeLang) renderLangTabs();
    renderQuickVoiceSelect();
    showBubble(`音声を「${active.name}」に切り替えました`, 1800);
  });

  btnVoiceAdd.addEventListener('click', () => {
    flushEditingProfileToDraft();
    const p = draftProfiles[editingLang];
    const newId = `${editingLang}-v-${Date.now().toString(36)}`;
    p.voices.push({
      id: newId,
      name: `${LANG_META[editingLang].short}音声 ${p.voices.length + 1}`,
      refAudioPath: '',
      promptText: ''
    });
    p.activeVoiceId = newId;
    renderLangTabs();
  });

  btnVoiceDel.addEventListener('click', async () => {
    const p = draftProfiles[editingLang];
    if (p.voices.length <= 1) return;
    p.voices = p.voices.filter((v) => v.id !== p.activeVoiceId);
    p.activeVoiceId = p.voices[0].id;
    p.refAudioPath = p.voices[0].refAudioPath;
    p.promptText = p.voices[0].promptText;
    renderLangTabs();
    config = await window.petAPI.saveConfig({ langProfiles: draftProfiles });
    renderQuickVoiceSelect();
    showBubble('音声プリセットを削除しました', 1800);
  });

  let chatMode: 'ai' | 'tts' = 'ai';
  let chatHistory: ChatMessage[] = [];

  const syncModeUI = () => {
    const activeLang = config.activeLang || 'ja';
    const meta = LANG_META[activeLang];
    btnLangQuick.textContent = meta.short;
    renderQuickVoiceSelect();
    btnModeToggle.textContent = chatMode === 'ai' ? 'AI会話' : '読み上げ';
    btnModeToggle.classList.toggle('active', chatMode === 'ai');
    talkInput.placeholder = chatMode === 'ai' ? meta.placeholderAi : meta.placeholderTts;
  };

  document.querySelectorAll<HTMLButtonElement>('.lang-tab').forEach((btn) => {
    btn.addEventListener('click', async () => {
      flushEditingProfileToDraft();
      const nextLang = (btn.dataset.lang as LanguageCode) || 'ja';
      editingLang = nextLang;
      renderLangTabs();
      config = await window.petAPI.saveConfig({ activeLang: nextLang, langProfiles: draftProfiles });
      syncModeUI();
      showBubble(`${LANG_META[nextLang].label}に切り替えました`, 1800);
    });
  });

  btnLangQuick.addEventListener('click', async () => {
    const order: LanguageCode[] = ['ja', 'zh', 'en'];
    const nextLang = order[(order.indexOf(config.activeLang || 'ja') + 1) % order.length];
    flushEditingProfileToDraft();
    editingLang = nextLang;
    config = await window.petAPI.saveConfig({ activeLang: nextLang, langProfiles: draftProfiles });
    renderLangTabs();
    syncModeUI();
    showBubble(`言語を「${LANG_META[nextLang].short}」に切り替えました`, 1800);
  });

  const syncConfigInputs = () => {
    cfgVmdDir.value = config.vmdDir || '';
    cfgUrl.value = config.ttsUrl || 'http://127.0.0.1:9880';
    cfgReminder.value = String(config.reminderMinutes ?? 60);
    cfgCacheDays.value = String(config.audioCacheMaxDays ?? 7);
    cfgCacheMb.value = String(config.audioCacheMaxMB ?? 200);
    renderOutfitSelects();
    renderLlmSelect();
    renderLangTabs();
  };
  syncConfigInputs();
  syncModeUI();

  btnModeToggle.addEventListener('click', () => {
    chatMode = chatMode === 'ai' ? 'tts' : 'ai';
    syncModeUI();
  });

  btnClearChat.addEventListener('click', () => {
    chatHistory = [];
    showBubble('短期会話記憶をリセットしました', 2000);
  });

  // Microphone Speech-to-Text (Web Speech API)
  const SpeechRecognitionCtor =
    (window as unknown as { SpeechRecognition?: new () => unknown; webkitSpeechRecognition?: new () => unknown })
      .SpeechRecognition ||
    (window as unknown as { webkitSpeechRecognition?: new () => unknown }).webkitSpeechRecognition;

  let activeRec: { stop: () => void } | null = null;
  btnMic.addEventListener('click', () => {
    if (!SpeechRecognitionCtor) {
      showBubble('この環境では音声認識を利用できません', 3000);
      return;
    }
    if (activeRec) {
      activeRec.stop();
      activeRec = null;
      btnMic.classList.remove('active');
      return;
    }

    const rec = new SpeechRecognitionCtor() as {
      lang: string;
      interimResults: boolean;
      maxAlternatives: number;
      onresult: (ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
      onerror: (ev: { error: string }) => void;
      onend: () => void;
      start: () => void;
      stop: () => void;
    };
    const activeLang = config.activeLang || 'ja';
    rec.lang = LANG_META[activeLang].bcp47;
    rec.interimResults = false;
    rec.maxAlternatives = 1;

    btnMic.classList.add('active');
    showBubble('聞き取り中…話しかけてね', 4000);
    activeRec = rec;

    rec.onresult = (ev) => {
      const transcript = ev.results?.[0]?.[0]?.transcript?.trim();
      if (transcript) {
        talkInput.value = transcript;
        handleSpeak();
      }
    };
    rec.onerror = (ev) => {
      showBubble(`音声認識エラー: ${ev.error}`, 2800);
    };
    rec.onend = () => {
      activeRec = null;
      btnMic.classList.remove('active');
    };

    try {
      rec.start();
    } catch {
      activeRec = null;
      btnMic.classList.remove('active');
    }
  });

  // Service health polling
  let llmOnline = false;
  let llmStarting = false;
  let ttsOnline = false;
  const refreshServiceHealth = async () => {
    const [ttsRes, llmRes] = await Promise.all([
      window.petAPI.ttsHealth(config.ttsUrl),
      window.petAPI.llmHealth(config.llmUrl)
    ]);
    const wasStarting = llmStarting;
    llmOnline = llmRes.online;
    ttsOnline = ttsRes.online;
    if (llmOnline) llmStarting = false;

    ttsDot.classList.toggle('online', ttsRes.online);
    ttsStatus.textContent = ttsRes.online ? 'TTS接続中' : 'TTS未起動';
    llmDot.classList.toggle('online', llmRes.online);
    if (llmRes.isCloud) {
      llmStatus.textContent = llmRes.online ? 'クラウド接続' : 'API Key未設定';
      btnToggleLlm.style.display = 'none';
    } else {
      llmStatus.textContent = llmRes.online ? 'LLM接続中' : llmStarting ? 'LLM読込中...' : 'LLM未起動';
      btnToggleLlm.style.display = '';
      btnToggleLlm.textContent = llmRes.online ? 'LLM停止' : llmStarting ? '読込中...' : 'LLM起動';
      btnToggleLlm.disabled = llmStarting;
      btnToggleLlm.classList.toggle('active', llmRes.online);
    }

    if (wasStarting && llmOnline) {
      showBubble('LLM起動完了！いつでも話しかけてね', 3000);
    }
  };
  refreshServiceHealth();
  window.setInterval(refreshServiceHealth, 3000);

  btnToggleLlm.addEventListener('click', async () => {
    if (llmStarting) return;
    if (llmOnline) {
      btnToggleLlm.disabled = true;
      const res = await window.petAPI.llmStop();
      showBubble(res.ok ? 'LLMを停止しました' : res.error || 'LLMの停止に失敗しました', 2500);
      window.setTimeout(async () => {
        btnToggleLlm.disabled = false;
        await refreshServiceHealth();
      }, 1000);
    } else {
      llmStarting = true;
      btnToggleLlm.disabled = true;
      btnToggleLlm.textContent = '読込中...';
      llmStatus.textContent = 'LLM読込中...';
      const res = await window.petAPI.llmStart();
      if (!res.ok) {
        llmStarting = false;
        btnToggleLlm.disabled = false;
        btnToggleLlm.textContent = 'LLM起動';
        showBubble(res.error || 'LLMの起動に失敗しました', 4000);
      } else {
        showBubble('LLMを読み込み中…しばらくお待ちください', 5000);
        window.setTimeout(() => {
          if (llmStarting && !llmOnline) {
            llmStarting = false;
            refreshServiceHealth();
          }
        }, 45000);
      }
    }
  });

  btnStartApi.addEventListener('click', async () => {
    const res = await window.petAPI.ttsStart();
    if (!res.ok) showBubble(res.error || 'TTS API を起動できませんでした', 4000);
    else showBubble('GPT-SoVITS API を起動しています…しばらくお待ちください', 4500);
  });

  // Scheduled reminder & hourly chime (zero LLM tokens, matches active language & voice!)
  let lastReminderAt = Date.now();
  let lastChimeHour = new Date().getHours();
  window.setInterval(async () => {
    const mode = Number(config.reminderMinutes ?? 0);
    if (mode === 0 || farewellRunning) return;
    const lang: LanguageCode = config.activeLang || 'ja';
    const profile = config.langProfiles[lang] || config.langProfiles.ja;
    const now = new Date();
    let msg = '';
    if (mode === -1) {
      if (now.getMinutes() === 0 && now.getHours() !== lastChimeHour) {
        lastChimeHour = now.getHours();
        msg = (HOURLY_CHIME[lang] || HOURLY_CHIME.ja)(now.getHours());
      }
    } else if (mode > 0 && Date.now() - lastReminderAt >= mode * 60 * 1000) {
      lastReminderAt = Date.now();
      const pool = REMINDER_LINES[lang] || REMINDER_LINES.ja;
      msg = pool[Math.floor(Math.random() * pool.length)];
    }

    if (msg) {
      viewer.setExpression('smile');
      viewer.playMotion('wave');
      showBubble(msg, calcReadingDurationMs(msg, lang));
      if (ttsOnline && profile?.refAudioPath) {
        ttsPlayer.speak({
          text: msg,
          ttsUrl: config.ttsUrl,
          textLang: profile.textLang || lang,
          refAudioPath: profile.refAudioPath,
          promptText: profile.promptText,
          promptLang: profile.promptLang || lang,
          speedFactor: config.speedFactor || 1.0
        });
      }
    }
  }, 20000);

  // History & Long-Term Memory sub-tabs
  const syncHistorySubtabs = (showMem: boolean) => {
    subtabHist.classList.toggle('active', !showMem);
    subtabMem.classList.toggle('active', showMem);
    viewHist.style.display = showMem ? 'none' : '';
    viewMem.style.display = showMem ? '' : 'none';
  };
  subtabHist.addEventListener('click', () => syncHistorySubtabs(false));
  subtabMem.addEventListener('click', () => syncHistorySubtabs(true));

  const renderMemoryUI = () => {
    const lv = affectionLevel(memoryState.affection);
    affectionBadge.textContent = `♥ Lv.${lv}`;
    memAffectionText.textContent = `好感度 Lv.${lv} (${memoryState.affection}/100) ・ 記憶 ${memoryState.facts.length}/15`;
    const enabled = config.longTermMemoryEnabled !== false;
    btnMemToggle.textContent = enabled ? '長期記憶 ON' : '長期記憶 OFF';
    btnMemToggle.classList.toggle('active', enabled);

    memListEl.innerHTML = '';
    if (memoryState.facts.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'history-empty';
      empty.textContent = '記憶はまだありません（会話で自動追加、または上で手動追加できます）';
      memListEl.appendChild(empty);
      return;
    }
    for (const f of memoryState.facts) {
      const row = document.createElement('div');
      row.className = 'history-item';
      row.style.flexDirection = 'row';
      row.style.alignItems = 'center';
      const txt = document.createElement('span');
      txt.className = 'history-speech';
      txt.style.flex = '1';
      txt.textContent = f.text;
      const del = document.createElement('button');
      del.className = 'btn';
      del.style.padding = '2px 6px';
      del.style.fontSize = '11px';
      del.textContent = '削除';
      del.addEventListener('click', async () => {
        memoryState = await window.petAPI.memoryDeleteFact(f.id);
        renderMemoryUI();
      });
      row.appendChild(txt);
      row.appendChild(del);
      memListEl.appendChild(row);
    }
  };
  renderMemoryUI();

  btnMemToggle.addEventListener('click', async () => {
    const next = !(config.longTermMemoryEnabled !== false);
    config = await window.petAPI.saveConfig({ longTermMemoryEnabled: next });
    renderMemoryUI();
    showBubble(next ? '長期記憶をオンにしました（省トークンモード）' : '長期記憶をオフにしました', 2200);
  });

  btnMemAdd.addEventListener('click', async () => {
    const val = memAddInput.value.trim();
    if (!val) return;
    memoryState = await window.petAPI.memoryAddFact(val);
    memAddInput.value = '';
    renderMemoryUI();
  });

  // Persistent history list, search & replay
  let historyEntries: HistoryEntry[] = [];

  const refreshAudioStats = async () => {
    const stats = await window.petAPI.audioCacheStats();
    audioCacheSizeEl.textContent = `音声 ${stats.totalMB}MB`;
  };

  const formatTime = (ts: number): string => {
    const d = new Date(ts);
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    const hh = String(d.getHours()).padStart(2, '0');
    const mi = String(d.getMinutes()).padStart(2, '0');
    return `${mm}/${dd} ${hh}:${mi}`;
  };

  const replayHistoryEntry = async (entry: HistoryEntry, btn: HTMLButtonElement) => {
    const origLabel = btn.textContent || '▶ 再生';
    btn.disabled = true;
    btn.textContent = '再生中…';

    try {
      if (entry.expression && VALID_EXPRESSIONS.has(entry.expression as ExpressionId)) {
        viewer.setExpression(entry.expression as ExpressionId);
        renderExprButtons();
      }
      const nextMotion =
        entry.motion && VALID_MOTIONS.has(entry.motion as MotionId) ? (entry.motion as MotionId) : 'nod';
      viewer.playMotion(nextMotion === 'none' ? 'nod' : nextMotion);

      const lang: LanguageCode = ['ja', 'zh', 'en'].includes(entry.lang) ? entry.lang : 'ja';
      const bubbleText = entry.subtitle ? `${entry.speech}\n${entry.subtitle}` : entry.speech;
      showBubble(bubbleText, calcReadingDurationMs(bubbleText, lang));

      if (entry.audioFile) {
        const cached = await window.petAPI.audioCacheRead(entry.audioFile);
        if (cached.ok && cached.audioBase64) {
          await ttsPlayer.playBase64(cached.audioBase64);
          return;
        }
      }

      // If TTS is offline, gracefully replay text + expression + motion without error
      if (!ttsOnline) return;

      const profile = config.langProfiles[lang] || config.langProfiles.ja;
      if (!profile.refAudioPath) return;
      const ttsRes = await ttsPlayer.speak({
        text: entry.speech,
        ttsUrl: config.ttsUrl,
        textLang: profile.textLang || lang,
        refAudioPath: profile.refAudioPath,
        promptText: profile.promptText,
        promptLang: profile.promptLang || lang,
        speedFactor: config.speedFactor || 1.0
      });

      if (ttsRes.ok && ttsRes.audioBase64) {
        const saved = await window.petAPI.audioCacheSave(entry.id, ttsRes.audioBase64);
        if (saved.ok && saved.audioFile) {
          entry.audioFile = saved.audioFile;
          renderHistoryList();
          refreshAudioStats();
        }
      }
    } finally {
      btn.disabled = false;
      btn.textContent = origLabel;
    }
  };

  const renderHistoryList = () => {
    const q = historySearch.value.trim().toLowerCase();
    const filtered = q
      ? historyEntries.filter(
          (e) =>
            e.speech.toLowerCase().includes(q) ||
            (e.userText && e.userText.toLowerCase().includes(q)) ||
            (e.subtitle && e.subtitle.toLowerCase().includes(q))
        )
      : historyEntries;

    historyCount.textContent = `${filtered.length}件`;
    historyListEl.innerHTML = '';

    if (filtered.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'history-empty';
      empty.textContent = q ? '該当する履歴がありません' : 'まだ会話履歴がありません';
      historyListEl.appendChild(empty);
      return;
    }

    for (const entry of filtered) {
      const item = document.createElement('div');
      item.className = 'history-item';

      const meta = document.createElement('div');
      meta.className = 'history-meta';

      const timeSpan = document.createElement('span');
      timeSpan.textContent = formatTime(entry.timestamp);
      meta.appendChild(timeSpan);

      const langBadge = document.createElement('span');
      langBadge.className = 'badge';
      langBadge.textContent = LANG_META[entry.lang]?.short || entry.lang;
      meta.appendChild(langBadge);

      if (entry.audioFile) {
        const cachedBadge = document.createElement('span');
        cachedBadge.className = 'badge cached';
        cachedBadge.textContent = '音声保存済';
        meta.appendChild(cachedBadge);
      }

      const playBtn = document.createElement('button');
      playBtn.className = 'btn';
      playBtn.style.marginLeft = 'auto';
      playBtn.style.padding = '2px 7px';
      playBtn.style.fontSize = '11px';
      playBtn.textContent = '▶ 再生';
      playBtn.addEventListener('click', () => replayHistoryEntry(entry, playBtn));
      meta.appendChild(playBtn);

      const delBtn = document.createElement('button');
      delBtn.className = 'btn';
      delBtn.style.padding = '2px 6px';
      delBtn.style.fontSize = '11px';
      delBtn.textContent = '削除';
      delBtn.addEventListener('click', async () => {
        historyEntries = await window.petAPI.historyDelete(entry.id);
        renderHistoryList();
        refreshAudioStats();
      });
      meta.appendChild(delBtn);

      item.appendChild(meta);

      if (entry.userText) {
        const userDiv = document.createElement('div');
        userDiv.className = 'history-user';
        userDiv.textContent = `あなた：${entry.userText}`;
        item.appendChild(userDiv);
      }

      const speechDiv = document.createElement('div');
      speechDiv.className = 'history-speech';
      speechDiv.textContent = `エイメス：${entry.speech}`;
      item.appendChild(speechDiv);

      historyListEl.appendChild(item);
    }
  };

  historySearch.addEventListener('input', renderHistoryList);
  btnAudioClean.addEventListener('click', async () => {
    const res = await window.petAPI.audioCacheCleanup(true);
    historyEntries = res.history;
    renderHistoryList();
    audioCacheSizeEl.textContent = `音声 ${res.totalMB}MB`;
    showBubble(`音声キャッシュを ${res.removed} 件整理しました（テキスト履歴は保持）`, 2600);
  });
  btnHistoryClear.addEventListener('click', async () => {
    historyEntries = await window.petAPI.historyClear();
    renderHistoryList();
    refreshAudioStats();
    showBubble('保存された履歴と音声キャッシュを消去しました', 2500);
  });

  // Speak / Chat handler
  const handleSpeak = async () => {
    const text = talkInput.value.trim();
    if (!text) return;
    talkError.style.display = 'none';
    btnSpeak.disabled = true;

    const activeLang = config.activeLang || 'ja';
    const profile = config.langProfiles[activeLang] || config.langProfiles.ja;

    try {
      let speakText = text;
      let subtitleText = '';
      let bubbleText = text;
      let chosenExpr: ExpressionId = viewer.getExpression();
      let chosenMotion: MotionId = 'nod';

      if (chatMode === 'ai') {
        btnSpeak.textContent = '応答中...';
        const llmRes = await window.petAPI.llmChat({
          userText: text,
          history: chatHistory,
          lang: activeLang,
          llmUrl: config.llmUrl,
          llmModel: config.llmModel,
          llmApiKey: config.llmApiKey,
          systemPrompt: profile.systemPrompt
        });

        if (!llmRes.ok || !llmRes.speech) {
          talkError.textContent = llmRes.error || 'LLMの応答に失敗しました';
          talkError.style.display = 'block';
          return;
        }

        speakText = llmRes.speech;
        subtitleText = llmRes.subtitle || '';
        bubbleText = subtitleText ? `${speakText}\n${subtitleText}` : speakText;
        chatHistory.push({ role: 'user', content: text });
        chatHistory.push({ role: 'assistant', content: llmRes.raw || speakText });
        if (chatHistory.length > 14) chatHistory = chatHistory.slice(-14);

        if (llmRes.expression && VALID_EXPRESSIONS.has(llmRes.expression as ExpressionId)) {
          chosenExpr = llmRes.expression as ExpressionId;
          viewer.setExpression(chosenExpr);
          renderExprButtons();
        }

        chosenMotion =
          llmRes.motion && VALID_MOTIONS.has(llmRes.motion as MotionId) ? (llmRes.motion as MotionId) : 'nod';
        talkInput.value = '';
        showBubble(bubbleText, calcReadingDurationMs(bubbleText, activeLang));
        viewer.playMotion(chosenMotion === 'none' ? 'nod' : chosenMotion);

        // Refresh affection & any newly learned short memory fact
        memoryState = await window.petAPI.memoryLoad();
        renderMemoryUI();
      } else {
        talkInput.value = '';
        showBubble(bubbleText, calcReadingDurationMs(bubbleText, activeLang));
        viewer.triggerNod();
      }

      const entryId = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const newEntry: HistoryEntry = {
        id: entryId,
        timestamp: Date.now(),
        mode: chatMode,
        lang: activeLang,
        userText: chatMode === 'ai' ? text : '',
        speech: speakText,
        subtitle: subtitleText || undefined,
        expression: chosenExpr,
        motion: chosenMotion
      };
      historyEntries = await window.petAPI.historyAdd(newEntry);
      renderHistoryList();

      // Only invoke TTS when TTS server is online (or explicitly in TTS read-aloud mode).
      // In AI chat mode, works seamlessly as text-only when TTS is offline!
      const shouldTryTts = ttsOnline && Boolean(profile.refAudioPath);
      if (shouldTryTts || (chatMode === 'tts' && ttsOnline)) {
        btnSpeak.textContent = '音声生成...';
        const ttsRes = await ttsPlayer.speak({
          text: speakText,
          ttsUrl: config.ttsUrl,
          textLang: profile.textLang || activeLang,
          refAudioPath: profile.refAudioPath,
          promptText: profile.promptText,
          promptLang: profile.promptLang || activeLang,
          speedFactor: config.speedFactor || 1.0
        });

        if (!ttsRes.ok) {
          if (chatMode === 'tts') {
            talkError.textContent = ttsRes.error || '音声合成に失敗しました';
            talkError.style.display = 'block';
            if ((ttsRes.error || '').includes('ref_audio_path')) {
              activeTab = 'settings';
              syncTabs();
            }
          } else {
            refreshServiceHealth();
          }
        } else {
          // Keep bubble visible throughout audio playback too
          showBubble(bubbleText, calcReadingDurationMs(bubbleText, activeLang));
          if (ttsRes.audioBase64) {
            const saved = await window.petAPI.audioCacheSave(entryId, ttsRes.audioBase64);
            if (saved.ok && saved.audioFile) {
              const found = historyEntries.find((h) => h.id === entryId);
              if (found) found.audioFile = saved.audioFile;
              renderHistoryList();
              refreshAudioStats();
            }
          }
        }
      }
    } finally {
      btnSpeak.disabled = false;
      btnSpeak.textContent = '送信';
    }
  };

  btnSpeak.addEventListener('click', handleSpeak);
  talkInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') handleSpeak();
  });

  // Settings actions
  btnPickPmx.addEventListener('click', async () => {
    const picked = await window.petAPI.pickPmxFile();
    if (picked) {
      cfgPmx.value = picked;
      flushEditingOutfit();
    }
  });

  btnPickVmd.addEventListener('click', async () => {
    const picked = await window.petAPI.pickVmdDir();
    if (picked) {
      cfgVmdDir.value = picked;
      config = await window.petAPI.saveConfig({ vmdDir: picked });
      await refreshVmdLibrary(picked);
      showBubble(`VMDフォルダを更新しました（${vmdCount}件）`, 2500);
    }
  });

  btnPickRef.addEventListener('click', async () => {
    const picked = await window.petAPI.pickAudioFile();
    if (picked) {
      cfgRef.value = picked;
      flushEditingProfileToDraft();
    }
  });

  btnSaveCfg.addEventListener('click', async () => {
    flushEditingProfileToDraft();
    flushEditingOutfit();
    flushEditingLlm();

    const curOutfit = getEditingOutfit();
    const curLlm = getEditingLlm();
    const pmxChanged = curOutfit.pmxPath !== config.pmxPath;

    const lighting: LightingConfig = {
      brightness: Number(cfgLightBright.value),
      warmth: Number(cfgLightWarm.value),
      rim: Number(cfgLightRim.value)
    };

    config = await window.petAPI.saveConfig({
      activeOutfitId: curOutfit.id,
      outfits: draftOutfits,
      pmxPath: curOutfit.pmxPath,
      lighting,
      vmdDir: cfgVmdDir.value.trim(),
      ttsUrl: cfgUrl.value.trim() || 'http://127.0.0.1:9880',
      activeLlmId: curLlm.id,
      llmProfiles: draftLlmProfiles,
      llmUrl: curLlm.url,
      llmModel: curLlm.model,
      llmApiKey: curLlm.apiKey || (curLlm.url.includes(':11434') ? 'ollama' : 'llama'),
      reminderMinutes: Number(cfgReminder.value || 0),
      audioCacheMaxDays: Number(cfgCacheDays.value || 7),
      audioCacheMaxMB: Math.max(20, Number(cfgCacheMb.value || 200)),
      activeLang: editingLang,
      langProfiles: draftProfiles
    });

    const cleaned = await window.petAPI.audioCacheCleanup(false);
    historyEntries = cleaned.history;
    renderHistoryList();
    audioCacheSizeEl.textContent = `音声 ${cleaned.totalMB}MB`;
    renderOutfitSelects();
    renderLlmSelect();
    syncModeUI();
    showBubble('設定を保存しました', 2000);
    refreshServiceHealth();
    await refreshVmdLibrary(config.vmdDir);
    if (pmxChanged) await loadCurrentModel('outfit');
  });

  btnReloadModel.addEventListener('click', () => loadCurrentModel('outfit'));

  // Drag window, head-pat gesture & body-part tap detection
  let isDragging = false;
  let dragMoved = false;
  let lastScreenX = 0;
  let lastScreenY = 0;
  let downClientX = 0;
  let downClientY = 0;
  let ignoringMouse = false;
  let lastHitCheck = 0;

  let petLastX = 0;
  let petLastDir = 0;
  let petReversals = 0;
  let petLastMoveAt = 0;
  let petCooldownUntil = 0;

  const isOverUI = (target: EventTarget | null): boolean => {
    return target instanceof HTMLElement && Boolean(target.closest('#ui-root'));
  };

  window.addEventListener('pointermove', (e) => {
    viewer.setPointer(e.clientX, e.clientY);

    if (isDragging) {
      const dx = e.screenX - lastScreenX;
      const dy = e.screenY - lastScreenY;
      if (Math.abs(dx) > 1 || Math.abs(dy) > 1) {
        dragMoved = true;
        window.petAPI.moveWindowBy(dx, dy);
        lastScreenX = e.screenX;
        lastScreenY = e.screenY;
      }
      return;
    }

    const now = performance.now();
    if (!isOverUI(e.target) && now > petCooldownUntil && viewer.isPointOverHead(e.clientX, e.clientY)) {
      if (now - petLastMoveAt > 900) {
        petReversals = 0;
        petLastDir = 0;
        petLastX = e.clientX;
      } else {
        const dx = e.clientX - petLastX;
        if (Math.abs(dx) > 12) {
          const dir = dx > 0 ? 1 : -1;
          if (petLastDir !== 0 && dir !== petLastDir) {
            petReversals++;
            if (petReversals >= 3) {
              petReversals = 0;
              petLastDir = 0;
              petCooldownUntil = now + 3800;
              triggerHeadPet();
            }
          }
          petLastDir = dir;
          petLastX = e.clientX;
        }
      }
      petLastMoveAt = now;
    }

    if (gameMode) {
      ignoringMouse = true;
      return;
    }

    if (now - lastHitCheck < 50) return;
    lastHitCheck = now;

    const overInteractive = isOverUI(e.target) || viewer.isPointOverCharacter(e.clientX, e.clientY);
    const shouldIgnore = !overInteractive;
    if (shouldIgnore !== ignoringMouse) {
      ignoringMouse = shouldIgnore;
      window.petAPI.setIgnoreMouse(shouldIgnore);
    }
  });

  canvas.addEventListener('pointerdown', (e) => {
    if (gameMode) return;
    if (e.button !== 0) return;
    isDragging = true;
    dragMoved = false;
    lastScreenX = e.screenX;
    lastScreenY = e.screenY;
    downClientX = e.clientX;
    downClientY = e.clientY;
    canvas.classList.add('dragging');
  });

  window.addEventListener('pointerup', () => {
    if (!isDragging) return;
    isDragging = false;
    canvas.classList.remove('dragging');
    if (!dragMoved) {
      const zone = viewer.getHitZone(downClientX, downClientY);
      if (zone === 'head') triggerHeadPet();
      else if (zone === 'face') triggerFaceTap();
      else if (zone === 'body') triggerBodyTap();
      else viewer.triggerNod();
    }
  });

  canvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      viewer.adjustZoom(e.deltaY);
    },
    { passive: false }
  );

  // Initial load: hide until model is 100% loaded & settled, then walk smoothly onto screen!
  syncTabs();
  historyEntries = await window.petAPI.historyList();
  renderHistoryList();
  await refreshAudioStats();
  await refreshServiceHealth();
  await loadCurrentModel('startup');
  await refreshVmdLibrary(config.vmdDir);
}

bootstrap();
