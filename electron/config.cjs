const path = require('path');
const fs = require('fs');
const { DEFAULT_APP_ICON, resolveAppIconId } = require('./app-icons.cjs');
const APP_ROOT = path.resolve(__dirname, '..');
const CONFIG_PATH = path.join(APP_ROOT, 'pet-config.json');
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

const languages = ['zh','ja','en','ko'];
const DEFAULT_LANG_PROFILES = {
  ko: {
    textLang:'ko', promptLang:'ko', activeVoiceId:'ko-default',
    voices:[{id:'ko-default',name:'한국어',refAudioPath:'',promptText:''}],
    refAudioPath:'', promptText:'',
    systemPrompt:'너는 명조의 에이메스야. 밝고 장난기 많고 다정한 말투로 한국어 한두 문장으로 대답해. 지문과 이모티콘은 쓰지 마.'
  },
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

const DEFAULT_TTS_PROFILES = [
  {
    id: 'gpt-sovits',
    name: 'GPT-SoVITS',
    dir: '',
    url: 'http://127.0.0.1:9880',
    launchScript: ''
  },
  {
    id: 'irodori-tts',
    name: 'Irodori-TTS',
    dir: '',
    url: 'http://127.0.0.1:9881',
    launchScript: ''
  }
];

const RENDER_STYLES = ['enhanced', 'cel', 'classic'];

const DEFAULT_LIGHTING = {
  brightness: 1.04,
  warmth: 0.06,
  rim: 0.95,
  contrast: 1.08,
  saturation: 1.14,
  skinSoft: 0.52,
  specular: 1.05,
  lightAngle: 28,
  renderStyle: 'enhanced'
};

const DEFAULT_CONFIG = {
  pmxPath: DEFAULT_OUTFITS[0].pmxPath,
  activeOutfitId: 'uniform',
  outfits: DEFAULT_OUTFITS,
  vmdDir: path.join(APP_ROOT, 'motions'),
  vmdVolume: 0.85,
  autoBehavior: true,
  reminderMinutes: 60,
  longTermMemoryEnabled: true,
  lighting: DEFAULT_LIGHTING,
  audioCacheMaxDays: 7,
  audioCacheMaxMB: 200,
  gptSovitsDir: '',
  ttsUrl: 'http://127.0.0.1:9880',
  activeTtsId: 'gpt-sovits',
  ttsProfiles: DEFAULT_TTS_PROFILES,
  uiLang: 'ja',
  appIcon: DEFAULT_APP_ICON,
  activeLang: 'ja',
  langProfiles: DEFAULT_LANG_PROFILES,
  speedFactor: 1.0,
  ttsVolume: 1.0,
  activeLlmId: 'gemini',
  llmProfiles: DEFAULT_LLM_PROFILES,
  llmUrl: DEFAULT_LLM_PROFILES[0].url,
  llmModel: DEFAULT_LLM_PROFILES[0].model,
  llmApiKey: '',
  viewMode: 'full',
  targetFps: 60,
  alwaysOnTop: true,
  windowWidth: 420,
  windowHeight: 620
};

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

const modelFolders = new Map([['uniform','uniform'], ['battle','combat'], ['child','childhood']]);

function isFile(file) {
  try { return !!file && fs.statSync(file).isFile(); }
  catch { return false; }
}

function findModel(folder, descend = true) {
  let entries;
  try { entries = fs.readdirSync(folder, {withFileTypes:true}); }
  catch { return ''; }
  entries.sort((a,b) => a.name.localeCompare(b.name, 'en'));
  const file = entries.find(entry => entry.isFile() && /[.]pmx$/i.test(entry.name));
  if (file) return path.join(folder, file.name);
  if (descend) {
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const match = findModel(path.join(folder, entry.name), false);
      if (match) return match;
    }
  }
  return '';
}

