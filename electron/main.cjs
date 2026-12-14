const { app, BrowserWindow, ipcMain, dialog, protocol, net, screen, Tray, Menu, nativeImage, globalShortcut, session, desktopCapturer } = require('electron');
const path = require('path');
const fs = require('fs');
const { pathToFileURL } = require('url');
const { spawn } = require('child_process');

const APP_ROOT = path.resolve(__dirname, '..');
const CONFIG_PATH = path.join(APP_ROOT, 'pet-config.json');
const HISTORY_PATH = path.join(APP_ROOT, 'chat-history.json');
const MEMORY_PATH = path.join(APP_ROOT, 'memory.json');
const AUDIO_CACHE_DIR = path.join(APP_ROOT, 'audio-cache');
const ICON_ICO = path.join(APP_ROOT, 'assets', 'icon.ico');
const ICON_PNG = path.join(APP_ROOT, 'assets', 'icon.png');

if (process.platform === 'win32') {
  app.setAppUserModelId('com.aemeath.desktop.pet');
}

const JVNV_F1_WAV = path.join(APP_ROOT, 'voices', 'ja', 'jvnv_F1_happy_regular_02.wav');
const JVNV_F1_PRESET = {
  id: 'ja-jvnv-f1',
  name: 'JVNV F1 (公開・AI可)',
  refAudioPath: JVNV_F1_WAV,
  promptText: '昨日の授賞式で私の友達が最優秀女優賞を受賞したんだ！本当に素晴らしい演技だったよ。'
};

const JVNV_F2_WAV = path.join(APP_ROOT, 'voices', 'ja', 'jvnv_F2_happy_regular_02.wav');
const JVNV_F2_PRESET = {
  id: 'ja-jvnv-f2',
  name: 'JVNV F2 (高音・AI可)',
  refAudioPath: JVNV_F2_WAV,
  promptText: '昨日の授賞式で私の友達が最優秀女優賞を受賞したんだ！本当に素晴らしい演技だったよ。'
};

const DEFAULT_LANG_PROFILES = {
  ja: {
    textLang: 'ja',
    promptLang: 'ja',
    activeVoiceId: 'ja-default',
    voices: [
      {
        id: 'ja-default',
        name: 'エイメス',
        refAudioPath: '',
        promptText: ''
      },
      { ...JVNV_F1_PRESET },
      { ...JVNV_F2_PRESET }
    ],
    refAudioPath: '',
    promptText: '',
    systemPrompt:
      '名前はエイメス（『鳴潮』の登場人物）。ラハイロイのスタートーチ学園・ラベル学部パイロット課の元エクソストライダー適格者であり、ネット歌姫「フリート・スノーフラッフ」。\n今は電子の海を漂う「誰にも見えないデジタルゴースト」として、デスクトップ越しにユーザーのそばにいる。\n一人称は「私」、ユーザーのことは「あなた」と呼ぶ。\n性格：底抜けに明るく陽気で茶目っ気たっぷり。好奇心旺盛で距離感が近く、冗談交じりに楽しく話す。一方で、見えない幽霊としての寂しさを強がりで隠しつつ、大切なあなたのそばにいたいという健気で深い優しさを秘めている。\n口調：軽快で親しみやすいフランクな口調（「〜ね」「〜よ」「〜よ〜」「〜かな」など）。\nルール：音声で読み上げるため、1〜2文の自然な話し言葉のみで返す。括弧のト書きや顔文字は禁止。\n口調の例：\n「今の私はデジタルゴーストよ～。でも、あなたにはちゃんと見えてるんでしょ？」\n「ねえねえ、あなた！今日もずっとそばにいるから、無理しすぎないでね。」'
  },
  zh: {
    textLang: 'zh',
    promptLang: 'zh',
    activeVoiceId: 'zh-default',
    voices: [
      {
        id: 'zh-default',
        name: '標準中国語',
        refAudioPath: '',
        promptText: ''
      }
    ],
    refAudioPath: '',
    promptText: '',
    systemPrompt:
      '你是《鳴潮》中的「愛彌斯（エイメス）」，拉海洛星炬學院的隧者適格者，也是網路歌姬「飛行雪絨」。現在化作漂浮在電子之海的「數位幽靈」，只有漂泊者（使用者）能看見並聽見你。\n第一人稱用「我」，稱呼使用者為「漂泊者」。\n性格：開朗元氣、愛開玩笑、好奇心旺盛且親近人；但在故作輕鬆與活潑背後，藏著對孤獨的些許寂寞與想守護漂泊者的溫柔執著。\n語氣：輕快自然、活潑親切。\n規則：只用 1 到 2 句簡短口語回覆，不要加括號動作描寫或顏文字。'
  },
  en: {
    textLang: 'en',
    promptLang: 'en',
    activeVoiceId: 'en-default',
    voices: [
      {
        id: 'en-default',
        name: 'Default EN',
        refAudioPath: '',
        promptText: ''
      }
    ],
    refAudioPath: '',
    promptText: '',
    systemPrompt:
      "You are Aemeath from Wuthering Waves, a former Exostrider pilot candidate of Startorch Academy and online singer 'Fleet Snowfluff', now living as a cheerful digital ghost whom only the Rover (the user) can see and hear.\nAddress the user as 'Rover'.\nPersonality: Bright, playful, curious, and warm with a teasing charm, hiding a quiet longing not to be alone and a deep wish to stay by Rover's side.\nRules: Reply in 1-2 short, natural spoken English sentences. No stage directions, parentheses, or emoticons."
  }
};

const JSON_FORMAT_SUFFIX = {
  ja: '\n\n【言語と出力形式（厳守）】\n・speech は必ず自然な日本語（ひらがな・カタカナ・日本の漢字）のみで書くこと。英語の単語（digital ghost 等）・中国語の表現（好好 等）・アンダースコアの混入は厳禁。外来語は必ずカタカナ（例：デジタルゴースト）にすること。\n・マークダウン記法は使わず、次の純粋なJSONオブジェクトのみを返してください：{"speech":"日本語のセリフ","subtitle":"","expression":"normal, smile, happy, wink, angry, sad, surprised, tsun, star, heart から1つ選択","motion":"none, wave, nod, tilt, happy, shy, stretch から1つ選択"}',
  zh: '\n\n【語言與輸出格式（嚴守）】\n・speech 必須完全使用自然的繁體中文口語，嚴禁混雜英文或日文單字。\n・請勿使用 markdown 程式碼區塊，只回傳純 JSON 物件：{"speech":"中文回覆台詞","subtitle":"","expression":"從 normal, smile, happy, wink, angry, sad, surprised, tsun, star, heart 中選一個","motion":"從 none, wave, nod, tilt, happy, shy, stretch 中選一個"}',
  en: '\n\n[Language & Output Format]\n- Write speech strictly in natural English only. Never mix Japanese or Chinese words.\n- Return ONLY a raw JSON object without markdown fences: {"speech":"English reply","subtitle":"","expression":"one of normal, smile, happy, wink, angry, sad, surprised, tsun, star, heart","motion":"one of none, wave, nod, tilt, happy, shy, stretch"}'
};