function normalizeConfig(raw, modelRoot = path.join(APP_ROOT, 'models')) {
  const merged = { ...DEFAULT_CONFIG, ...(raw || {}) };
  const zhScript = merged.zhScript === 'zh-Hant' ? 'zh-Hant' : 'zh-Hans';
  const activeLang = languages.includes(merged.activeLang) ? merged.activeLang : 'ja';
  const rawProfiles = (raw && raw.langProfiles) || {};
  const langProfiles = Object.fromEntries(languages.map(lang =>
    [lang, normalizeLangProfile(lang, rawProfiles[lang], DEFAULT_LANG_PROFILES[lang])]
  ));
  const legacy = DEFAULT_LANG_PROFILES.zh.systemPrompt;
  const traditional = '你是《鳴潮》中的愛彌斯，拉海洛星炬學院的隧者適格者，也是網路歌手飛行雪絨。你以電子幽靈的身分陪伴使用者。用第一人稱「我」，稱呼使用者為「你」。語氣明快、親切，喜歡開玩笑。用一到兩句自然簡短的中文口語回覆，不加動作描寫或顏文字。';
  const simplified = '你是《鸣潮》中的爱弥斯，拉海洛星炬学院的隧者适格者，也是网络歌手飞行雪绒。你以电子幽灵的身份陪伴用户。用第一人称“我”，称呼用户为“你”。语气明快、亲切，喜欢开玩笑。用一到两句自然简短的中文口语回复，不加动作描写或颜文字。';
  if ([legacy, traditional, simplified].includes(langProfiles.zh.systemPrompt)) {
    langProfiles.zh.systemPrompt = zhScript === 'zh-Hant' ? traditional : simplified;
  }

  const normalizeLighting = (src) => {
    const rawParts = src?.parts && typeof src.parts === 'object' ? src.parts : {};
    const parts = {};
    for (const partId of ['face', 'eye', 'skin', 'hair', 'cloth', 'accent']) {
      const p = rawParts[partId];
      if (p && typeof p === 'object') {
        parts[partId] = {
          brightness: Number(p.brightness ?? 1.0),
          saturation: Number(p.saturation ?? 1.0),
          rim: Number(p.rim ?? 1.0),
          specular: Number(p.specular ?? 1.0),
          glow: Number(p.glow ?? 1.0)
        };
      }
    }
    return {
      brightness: Number(src?.brightness ?? DEFAULT_LIGHTING.brightness),
      warmth: Number(src?.warmth ?? DEFAULT_LIGHTING.warmth),
      rim: Number(src?.rim ?? DEFAULT_LIGHTING.rim),
      contrast: Number(src?.contrast ?? DEFAULT_LIGHTING.contrast),
      saturation: Number(src?.saturation ?? DEFAULT_LIGHTING.saturation),
      skinSoft: Number(src?.skinSoft ?? DEFAULT_LIGHTING.skinSoft),
      specular: Number(src?.specular ?? DEFAULT_LIGHTING.specular),
      lightAngle: Number(src?.lightAngle ?? DEFAULT_LIGHTING.lightAngle),
      renderStyle: RENDER_STYLES.includes(src?.renderStyle) ? src.renderStyle : DEFAULT_LIGHTING.renderStyle,
      ...(Object.keys(parts).length > 0 ? { parts } : {})
    };
  };

  const outfits = Array.isArray(raw && raw.outfits) && raw.outfits.length > 0
    ? raw.outfits.map((o, idx) => ({
        id: o.id || `outfit-${idx + 1}`,
        name: o.name || `衣装 ${idx + 1}`,
        pmxPath: o.pmxPath || '',
        ...(o.lighting && typeof o.lighting === 'object' ? { lighting: normalizeLighting(o.lighting) } : {})
      }))
    : DEFAULT_OUTFITS.map((o) => ({ ...o, pmxPath: o.id === merged.activeOutfitId ? merged.pmxPath : '' }));

  const activeOutfit = outfits.find((o) => o.id === merged.activeOutfitId) || outfits[0];

  const validTop = isFile(merged.pmxPath);
  for (const outfit of outfits) {
    const folder = modelFolders.get(outfit.id);
    if (!folder || isFile(outfit.pmxPath)) continue;
    const found = findModel(path.join(modelRoot, folder));
    if (found) outfit.pmxPath = found;
    else if (outfit === activeOutfit && validTop) outfit.pmxPath = merged.pmxPath;
  }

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

  const legacyDir = typeof merged.gptSovitsDir === 'string' ? merged.gptSovitsDir.trim() : '';
  const legacyUrl = typeof merged.ttsUrl === 'string' && merged.ttsUrl.trim() ? merged.ttsUrl.trim() : 'http://127.0.0.1:9880';
  let ttsProfiles = Array.isArray(raw && raw.ttsProfiles) && raw.ttsProfiles.length > 0
    ? raw.ttsProfiles.map((p, idx) => ({
        id: (p && typeof p.id === 'string' && p.id) ? p.id : `tts-${idx + 1}`,
        name: (p && typeof p.name === 'string' && p.name.trim()) ? p.name.trim() : `TTS ${idx + 1}`,
        dir: (p && typeof p.dir === 'string') ? p.dir.trim() : '',
        url: (p && typeof p.url === 'string' && p.url.trim()) ? p.url.trim() : 'http://127.0.0.1:9880',
        launchScript: (p && typeof p.launchScript === 'string') ? p.launchScript.trim() : ''
      }))
    : DEFAULT_TTS_PROFILES.map((p) => ({ ...p }));

  let activeTtsId = merged.activeTtsId;
  if (raw && !Array.isArray(raw.ttsProfiles) && (raw.gptSovitsDir || raw.ttsUrl)) {
    const isIrodori = legacyUrl.includes(':9881') || /irodori/i.test(legacyDir);
    const targetId = isIrodori ? 'irodori-tts' : 'gpt-sovits';
    activeTtsId = targetId;
    const idx = ttsProfiles.findIndex((p) => p.id === targetId);
    if (idx >= 0) {
      ttsProfiles[idx] = {
        ...ttsProfiles[idx],
        dir: legacyDir || ttsProfiles[idx].dir,
        url: legacyUrl || ttsProfiles[idx].url
      };
    }
  }
  const activeTts = ttsProfiles.find((p) => p.id === activeTtsId) || ttsProfiles[0];

  const lighting = normalizeLighting(merged.lighting);
  const customLookPresets = Array.isArray(merged.customLookPresets)
    ? merged.customLookPresets
        .filter((p) => p && typeof p === 'object' && p.lighting && typeof p.lighting === 'object')
        .map((p, idx) => ({
          id: typeof p.id === 'string' && p.id ? p.id : `look-${idx + 1}`,
          name: typeof p.name === 'string' && p.name.trim() ? p.name.trim() : `Preset ${idx + 1}`,
          lighting: normalizeLighting(p.lighting)
        }))
    : [];

  return {
    pmxPath: validTop ? merged.pmxPath : activeOutfit.pmxPath || merged.pmxPath,
    activeOutfitId: activeOutfit.id,
    outfits,
    vmdDir: merged.vmdDir || path.join(APP_ROOT, 'motions'),
    vmdVolume: typeof merged.vmdVolume === 'number' ? Math.max(0, Math.min(1, merged.vmdVolume)) : 0.85,
    autoBehavior: merged.autoBehavior !== false,
    reminderMinutes: typeof merged.reminderMinutes === 'number' ? merged.reminderMinutes : 60,
    longTermMemoryEnabled: merged.longTermMemoryEnabled !== false,
    lighting,
    customLookPresets,
    audioCacheMaxDays: typeof merged.audioCacheMaxDays === 'number' ? merged.audioCacheMaxDays : 7,
    audioCacheMaxMB: typeof merged.audioCacheMaxMB === 'number' ? merged.audioCacheMaxMB : 200,
    gptSovitsDir: activeTts.dir,
    ttsUrl: activeTts.url,
    activeTtsId: activeTts.id,
    ttsProfiles,
    gameMode: merged.gameMode === true,
    petHidden: merged.petHidden === true,
    theme: merged.theme === 'cosmos' ? 'cosmos' : 'snow',
    appIcon: resolveAppIconId(merged.appIcon),
    uiLang: languages.includes(merged.uiLang) ? merged.uiLang : 'ja',
    zhScript,
    activeLang,
    langProfiles,
    speedFactor: merged.speedFactor,
    ttsVolume: typeof merged.ttsVolume === 'number' ? Math.max(0, Math.min(1, merged.ttsVolume)) : 1.0,
    activeLlmId: activeLlm.id,
    llmProfiles,
    llmUrl: activeLlm.url || merged.llmUrl,
    llmModel: activeLlm.model || merged.llmModel,
    llmApiKey: activeLlm.apiKey ?? merged.llmApiKey,
    viewMode: merged.viewMode,
    targetFps: merged.targetFps === 30 || merged.targetFps === 120 ? merged.targetFps : 60,
    alwaysOnTop: merged.alwaysOnTop,
    ...(Number.isFinite(merged.controlX) && Number.isFinite(merged.controlY)
      ? {controlX: merged.controlX, controlY: merged.controlY} : {}),
    windowWidth: merged.windowWidth,
    windowHeight: merged.windowHeight,
    ...(typeof merged.windowX === 'number' ? { windowX: merged.windowX } : {}),
    ...(typeof merged.windowY === 'number' ? { windowY: merged.windowY } : {})
  };
}