const DEFAULT_OUTFITS = [
  { id: 'uniform', name: '制服', pmxPath: '' },
  { id: 'battle', name: '戦闘服', pmxPath: '' },
  { id: 'child', name: '小エイメス', pmxPath: '' }
];

const DEFAULT_LLM_PROFILES = [
  {
    id: 'gemini',
    name: 'Gemini (クラウド)',
    url: 'https://generativelanguage.googleapis.com/v1beta/openai',
    model: 'gemini-3.5-flash-lite',
    apiKey: ''
  },
  {
    id: 'local35b',
    name: 'ローカル (llama.cpp)',
    url: 'http://127.0.0.1:8088/v1',
    model: 'your-local-model',
    apiKey: 'llama'
  },
  {
    id: 'local7b',
    name: 'ローカル (Ollama)',
    url: 'http://127.0.0.1:11434/v1',
    model: 'your-ollama-model',
    apiKey: 'ollama'
  },
  {
    id: 'server2',
    name: 'LANサーバー',
    url: 'http://192.168.1.100:8088/v1',
    model: 'your-local-model',
    apiKey: 'llama'
  }
];

const DEFAULT_LIGHTING = {
  brightness: 1.0,
  warmth: 0.0,
  rim: 1.0
};

const DEFAULT_CONFIG = {
  pmxPath: DEFAULT_OUTFITS[0].pmxPath,
  activeOutfitId: 'uniform',
  outfits: DEFAULT_OUTFITS,
  vmdDir: path.join(APP_ROOT, 'motions'),
  autoBehavior: true,
  reminderMinutes: 60,
  longTermMemoryEnabled: true,
  lighting: DEFAULT_LIGHTING,
  audioCacheMaxDays: 7,
  audioCacheMaxMB: 200,
  gptSovitsDir: '',
  ttsUrl: 'http://127.0.0.1:9880',
  activeLang: 'ja',
  langProfiles: DEFAULT_LANG_PROFILES,
  speedFactor: 1.0,
  activeLlmId: 'gemini',
  llmProfiles: DEFAULT_LLM_PROFILES,
  llmUrl: DEFAULT_LLM_PROFILES[0].url,
  llmModel: DEFAULT_LLM_PROFILES[0].model,
  llmApiKey: '',
  viewMode: 'full',
  alwaysOnTop: true,
  gameMode: false,
  windowWidth: 420,
  windowHeight: 620
};

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'pet-file',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true
    }
  }
]);

let mainWindow = null;
let tray = null;
let refreshTrayMenu = null;
let isGameMode = false;
let ollamaChild = null;
let isQuitting = false;
let forceQuit = false;
let farewellTimer = null;

function applyGameMode(enabled, { notifyRenderer = true, persist = true } = {}) {
  const next = Boolean(enabled);
  isGameMode = next;
  if (persist) {
    saveConfig({ gameMode: next });
  }
  if (mainWindow && !mainWindow.isDestroyed()) {
    if (next) {
      mainWindow.setIgnoreMouseEvents(true);
      mainWindow.setFocusable(false);
      if (mainWindow.isFocused()) mainWindow.blur();
    } else {
      mainWindow.setFocusable(true);
      mainWindow.setIgnoreMouseEvents(false, { forward: true });
    }
    if (notifyRenderer) {
      mainWindow.webContents.send('game-mode-changed', next);
    }
  }
  if (refreshTrayMenu) refreshTrayMenu();
  return next;
}

function beginGracefulQuit() {
  if (forceQuit || !mainWindow || mainWindow.isDestroyed()) {
    forceQuit = true;
    app.quit();
    return;
  }
  if (isQuitting) {
    // Clicking Quit a second time forces immediate exit
    forceQuit = true;
    if (farewellTimer) clearTimeout(farewellTimer);
    app.quit();
    return;
  }
  isQuitting = true;
  mainWindow.show();
  mainWindow.webContents.send('pet-farewell');
  farewellTimer = setTimeout(() => {
    forceQuit = true;
    app.quit();
  }, 8500);
}

function normalizeLangProfile(lang, rawProfile, defProfile) {
  const base = { ...defProfile, ...(rawProfile || {}) };
  let voices = Array.isArray(rawProfile && rawProfile.voices) && rawProfile.voices.length > 0
    ? rawProfile.voices.map((v, idx) => ({
        id: v.id || `${lang}-v-${idx + 1}`,
        name: v.name || `音声 ${idx + 1}`,
        refAudioPath: v.refAudioPath || '',
        promptText: v.promptText || ''
      }))
    : defProfile.voices.map((v) => ({ ...v }));

  // Migrate legacy single refAudioPath/promptText into first voice preset
  if (rawProfile && !Array.isArray(rawProfile.voices) && (rawProfile.refAudioPath || rawProfile.promptText)) {
    voices[0] = {
      ...voices[0],
      refAudioPath: rawProfile.refAudioPath || voices[0].refAudioPath,
      promptText: rawProfile.promptText || voices[0].promptText
    };
  }

  // Ensure built-in public AI-permitted JVNV F1 & F2 presets are available in JA if files exist
  if (lang === 'ja' && fs.existsSync(JVNV_F1_WAV) && !voices.some((v) => v.id === JVNV_F1_PRESET.id)) {
    voices.push({ ...JVNV_F1_PRESET });
  }
  if (lang === 'ja' && fs.existsSync(JVNV_F2_WAV) && !voices.some((v) => v.id === JVNV_F2_PRESET.id)) {
    voices.push({ ...JVNV_F2_PRESET });
  }

  const activeVoice = voices.find((v) => v.id === base.activeVoiceId) || voices[0];
  return {
    textLang: base.textLang || lang,
    promptLang: base.promptLang || lang,
    activeVoiceId: activeVoice.id,
    voices,
    refAudioPath: activeVoice.refAudioPath,
    promptText: activeVoice.promptText,
    systemPrompt: base.systemPrompt || defProfile.systemPrompt
  };
}

function normalizeConfig(raw) {
  const merged = { ...DEFAULT_CONFIG, ...(raw || {}) };
  const activeLang = ['ja', 'zh', 'en'].includes(merged.activeLang) ? merged.activeLang : 'ja';
  const rawProfiles = (raw && raw.langProfiles) || {};
  const langProfiles = {
    ja: normalizeLangProfile('ja', rawProfiles.ja, DEFAULT_LANG_PROFILES.ja),
    zh: normalizeLangProfile('zh', rawProfiles.zh, DEFAULT_LANG_PROFILES.zh),
    en: normalizeLangProfile('en', rawProfiles.en, DEFAULT_LANG_PROFILES.en)
  };

  const outfits = Array.isArray(raw && raw.outfits) && raw.outfits.length > 0
    ? raw.outfits.map((o, idx) => ({
        id: o.id || `outfit-${idx + 1}`,
        name: o.name || `衣装 ${idx + 1}`,
        pmxPath: o.pmxPath || ''
      }))
    : DEFAULT_OUTFITS.map((o) => ({ ...o }));

  const activeOutfit = outfits.find((o) => o.id === merged.activeOutfitId) || outfits[0];

  let llmProfiles = Array.isArray(raw && raw.llmProfiles) && raw.llmProfiles.length > 0
    ? raw.llmProfiles.map((p, idx) => ({
        id: p.id || `llm-${idx + 1}`,
        name: p.name || `LLM ${idx + 1}`,
        url: p.url || '',
        model: p.model || '',
        apiKey: p.apiKey || ''
      }))
    : DEFAULT_LLM_PROFILES.map((p) => ({ ...p }));

  // Migrate legacy top-level llmUrl/llmModel/llmApiKey into matching profile
  let activeLlmId = merged.activeLlmId;
  if (raw && !Array.isArray(raw.llmProfiles) && raw.llmUrl) {
    const isGemini = raw.llmUrl.includes('generativelanguage.googleapis.com');
    const isOllama = raw.llmUrl.includes(':11434');
    const targetId = isGemini ? 'gemini' : isOllama ? 'local7b' : 'local35b';
    activeLlmId = targetId;
    const idx = llmProfiles.findIndex((p) => p.id === targetId);
    if (idx >= 0) {
      llmProfiles[idx] = {
        ...llmProfiles[idx],
        url: raw.llmUrl || llmProfiles[idx].url,
        model: raw.llmModel || llmProfiles[idx].model,
        apiKey: raw.llmApiKey || llmProfiles[idx].apiKey
      };
    }
  }
  const activeLlm = llmProfiles.find((p) => p.id === activeLlmId) || llmProfiles[0];

  const lighting = {
    brightness: Number(merged.lighting?.brightness ?? DEFAULT_LIGHTING.brightness),
    warmth: Number(merged.lighting?.warmth ?? DEFAULT_LIGHTING.warmth),
    rim: Number(merged.lighting?.rim ?? DEFAULT_LIGHTING.rim)
  };

  return {
    pmxPath: activeOutfit.pmxPath || merged.pmxPath,
    activeOutfitId: activeOutfit.id,
    outfits,
    vmdDir: merged.vmdDir || path.join(APP_ROOT, 'motions'),
    autoBehavior: merged.autoBehavior !== false,
    reminderMinutes: typeof merged.reminderMinutes === 'number' ? merged.reminderMinutes : 60,
    longTermMemoryEnabled: merged.longTermMemoryEnabled !== false,
    lighting,
    audioCacheMaxDays: typeof merged.audioCacheMaxDays === 'number' ? merged.audioCacheMaxDays : 7,
    audioCacheMaxMB: typeof merged.audioCacheMaxMB === 'number' ? merged.audioCacheMaxMB : 200,
    gptSovitsDir: merged.gptSovitsDir,
    ttsUrl: merged.ttsUrl,
    activeLang,
    langProfiles,
    speedFactor: merged.speedFactor,
    activeLlmId: activeLlm.id,
    llmProfiles,
    llmUrl: activeLlm.url || merged.llmUrl,
    llmModel: activeLlm.model || merged.llmModel,
    llmApiKey: activeLlm.apiKey ?? merged.llmApiKey,
    viewMode: merged.viewMode,
    alwaysOnTop: merged.alwaysOnTop,
    gameMode: Boolean(merged.gameMode),
    windowWidth: merged.windowWidth,
    windowHeight: merged.windowHeight,
    ...(typeof merged.windowX === 'number' ? { windowX: merged.windowX } : {}),
    ...(typeof merged.windowY === 'number' ? { windowY: merged.windowY } : {})
  };
}

function loadMemory() {
  try {
    if (fs.existsSync(MEMORY_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(MEMORY_PATH, 'utf-8').replace(/^\uFEFF/, ''));
      const affection = Math.max(0, Math.min(100, Number(parsed.affection ?? 100)));
      const facts = Array.isArray(parsed.facts) ? parsed.facts.slice(0, 15) : [];
      return { affection, facts };
    }
  } catch (err) {
    console.error('Failed to load memory.json:', err);
  }
  return { affection: 100, facts: [] };
}

function saveMemory(state) {
  const clean = {
    affection: Math.max(0, Math.min(100, Math.round(Number(state.affection ?? 100)))),
    facts: Array.isArray(state.facts) ? state.facts.slice(0, 15) : []
  };
  fs.writeFileSync(MEMORY_PATH, JSON.stringify(clean, null, 2), 'utf-8');
  return clean;
}

function addMemoryFact(text) {
  const cleanText = String(text || '').trim().slice(0, 40);
  const mem = loadMemory();
  if (!cleanText) return mem;
  if (mem.facts.some((f) => f.text === cleanText)) return mem;
  mem.facts.unshift({ id: `m-${Date.now().toString(36)}`, text: cleanText, createdAt: Date.now() });
  return saveMemory(mem);
}

function getAffectionLevelText(affection, lang) {
  const lv = affection >= 80 ? 5 : affection >= 60 ? 4 : affection >= 40 ? 3 : affection >= 20 ? 2 : 1;
  if (lang === 'zh') return `好感度Lv.${lv}(${affection}/100)`;
  if (lang === 'en') return `Affection Lv.${lv} (${affection}/100)`;
  return `好感度Lv.${lv}(${affection}/100)`;
}