function createStore(file = CONFIG_PATH) {
  const normalize = raw => normalizeConfig(raw, path.join(path.dirname(file), 'models'));
  function read() {
    if (!fs.existsSync(file)) return {};
    const raw = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
    if (!raw || typeof raw !== 'object' || Array.isArray(raw) ||
        ('outfits' in raw && (!Array.isArray(raw.outfits) || !raw.outfits.length ||
         raw.outfits.some(o => !o || typeof o.pmxPath !== 'string'))) ||
        ('pmxPath' in raw && typeof raw.pmxPath !== 'string') ||
        ['langProfiles','lighting'].some(k => k in raw && (!raw[k] || typeof raw[k] !== 'object' || Array.isArray(raw[k]))) ||
        ('llmProfiles' in raw && !Array.isArray(raw.llmProfiles))) {
      throw new Error('Invalid configuration');
    }
    return raw;
  }

  function loadConfig() {
    try { return normalize(read()); }
    catch (err) {
      console.error('Cannot read config', err);
      return { ...normalize({}), readOnly: true };
    }
  }

  function saveConfig(patch) {
    // A strict read is mandatory even after an earlier successful load.
    const raw = read();
    const current = normalize(raw);
    const profiles = { ...current.langProfiles };
    for (const lang of languages) {
      Object.assign(profiles[lang], patch.langProfiles?.[lang]);
    }
    // Explicit outfit changes select the new model, not the previous top-level path.
    const nextId = patch.activeOutfitId ?? current.activeOutfitId;
    const selection = nextId !== current.activeOutfitId ||
      (patch.outfits && patch.outfits.find(o => o.id === nextId)?.pmxPath !==
        current.outfits.find(o => o.id === nextId)?.pmxPath);
    const nextTtsProfiles = Array.isArray(patch.ttsProfiles) && patch.ttsProfiles.length > 0
      ? patch.ttsProfiles
      : ( ('gptSovitsDir' in patch || 'ttsUrl' in patch)
          ? current.ttsProfiles.map((p) => p.id === (patch.activeTtsId || current.activeTtsId)
              ? {
                  ...p,
                  ...('gptSovitsDir' in patch ? { dir: String(patch.gptSovitsDir || '').trim() } : {}),
                  ...('ttsUrl' in patch && patch.ttsUrl ? { url: String(patch.ttsUrl).trim() } : {})
                }
              : p)
          : current.ttsProfiles );
    const result = normalize({
      ...current, ...(selection ? {pmxPath:''} : {}), ...patch, langProfiles: profiles,
      ttsProfiles: nextTtsProfiles,
      lighting: { ...current.lighting, ...patch.lighting }
    });
    const data = { ...raw, ...result };
    if (!patch.langProfiles && !patch.zhScript && raw.langProfiles) data.langProfiles = raw.langProfiles;
    if (!patch.llmProfiles && raw.llmProfiles) data.llmProfiles = raw.llmProfiles;
    if (!patch.ttsProfiles && !('gptSovitsDir' in patch) && !('ttsUrl' in patch) && !('activeTtsId' in patch) && raw.ttsProfiles) data.ttsProfiles = raw.ttsProfiles;
    if (!('outfits' in patch)) data.outfits = raw.outfits ?? result.outfits;
    if (!selection && !('pmxPath' in patch)) {
      for (const key of ['pmxPath','activeOutfitId']) {
        if (key in raw) data[key] = raw[key];
      }
    }
    const temp = file + '.' + process.pid + '.tmp';
    if (fs.existsSync(file) && !fs.existsSync(file + '.bak')) {
      fs.copyFileSync(file, file + '.bak', fs.constants.COPYFILE_EXCL);
    }
    try {
      fs.writeFileSync(temp, JSON.stringify(data, null, 2), {encoding:'utf8', flush:true});
      JSON.parse(fs.readFileSync(temp,'utf8'));
      fs.renameSync(temp, file);
    } finally {
      if (fs.existsSync(temp)) fs.unlinkSync(temp);
    }
    return result;
  }
  return {loadConfig, saveConfig};
}

module.exports = { ...createStore(), createStore, normalizeConfig, languages };