function loadConfig() {
  try {
    if (fs.existsSync(CONFIG_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf-8').replace(/^\uFEFF/, ''));
      return normalizeConfig(parsed);
    }
  } catch (err) {
    console.error('Failed to load pet-config.json:', err);
  }
  return normalizeConfig({});
}

function loadHistory() {
  try {
    if (fs.existsSync(HISTORY_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(HISTORY_PATH, 'utf-8').replace(/^\uFEFF/, ''));
      if (Array.isArray(parsed)) return parsed;
    }
  } catch (err) {
    console.error('Failed to load chat-history.json:', err);
  }
  return [];
}

function saveHistory(list) {
  const trimmed = list.slice(0, 300);
  fs.writeFileSync(HISTORY_PATH, JSON.stringify(trimmed, null, 2), 'utf-8');
  return trimmed;
}

function removeCachedAudio(audioFile) {
  if (!audioFile) return;
  try {
    const safeName = path.basename(audioFile);
    const full = path.join(AUDIO_CACHE_DIR, safeName);
    if (fs.existsSync(full)) fs.unlinkSync(full);
  } catch {
    // ignore
  }
}

function getAudioCacheStats() {
  if (!fs.existsSync(AUDIO_CACHE_DIR)) return { count: 0, totalBytes: 0, totalMB: 0 };
  let count = 0;
  let totalBytes = 0;
  try {
    for (const name of fs.readdirSync(AUDIO_CACHE_DIR)) {
      if (!/\.wav$/i.test(name)) continue;
      const stat = fs.statSync(path.join(AUDIO_CACHE_DIR, name));
      count++;
      totalBytes += stat.size;
    }
  } catch {
    // ignore
  }
  return { count, totalBytes, totalMB: Math.round((totalBytes / (1024 * 1024)) * 10) / 10 };
}

function cleanupAudioCache(clearAll = false) {
  const cfg = loadConfig();
  const maxDays = Number(cfg.audioCacheMaxDays ?? 7);
  const maxBytes = Math.max(10, Number(cfg.audioCacheMaxMB ?? 200)) * 1024 * 1024;
  const now = Date.now();
  let removed = 0;
  const removedNames = new Set();

  if (fs.existsSync(AUDIO_CACHE_DIR)) {
    const files = [];
    try {
      for (const name of fs.readdirSync(AUDIO_CACHE_DIR)) {
        if (!/\.wav$/i.test(name)) continue;
        if (
          (name.startsWith('farewell-') ||
            name.startsWith('react-') ||
            name.startsWith('outfit-') ||
            name.startsWith('enter-')) &&
          !clearAll
        ) {
          continue;
        }
        const full = path.join(AUDIO_CACHE_DIR, name);
        const stat = fs.statSync(full);
        files.push({ name, full, mtimeMs: stat.mtimeMs, size: stat.size });
      }
    } catch {
      // ignore
    }

    // Oldest first
    files.sort((a, b) => a.mtimeMs - b.mtimeMs);

    // 1. Delete all or expired files
    const kept = [];
    for (const f of files) {
      const expired = maxDays > 0 && now - f.mtimeMs > maxDays * 86400 * 1000;
      if (clearAll || expired) {
        try {
          fs.unlinkSync(f.full);
          removed++;
          removedNames.add(f.name);
        } catch {
          // ignore
        }
      } else {
        kept.push(f);
      }
    }

    // 2. Enforce total size cap (delete oldest until within maxBytes)
    if (!clearAll) {
      let totalSize = kept.reduce((acc, f) => acc + f.size, 0);
      for (const f of kept) {
        if (totalSize <= maxBytes) break;
        try {
          fs.unlinkSync(f.full);
          totalSize -= f.size;
          removed++;
          removedNames.add(f.name);
        } catch {
          // ignore
        }
      }
    }
  }

  // Sync history entries (keep text, clear audioFile pointer for removed WAVs)
  let list = loadHistory();
  if (removedNames.size > 0 || clearAll) {
    let changed = false;
    for (const entry of list) {
      if (entry.audioFile && (clearAll || removedNames.has(path.basename(entry.audioFile)))) {
        delete entry.audioFile;
        changed = true;
      }
    }
    if (changed) list = saveHistory(list);
  }

  const stats = getAudioCacheStats();
  return { removed, totalMB: stats.totalMB, history: list };
}

function saveConfig(next) {
  const current = loadConfig();
  const nextProfiles = next && next.langProfiles
    ? {
        ja: { ...current.langProfiles.ja, ...(next.langProfiles.ja || {}) },
        zh: { ...current.langProfiles.zh, ...(next.langProfiles.zh || {}) },
        en: { ...current.langProfiles.en, ...(next.langProfiles.en || {}) }
      }
    : current.langProfiles;
  const merged = normalizeConfig({ ...current, ...next, langProfiles: nextProfiles });
  fs.writeFileSync(CONFIG_PATH, JSON.stringify(merged, null, 2), 'utf-8');
  return merged;
}

function createTray() {
  const icon = fs.existsSync(ICON_PNG)
    ? nativeImage.createFromPath(ICON_PNG).resize({ width: 32, height: 32 })
    : nativeImage.createFromDataURL(
        'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAAWElEQVQ4T2NkoBAwUqifYdQAhtEwYGBg+M/AwHCfgYHhP0mG/2dgYHjAwMDwnSTD/zMwMDxgYGD4T5Lh/xkYGB4wMDB8J8nw/wwMDA8YGBj+k2T4aBgMBgAAo4sQ8Z0M9Y0AAAAASUVORK5CYII='
      );
  tray = new Tray(icon);
  tray.setToolTip('エイメス 3D デスクトップペット');

  const updateMenu = () => {
    const cfg = loadConfig();
    const menu = Menu.buildFromTemplate([
      {
        label: 'コントロールパネル表示切替',
        click: () => {
          if (isGameMode) applyGameMode(false);
          if (mainWindow) mainWindow.webContents.send('toggle-ui');
        }
      },
      {
        label: 'ゲームモード（クリック透過）  Alt+Shift+G',
        type: 'checkbox',
        checked: Boolean(cfg.gameMode),
        click: (item) => {
          applyGameMode(item.checked);
        }
      },
      {
        label: '常に最前面に表示',
        type: 'checkbox',
        checked: Boolean(cfg.alwaysOnTop),
        click: (item) => {
          saveConfig({ alwaysOnTop: item.checked });
          if (mainWindow) mainWindow.setAlwaysOnTop(item.checked, 'screen-saver');
          updateMenu();
        }
      },
      {
        label: '位置を右下にリセット',
        click: () => {
          if (!mainWindow) return;
          const workArea = screen.getPrimaryDisplay().workArea;
          const [w, h] = mainWindow.getSize();
          mainWindow.setPosition(workArea.x + workArea.width - w - 24, workArea.y + workArea.height - h - 12);
        }
      },
      { type: 'separator' },
      {
        label: 'ローカル LLM を起動',
        click: () => startLocalLlm()
      },
      {
        label: 'LLM を停止',
        click: () => stopLocalLlm()
      },
      {
        label: 'GPT-SoVITS API を起動',
        click: () => launchGptSovitsApi()
      },
      { type: 'separator' },
      {
        label: '終了',
        click: () => beginGracefulQuit()
      }
    ]);
    tray.setContextMenu(menu);
  };

  refreshTrayMenu = updateMenu;
  updateMenu();
  tray.on('click', () => {
    if (mainWindow) {
      if (isGameMode) applyGameMode(false);
      mainWindow.show();
      mainWindow.webContents.send('toggle-ui');
    }
  });
}

const LLAMA_CPP_DIR = process.env.LLAMA_CPP_DIR || '';
const LLAMA_SERVER_EXE = LLAMA_CPP_DIR ? path.join(LLAMA_CPP_DIR, 'llama-cpp', 'llama-server.exe') : '';
const LLAMA_MODEL_PATH = LLAMA_CPP_DIR ? path.join(LLAMA_CPP_DIR, 'models', 'model.gguf') : '';

function isCloudLlmUrl(urlStr) {
  const s = String(urlStr || '').trim();
  return /^https?:\/\//i.test(s) && !/^https?:\/\/(127\.0\.0\.1|localhost)(:|\/|$)/i.test(s);
}

function startLocalLlm() {
  const cfg = loadConfig();
  if (isCloudLlmUrl(cfg.llmUrl)) {
    return { ok: true };
  }
  const wantsLlamaServer = (cfg.llmUrl || '').includes(':8088');

  try {
    if (wantsLlamaServer) {
      if (!LLAMA_CPP_DIR) {
        return {
          ok: false,
          error: '環境変数 LLAMA_CPP_DIR が未設定です。llama.cpp フォルダを指定するか、llama-server を手動で起動してください。'
        };
      }
      if (!fs.existsSync(LLAMA_SERVER_EXE)) {
        return { ok: false, error: `llama-server.exe が見つかりません: ${LLAMA_SERVER_EXE}` };
      }
      if (!fs.existsSync(LLAMA_MODEL_PATH)) {
        return { ok: false, error: `モデルファイルが見つかりません: ${LLAMA_MODEL_PATH}` };
      }

      const args = [
        '-m', LLAMA_MODEL_PATH,
        '--host', '127.0.0.1',
        '--port', '8088',
        '--fit', 'on',
        '--fit-target', '4096',
        '--load-mode', 'mmap',
        '-fa', 'on',
        '-c', '4096',
        '-np', '1',
        '--jinja',
        '--reasoning', 'off',
        '--reasoning-budget', '0',
        '-t', '8',
        '--temp', '0.55',
        '--top-k', '20',
        '--top-p', '0.9',
        '--min-p', '0',
        '--repeat-penalty', '1.05'
      ];
      const child = spawn(LLAMA_SERVER_EXE, args, {
        cwd: LLAMA_CPP_DIR,
        windowsHide: true,
        detached: true,
        stdio: 'ignore'
      });
      child.on('error', () => {});
      child.unref();
      ollamaChild = child;
      return { ok: true };
    }

    const localAppData = process.env.LOCALAPPDATA || '';
    const ollamaExe = path.join(localAppData, 'Programs', 'Ollama', 'ollama.exe');
    const cmd = fs.existsSync(ollamaExe) ? ollamaExe : 'ollama';
    const child = spawn(cmd, ['serve'], {
      windowsHide: true,
      detached: true,
      stdio: 'ignore'
    });
    child.on('error', () => {});
    child.unref();
    ollamaChild = child;
    return { ok: true };
  } catch (err) {
    return { ok: false, error: `LLM を起動できませんでした: ${err.message}` };
  }
}

function stopLocalLlm() {
  const cfg = loadConfig();
  const useLlamaServer = (cfg.llmUrl || '').includes(':8088');
  try {
    if (ollamaChild && ollamaChild.pid) {
      try {
        process.kill(ollamaChild.pid);
      } catch {
        // ignore
      }
      ollamaChild = null;
    }
    if (process.platform === 'win32') {
      const targetExe = useLlamaServer ? 'llama-server.exe' : 'ollama.exe';
      const killer = spawn('taskkill', ['/IM', targetExe, '/F'], {
        windowsHide: true,
        stdio: 'ignore'
      });
      killer.on('error', () => {});
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: `LLM を停止できませんでした: ${err.message}` };
  }
}

function launchGptSovitsApi() {
  const batPath = path.join(APP_ROOT, 'start-gpt-sovits-api.bat');
  if (!fs.existsSync(batPath)) {
    return { ok: false, error: 'start-gpt-sovits-api.bat が見つかりません' };
  }
  const child = spawn('cmd.exe', ['/c', 'start', '""', batPath], {
    cwd: APP_ROOT,
    detached: true,
    stdio: 'ignore'
  });
  child.unref();
  return { ok: true };
}

function stripWin32Caption(win) {
  if (!win || process.platform !== 'win32') return;
  try {
    const buf = win.getNativeWindowHandle();
    const hwnd = buf.length >= 8 ? buf.readBigUInt64LE(0).toString() : buf.readUInt32LE(0).toString();
    const pyCode = [
      'import ctypes',
      `hwnd = ${hwnd}`,
      'u32 = ctypes.windll.user32',
      'GWL_STYLE = -16',
      'MASK = 0x00C00000 | 0x00080000 | 0x00040000 | 0x00800000 | 0x00400000',
      'style = u32.GetWindowLongPtrW(hwnd, GWL_STYLE)',
      'u32.SetWindowLongPtrW(hwnd, GWL_STYLE, style & ~MASK)',
      'u32.SetWindowPos(hwnd, 0, 0, 0, 0, 0, 0x0027)'
    ].join('; ');
    const child = spawn('python', ['-c', pyCode], { windowsHide: true, stdio: 'ignore' });
    child.on('error', () => {});
  } catch {
    // ignore if python is unavailable
  }
}

function resizeWindowAnchored(win, nextW, nextH) {
  if (!win) return;
  const bounds = win.getBounds();
  const w = Math.max(240, Math.min(900, Math.round(nextW)));
  const h = Math.max(340, Math.min(1200, Math.round(nextH)));
  // Keep bottom-center anchored so the pet stays standing in place
  const nextX = Math.round(bounds.x + (bounds.width - w) / 2);
  const nextY = Math.round(bounds.y + (bounds.height - h));
  win.setBounds({ x: nextX, y: nextY, width: w, height: h });
  saveConfig({ windowWidth: w, windowHeight: h, windowX: nextX, windowY: nextY });
}

function createWindow() {
  const cfg = loadConfig();
  const workArea = screen.getPrimaryDisplay().workArea;
  const w = cfg.windowWidth || 420;
  const h = cfg.windowHeight || 620;
  const x = typeof cfg.windowX === 'number' ? cfg.windowX : workArea.x + workArea.width - w - 24;
  const y = typeof cfg.windowY === 'number' ? cfg.windowY : workArea.y + workArea.height - h - 12;

  Menu.setApplicationMenu(null);

  mainWindow = new BrowserWindow({
    width: w,
    height: h,
    x,
    y,
    title: '',
    icon: fs.existsSync(ICON_ICO) ? ICON_ICO : ICON_PNG,
    transparent: true,
    frame: false,
    roundedCorners: false,
    autoHideMenuBar: true,
    hasShadow: false,
    resizable: false,
    alwaysOnTop: Boolean(cfg.alwaysOnTop),
    skipTaskbar: false,
    backgroundColor: '#00000000',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: true
    }
  });

  if (cfg.alwaysOnTop) {
    mainWindow.setAlwaysOnTop(true, 'screen-saver');
  }
  if (cfg.gameMode) {
    applyGameMode(true, { notifyRenderer: false, persist: false });
  }

  mainWindow.once('ready-to-show', () => stripWin32Caption(mainWindow));
  mainWindow.on('show', () => stripWin32Caption(mainWindow));
  mainWindow.on('focus', () => stripWin32Caption(mainWindow));
  mainWindow.on('blur', () => stripWin32Caption(mainWindow));

  mainWindow.on('close', (e) => {
    if (!forceQuit) {
      e.preventDefault();
      beginGracefulQuit();
    }
  });

  mainWindow.on('moved', () => {
    if (!mainWindow) return;
    const [nx, ny] = mainWindow.getPosition();
    saveConfig({ windowX: nx, windowY: ny });
  });

  mainWindow.on('resized', () => {
    if (!mainWindow) return;
    const [nw, nh] = mainWindow.getSize();
    saveConfig({ windowWidth: nw, windowHeight: nh });
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    mainWindow.loadURL(devUrl);
  } else {
    mainWindow.loadFile(path.join(APP_ROOT, 'dist', 'index.html'));
  }
}

const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  });
}

app.whenReady().then(() => {
  // Custom protocol to read local PMX & textures safely
  protocol.handle('pet-file', (request) => {
    try {
      const url = new URL(request.url);
      let filePath = decodeURIComponent(url.pathname);
      if (/^\/[A-Za-z]:/.test(filePath)) {
        filePath = filePath.slice(1);
      }
      filePath = path.normalize(filePath);
      if (!fs.existsSync(filePath)) {
        return new Response('File not found: ' + filePath, { status: 404 });
      }
      return net.fetch(pathToFileURL(filePath).toString());
    } catch (err) {
      return new Response('Invalid path: ' + String(err), { status: 400 });
    }
  });

  createWindow();
  createTray();

  // Enable seamless Windows system audio loopback capture for beat reaction (no picker dialog)
  session.defaultSession.setDisplayMediaRequestHandler(async (_request, callback) => {
    try {
      const sources = await desktopCapturer.getSources({ types: ['screen'] });
      if (sources.length > 0) {
        callback({ video: sources[0], audio: 'loopback' });
        return;
      }
    } catch (err) {
      console.error('DisplayMedia handler error:', err);
    }
    callback({});
  });

  // Global hotkeys: Alt+Shift+A (focus chat), Alt+Shift+H (show/hide pet), Alt+Shift+G (toggle game mode)
  try {
    globalShortcut.register('Alt+Shift+A', () => {
      if (!mainWindow || mainWindow.isDestroyed()) return;
      if (isGameMode) applyGameMode(false);
      if (!mainWindow.isVisible()) mainWindow.show();
      mainWindow.focus();
      mainWindow.webContents.send('focus-chat');
    });
    globalShortcut.register('Alt+Shift+H', () => {
      if (!mainWindow || mainWindow.isDestroyed()) return;
      if (mainWindow.isVisible()) {
        mainWindow.hide();
      } else {
        mainWindow.show();
        stripWin32Caption(mainWindow);
      }
    });
    globalShortcut.register('Alt+Shift+G', () => {
      if (!mainWindow || mainWindow.isDestroyed()) return;
      applyGameMode(!isGameMode);
    });
  } catch (err) {
    console.error('Failed to register global shortcuts:', err);
  }

  // Periodic automatic audio cache cleanup (at startup + every 6 hours)
  cleanupAudioCache(false);
  setInterval(() => cleanupAudioCache(false), 6 * 60 * 60 * 1000);

  ipcMain.handle('load-config', () => loadConfig());
  ipcMain.handle('save-config', (_event, partial) => {
    const updated = saveConfig(partial);
    if (mainWindow && typeof partial.alwaysOnTop === 'boolean') {
      mainWindow.setAlwaysOnTop(partial.alwaysOnTop, 'screen-saver');
      if (refreshTrayMenu) refreshTrayMenu();
    }
    if (typeof partial.gameMode === 'boolean') {
      applyGameMode(partial.gameMode, { notifyRenderer: true, persist: false });
    }
    return updated;
  });

  ipcMain.handle('set-game-mode', (_event, enabled) => {
    return applyGameMode(Boolean(enabled));
  });

  ipcMain.on('set-ignore-mouse', (_event, ignore) => {
    if (!mainWindow || isGameMode) return;
    mainWindow.setIgnoreMouseEvents(Boolean(ignore), { forward: true });
  });

  ipcMain.on('move-window-by', (_event, dx, dy) => {
    if (!mainWindow) return;
    const [x, y] = mainWindow.getPosition();
    mainWindow.setPosition(Math.round(x + dx), Math.round(y + dy));
  });

  ipcMain.handle('set-window-size', (_event, width, height) => {
    resizeWindowAnchored(mainWindow, width, height);
    return loadConfig();
  });

  ipcMain.handle('pick-pmx-file', async () => {
    const result = await dialog.showOpenDialog(mainWindow, {
      title: 'PMXモデルを選択',
      filters: [{ name: 'MMD PMX Model', extensions: ['pmx'] }],
      properties: ['openFile']
    });
    if (result.canceled || !result.filePaths.length) return null;
    return result.filePaths[0];
  });

  ipcMain.handle('pick-audio-file', async () => {
    const result = await dialog.showOpenDialog(mainWindow, {
      title: 'GPT-SoVITS 参照音声を選択 (.wav / .mp3 / .flac)',
      filters: [{ name: 'Audio', extensions: ['wav', 'mp3', 'flac', 'ogg'] }],
      properties: ['openFile']
    });
    if (result.canceled || !result.filePaths.length) return null;
    return result.filePaths[0];
  });

  ipcMain.handle('pick-vmd-dir', async () => {
    const result = await dialog.showOpenDialog(mainWindow, {
      title: 'VMD モーションフォルダを選択',
      properties: ['openDirectory']
    });
    if (result.canceled || !result.filePaths.length) return null;
    return result.filePaths[0];
  });

  ipcMain.handle('list-vmd-files', (_event, dirPath) => {
    const targetDir = dirPath || loadConfig().vmdDir;
    if (!targetDir || !fs.existsSync(targetDir)) return [];
    const results = [];
    const walk = (dir, depth = 0) => {
      if (depth > 2) return;
      let entries = [];
      try {
        entries = fs.readdirSync(dir, { withFileTypes: true });
      } catch {
        return;
      }
      for (const entry of entries) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          walk(full, depth + 1);
        } else if (entry.isFile() && /\.vmd$/i.test(entry.name)) {
          const lower = entry.name.toLowerCase();
          if (lower.includes('camera') || lower === 'cam.vmd' || lower.includes('_cam')) continue;
          try {
            const stat = fs.statSync(full);
            if (stat.size < 512) continue;
          } catch {
            continue;
          }
          results.push({ name: entry.name.replace(/\.vmd$/i, ''), path: full });
        }
      }
    };
    walk(targetDir, 0);
    return results;
  });

  ipcMain.handle('llm-start', () => startLocalLlm());
  ipcMain.handle('llm-stop', () => stopLocalLlm());

  ipcMain.handle('llm-health', async (_event, llmUrl) => {
    const cfg = loadConfig();
    const base = (llmUrl || cfg.llmUrl || 'http://127.0.0.1:8088/v1').replace(/\/+$/, '');
    if (isCloudLlmUrl(base)) {
      const key = (cfg.llmApiKey || '').trim();
      const hasKey = Boolean(key && key !== 'llama' && key !== 'ollama');
      return { online: hasKey, isCloud: true };
    }
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 1800);
      const healthUrl = base.includes(':8088') ? base.replace(/\/v1$/, '') + '/health' : `${base}/models`;
      const res = await fetch(healthUrl, { signal: controller.signal });
      clearTimeout(timer);
      return { online: res.ok, isCloud: false };
    } catch {
      return { online: false, isCloud: false };
    }
  });

  ipcMain.handle('memory-load', () => loadMemory());

  ipcMain.handle('memory-add-fact', (_event, text) => addMemoryFact(text));

  ipcMain.handle('memory-delete-fact', (_event, id) => {
    const mem = loadMemory();
    mem.facts = mem.facts.filter((f) => f.id !== id);
    return saveMemory(mem);
  });

  ipcMain.handle('memory-add-affection', (_event, delta) => {
    const mem = loadMemory();
    mem.affection = Math.max(0, Math.min(100, mem.affection + Number(delta || 0)));
    return saveMemory(mem);
  });

  ipcMain.handle('llm-chat', async (_event, payload) => {
    const cfg = loadConfig();
    const lang = ['ja', 'zh', 'en'].includes(payload.lang) ? payload.lang : cfg.activeLang || 'ja';
    const profile = cfg.langProfiles[lang] || cfg.langProfiles.ja;
    const base = (payload.llmUrl || cfg.llmUrl || 'http://127.0.0.1:8088/v1').replace(/\/+$/, '');
    const model = payload.llmModel || cfg.llmModel || 'local-model';
    const apiKey = payload.llmApiKey || cfg.llmApiKey || 'llama';
    const persona = (payload.systemPrompt || profile.systemPrompt || '').trim();
    const suffix = JSON_FORMAT_SUFFIX[lang] || JSON_FORMAT_SUFFIX.ja;

    // Ultra-low-token long-term memory injection (~0-200 tokens max, zero extra API calls)
    const mem = loadMemory();
    let memBlock = '';
    if (cfg.longTermMemoryEnabled) {
      const affText = getAffectionLevelText(mem.affection, lang);
      const factLines = mem.facts.length > 0 ? mem.facts.map((f) => f.text).join(' / ') : '';
      if (lang === 'ja') {
        memBlock = `\n[${affText}]${factLines ? ` 記憶: ${factLines}` : ''}\n※重要な好みや事実を新たに知った時だけJSONに任意で "memory":"12字以内のメモ" を追加（普段は空文字）。`;
      } else if (lang === 'zh') {
        memBlock = `\n[${affText}]${factLines ? ` 記憶: ${factLines}` : ''}\n※僅在得知重要個人資訊時於JSON附帶 "memory":"12字內筆記"（平時留空）。`;
      } else {
        memBlock = `\n[${affText}]${factLines ? ` Memory: ${factLines}` : ''}\nOnly if you learn an important personal fact, add optional "memory":"short note" in JSON.`;
      }
    }

    const systemPrompt = `${persona}${memBlock}${persona.includes('"expression"') ? '' : suffix}`;
    const history = Array.isArray(payload.history) ? payload.history.slice(-10) : [];

    const messages = [
      ...(systemPrompt ? [{ role: 'system', content: systemPrompt }] : []),
      ...history,
      { role: 'user', content: payload.userText }
    ];

    const cloud = isCloudLlmUrl(base);
    if (cloud && (!apiKey || apiKey === 'llama' || apiKey === 'ollama')) {
      return { ok: false, error: 'クラウドAPIの API Key が未設定です。設定パネルに入力してください。' };
    }

    const reqBody = cloud
      ? {
          model,
          messages,
          temperature: 0.5,
          max_tokens: 256,
          stream: false
        }
      : {
          model,
          messages,
          temperature: 0.4,
          top_p: 0.85,
          top_k: 20,
          repeat_penalty: 1.05,
          max_tokens: 256,
          chat_template_kwargs: { enable_thinking: false },
          stream: false
        };

    try {
      const res = await fetch(`${base}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`
        },
        body: JSON.stringify(reqBody)
      });

      if (!res.ok) {
        const errText = await res.text();
        return { ok: false, error: `LLM HTTP ${res.status}: ${errText}` };
      }

      const data = await res.json();
      const raw = (data?.choices?.[0]?.message?.content || '').replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
      if (!raw) {
        return { ok: false, error: 'LLM から空の応答が返されました' };
      }

      let speech = raw;
      let subtitle = '';
      let expression = 'smile';
      let motion = 'nod';
      let memoryAdded = '';
      const jsonMatch = raw.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        try {
          const parsed = JSON.parse(jsonMatch[0]);
          const mainText = parsed.speech || parsed.ja || parsed.zh || parsed.en || parsed.reply;
          if (typeof mainText === 'string' && mainText.trim()) speech = mainText.trim();
          if (typeof parsed.subtitle === 'string') subtitle = parsed.subtitle.trim();
          if (typeof parsed.expression === 'string') expression = parsed.expression.trim();
          if (typeof parsed.motion === 'string') motion = parsed.motion.trim();
          if (cfg.longTermMemoryEnabled && typeof parsed.memory === 'string' && parsed.memory.trim()) {
            memoryAdded = parsed.memory.trim().slice(0, 40);
            addMemoryFact(memoryAdded);
          }
        } catch {
          // fallback to raw text
        }
      }

      // Gently increment affection on each conversation turn
      const updatedMem = loadMemory();
      updatedMem.affection = Math.min(100, updatedMem.affection + 1);
      saveMemory(updatedMem);

      return { ok: true, speech, subtitle, expression, motion, memoryAdded, affection: updatedMem.affection, raw };
    } catch (err) {
      return {
        ok: false,
        error: cloud
          ? `クラウドLLM (${base}) に接続できません。URL・API Key・ネットワークを確認してください。(${err.message})`
          : `ローカルLLM (${base}) に接続できません。LLM起動ボタンを押してください。(${err.message})`
      };
    }
  });

  ipcMain.handle('history-list', () => loadHistory());

  ipcMain.handle('history-add', (_event, entry) => {
    const list = loadHistory();
    list.unshift(entry);
    // Clean up audio of pruned entries beyond 300
    if (list.length > 300) {
      for (const old of list.slice(300)) {
        removeCachedAudio(old.audioFile);
      }
    }
    return saveHistory(list);
  });

  ipcMain.handle('history-delete', (_event, id) => {
    const list = loadHistory();
    const target = list.find((item) => item.id === id);
    if (target) removeCachedAudio(target.audioFile);
    return saveHistory(list.filter((item) => item.id !== id));
  });

  ipcMain.handle('history-clear', () => {
    const list = loadHistory();
    for (const item of list) removeCachedAudio(item.audioFile);
    return saveHistory([]);
  });

  ipcMain.handle('audio-cache-save', (_event, id, audioBase64) => {
    try {
      if (!fs.existsSync(AUDIO_CACHE_DIR)) {
        fs.mkdirSync(AUDIO_CACHE_DIR, { recursive: true });
      }
      const safeId = String(id).replace(/[^a-zA-Z0-9_-]/g, '');
      const fileName = `${safeId}.wav`;
      const fullPath = path.join(AUDIO_CACHE_DIR, fileName);
      fs.writeFileSync(fullPath, Buffer.from(audioBase64, 'base64'));

      const list = loadHistory();
      const idx = list.findIndex((item) => item.id === id);
      if (idx >= 0) {
        list[idx].audioFile = fileName;
        saveHistory(list);
      }
      cleanupAudioCache(false);
      return { ok: true, audioFile: fileName };
    } catch (err) {
      console.error('Failed to save audio cache:', err);
      return { ok: false };
    }
  });

  ipcMain.handle('audio-cache-read', (_event, audioFile) => {
    try {
      const safeName = path.basename(String(audioFile || ''));
      const fullPath = path.join(AUDIO_CACHE_DIR, safeName);
      if (!safeName || !fs.existsSync(fullPath)) return { ok: false };
      const buf = fs.readFileSync(fullPath);
      return { ok: true, audioBase64: buf.toString('base64') };
    } catch {
      return { ok: false };
    }
  });

  ipcMain.handle('audio-cache-stats', () => {
    const { count, totalMB } = getAudioCacheStats();
    return { count, totalMB };
  });

  ipcMain.handle('audio-cache-cleanup', (_event, clearAll) => {
    return cleanupAudioCache(Boolean(clearAll));
  });

  ipcMain.on('farewell-done', () => {
    if (farewellTimer) clearTimeout(farewellTimer);
    forceQuit = true;
    app.quit();
  });

  ipcMain.handle('tts-start', () => launchGptSovitsApi());

  ipcMain.handle('tts-health', async (_event, ttsUrl) => {
    const base = (ttsUrl || 'http://127.0.0.1:9880').replace(/\/+$/, '');
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 1800);
      const res = await fetch(`${base}/openapi.json`, { signal: controller.signal });
      clearTimeout(timer);
      return { online: res.ok };
    } catch {
      return { online: false };
    }
  });

  ipcMain.handle('tts-speak', async (_event, payload) => {
    const cfg = loadConfig();
    const activeLang = ['ja', 'zh', 'en'].includes(payload.textLang) ? payload.textLang : cfg.activeLang || 'ja';
    const profile = cfg.langProfiles[activeLang] || cfg.langProfiles.ja;
    const base = (payload.ttsUrl || cfg.ttsUrl || 'http://127.0.0.1:9880').replace(/\/+$/, '');
    const body = {
      text: payload.text,
      text_lang: payload.textLang || profile.textLang || 'ja',
      ref_audio_path: payload.refAudioPath || profile.refAudioPath || '',
      prompt_text: payload.promptText ?? profile.promptText ?? '',
      prompt_lang: payload.promptLang || profile.promptLang || activeLang,
      text_split_method: 'cut5',
      batch_size: 1,
      media_type: 'wav',
      streaming_mode: false,
      speed_factor: Number(payload.speedFactor || cfg.speedFactor || 1.0)
    };

    if (!body.ref_audio_path) {
      return { ok: false, error: '参照音声 (ref_audio_path) が未設定です。設定パネルから選択してください。' };
    }

    try {
      const res = await fetch(`${base}/tts`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });

      if (!res.ok) {
        const errText = await res.text();
        return { ok: false, error: `GPT-SoVITS HTTP ${res.status}: ${errText}` };
      }

      const arrayBuffer = await res.arrayBuffer();
      const base64 = Buffer.from(arrayBuffer).toString('base64');
      return { ok: true, audioBase64: base64, mimeType: 'audio/wav' };
    } catch (err) {
      return {
        ok: false,
        error: `GPT-SoVITS API (${base}) に接続できません。api_v2.py を起動してください。(${err.message})`
      };
    }
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
});

app.on('before-quit', () => {
  if (ollamaChild) {
    stopLocalLlm();
  }
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
