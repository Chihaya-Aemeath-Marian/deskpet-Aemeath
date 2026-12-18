import {bindQuickLanguage, bindSpeed, previewVoice} from './ui/voice';
import './styles.css';
import { initControlDrag } from './ui/dock';
import { TtsPlayer } from './pet/TtsClient';
import { SystemAudioBeatDetector } from './pet/SystemAudioBeat';
import type {
  AppIconEntry,
  ChatMessage,
  CustomLookPreset,
  ExpressionId,
  HistoryEntry,
  LanguageCode,
  LightingConfig,
  MaterialPartId,
  MemoryState,
  MotionId,
  PartAdjust,
  PetConfig,
  RenderStyleId,
  ViewMode,
  VmdFileEntry
} from './types';

import { languages as LANG_META, localize, t, type Key } from './i18n';
import { lines } from './content/reactions';
import { configStore } from './state/config-store';
import { ExpressionStateController } from './state/expression-state';
import { shell } from './ui/shell';
import { controlsFor } from './ui/viewport';
import { initPanels } from './ui/panels';
import { settingsTabs } from './ui/settings';

import { toast } from './ui/toast';
import { outfitButtons } from './ui/outfits';
import { hitTesting } from './ui/hit-test';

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

const EXPRESSIONS: Array<{ id: ExpressionId; label: Key }> = [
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

const MOTIONS: Array<{ id: Exclude<MotionId, 'none'>; label: Key }> = [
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

function affectionLevel(val: number): number {
  return val >= 80 ? 5 : val >= 60 ? 4 : val >= 40 ? 3 : val >= 20 ? 2 : 1;
}

async function bootstrap() {
  const api = window.petAPI;
  document.getElementById('pet-canvas')!.remove();
  document.getElementById('speech-bubble')!.remove();
  const uiRoot = document.getElementById('ui-root') as HTMLDivElement;

  let vmdCount = 0;
  let beatActive = false;
  let ttsActive = false;
  let farewellRunning = false;
  let controlBgKeepAlive = false;
  let stageActive = true;
  let controlPanelVisible = true;
  const syncControlBgKeepAlive = () => {
    const keepAlive = farewellRunning || (stageActive && (beatActive || ttsActive));
    if (keepAlive === controlBgKeepAlive) return;
    controlBgKeepAlive = keepAlive;
    api.setBackgroundKeepAlive?.(keepAlive);
  };

  let syncExprButtonState = () => {};
  const exprCtrl = new ExpressionStateController(({ expression: nextExpr, restoreBase, ttlMs }) => {
    api.stage({
      type: 'setExpression',
      args: restoreBase && ttlMs ? [nextExpr, restoreBase, ttlMs] : [nextExpr]
    });
    syncExprButtonState();
  });
  let finishLoad: ((error?:string)=>void) | undefined;
  let bubbleUntil = 0;
  let bubbleSeq = 0;
  let bubbleHideTimer = 0;
  function showBubble(text:string,duration=4000) {
    clearTimeout(bubbleHideTimer);
    bubbleSeq++;
    bubbleUntil = duration > 0 ? Date.now()+duration : Date.now()+60000;
    api.stage({type:'bubble',text,duration});
    return bubbleSeq;
  }
  function releaseBubble(seq: number, delayMs = 1400) {
    clearTimeout(bubbleHideTimer);
    bubbleUntil = Date.now() + delayMs;
    bubbleHideTimer = window.setTimeout(() => {
      if (bubbleSeq !== seq) return;
      bubbleUntil = 0;
      api.stage({type:'bubble',text:'',duration:0});
    }, delayMs);
  }
  const ttsPlayer = new TtsPlayer(
    (frame) => api.stage({type:'setLipSync',args:[frame]}),
    (active) => {
      ttsActive = active;
      syncControlBgKeepAlive();
    }
  );
  const config: PetConfig = await window.petAPI.loadConfig();
  let memoryState: MemoryState = await window.petAPI.memoryLoad();

  const calcReadingDurationMs = (text: string, lang: LanguageCode = config.activeLang || 'ja'): number => {
    const clean = (text || '').replace(/\s+/g, ' ').trim();
    const len = clean.length;
    if (len === 0) return 3000;
    const ms = lang === 'en' ? 2400 + len * 85 : 2200 + len * 210;
    return Math.max(3500, Math.min(22000, Math.round(ms)));
  };

  const save = configStore(config);

  uiRoot.innerHTML = shell;
  document.documentElement.dataset.theme = config.theme;
  localize(config.uiLang);
  const {currentPage, openVoice} = settingsTabs();
  const recheck = hitTesting();
  const controls = controlsFor(config,save);
  initControlDrag(api.redock);
  initPanels(recheck, () => void save({gameMode:!config.gameMode}, false), openVoice);
  if (config.readOnly) toast(t('保存失敗'));

  const btnView = document.getElementById('btn-view') as HTMLButtonElement;

  // Talk refs
  const llmDot = document.getElementById('llm-dot') as HTMLSpanElement;
  const llmStatus = document.getElementById('llm-status') as HTMLSpanElement;
  const ttsDot = document.getElementById('tts-dot') as HTMLSpanElement;
  const ttsStatus = document.getElementById('tts-status') as HTMLSpanElement;
  const affectionBadge = document.getElementById('affection-badge') as HTMLSpanElement;
  const langQuick = document.querySelector<HTMLSelectElement>('#lang-quick-select')!;
  const voiceQuickSelect = document.getElementById('voice-quick-select') as HTMLSelectElement;
  const btnModeToggle = document.getElementById('btn-mode-toggle') as HTMLButtonElement;
  const btnToggleLlm = document.getElementById('btn-toggle-llm') as HTMLButtonElement;
  const btnClearChat = document.getElementById('btn-clear-chat') as HTMLButtonElement;
  const btnMic = document.getElementById('btn-mic') as HTMLButtonElement;
  const talkInput = document.getElementById('talk-input') as HTMLInputElement;
  const btnSpeak = document.getElementById('btn-speak') as HTMLButtonElement;

  // Expr & Motion refs
  const exprList = document.getElementById('expr-list') as HTMLDivElement;
  const motionList = document.getElementById('motion-list') as HTMLDivElement;

  const btnAutoBehavior = document.getElementById('btn-auto-behavior') as HTMLButtonElement;
  const btnBeatReact = document.getElementById('btn-beat-react') as HTMLButtonElement;
  const btnVmdRandom = document.getElementById('btn-vmd-random') as HTMLButtonElement;
  const btnVmdStop = document.getElementById('btn-vmd-stop') as HTMLButtonElement;
  const vmdStatus = document.getElementById('vmd-status') as HTMLSpanElement;
  const vmdSelect = document.getElementById('vmd-select') as HTMLSelectElement;
  const btnVmdPlay = document.getElementById('btn-vmd-play') as HTMLButtonElement;
  const btnVmdRefresh = document.getElementById('btn-vmd-refresh') as HTMLButtonElement;
  const vmdVolumeSlider = document.getElementById('vmd-volume') as HTMLInputElement;
  const vmdVolumeVal = document.getElementById('vmd-volume-val') as HTMLSpanElement;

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
  const cfgLightContrast = document.getElementById('cfg-light-contrast') as HTMLInputElement;
  const cfgLightContrastVal = document.getElementById('cfg-light-contrast-val') as HTMLSpanElement;
  const cfgLightSat = document.getElementById('cfg-light-sat') as HTMLInputElement;
  const cfgLightSatVal = document.getElementById('cfg-light-sat-val') as HTMLSpanElement;
  const cfgLightSkin = document.getElementById('cfg-light-skin') as HTMLInputElement;
  const cfgLightSkinVal = document.getElementById('cfg-light-skin-val') as HTMLSpanElement;
  const cfgLightSpec = document.getElementById('cfg-light-spec') as HTMLInputElement;
  const cfgLightSpecVal = document.getElementById('cfg-light-spec-val') as HTMLSpanElement;
  const cfgLightAngle = document.getElementById('cfg-light-angle') as HTMLInputElement;
  const cfgLightAngleVal = document.getElementById('cfg-light-angle-val') as HTMLSpanElement;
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
  const cfgTtsSelect = document.getElementById('cfg-tts-select') as HTMLSelectElement;
  const btnTtsAdd = document.getElementById('btn-tts-add') as HTMLButtonElement;
  const btnTtsDel = document.getElementById('btn-tts-del') as HTMLButtonElement;
  const cfgTtsName = document.getElementById('cfg-tts-name') as HTMLInputElement;
  const cfgTtsScript = document.getElementById('cfg-tts-script') as HTMLInputElement;
  const cfgDir = document.querySelector<HTMLInputElement>('#cfg-gpt-sovits-dir')!;
  const cfgSpeed = document.querySelector<HTMLInputElement>('#cfg-speed')!;
  bindSpeed(cfgSpeed, document.querySelector<HTMLOutputElement>('#cfg-speed-val')!, config,
    speedFactor => save({speedFactor}, false));
  const cfgTtsVolume = document.querySelector<HTMLInputElement>('#cfg-tts-volume')!;
  const cfgTtsVolumeVal = document.querySelector<HTMLOutputElement>('#cfg-tts-volume-val')!;
  const talkTtsVolume = document.querySelector<HTMLInputElement>('#talk-tts-volume')!;
  const talkTtsVolumeVal = document.querySelector<HTMLOutputElement>('#talk-tts-volume-val')!;
  const initTtsVol = typeof config.ttsVolume === 'number' ? Math.max(0, Math.min(1, config.ttsVolume)) : 1;
  const syncTtsVolumeUi = (val: number) => {
    const pct = `${Math.round(val * 100)}%`;
    cfgTtsVolume.value = String(val);
    cfgTtsVolumeVal.value = pct;
    talkTtsVolume.value = String(val);
    talkTtsVolumeVal.value = pct;
  };
  ttsPlayer.setVolume(initTtsVol);
  syncTtsVolumeUi(initTtsVol);
  let ttsVolTimer: ReturnType<typeof setTimeout>;
  const onTtsVolumeInput = (raw: string) => {
    const val = Math.max(0, Math.min(1, Number(raw)));
    syncTtsVolumeUi(val);
    ttsPlayer.setVolume(val);
    clearTimeout(ttsVolTimer);
    ttsVolTimer = setTimeout(() => { void save({ ttsVolume: val }, false); }, 300);
  };
  cfgTtsVolume.oninput = () => onTtsVolumeInput(cfgTtsVolume.value);
  talkTtsVolume.oninput = () => onTtsVolumeInput(talkTtsVolume.value);
  const cfgUrl = document.getElementById('cfg-url') as HTMLInputElement;
  const cfgReminder = document.getElementById('cfg-reminder') as HTMLSelectElement;
  const cfgCacheDays = document.getElementById('cfg-cache-days') as HTMLSelectElement;
  const cfgCacheMb = document.getElementById('cfg-cache-mb') as HTMLInputElement;
  const btnPickPmx = document.getElementById('btn-pick-pmx') as HTMLButtonElement;
  const btnPickVmd = document.getElementById('btn-pick-vmd') as HTMLButtonElement;
  const btnPickRef = document.getElementById('btn-pick-ref') as HTMLButtonElement;
  const btnSaveCfg = document.getElementById('btn-save-cfg') as HTMLButtonElement;
  const btnReloadModel = document.getElementById('btn-reload-model') as HTMLButtonElement;

  let editingLang: LanguageCode = config.activeLang || 'ja';

  const draftProfiles = structuredClone(config.langProfiles);
  let draftTtsProfiles = structuredClone(
    config.ttsProfiles && config.ttsProfiles.length > 0
      ? config.ttsProfiles
      : [
          { id: 'gpt-sovits', name: 'GPT-SoVITS', dir: config.gptSovitsDir || '', url: config.ttsUrl || 'http://127.0.0.1:9880' },
          { id: 'irodori-tts', name: 'Irodori-TTS', dir: '', url: 'http://127.0.0.1:9881' }
        ]
  );
  let editingTtsId = config.activeTtsId || draftTtsProfiles[0].id;
  const getEditingTts = () => draftTtsProfiles.find((p) => p.id === editingTtsId) || draftTtsProfiles[0];
  const flushEditingTts = () => {
    const cur = getEditingTts();
    if (cur) {
      cur.name = cfgTtsName.value.trim() || cur.name || 'TTS';
      cur.dir = cfgDir.value.trim();
      cur.launchScript = cfgTtsScript.value.trim();
      cur.url = cfgUrl.value.trim() || 'http://127.0.0.1:9880';
    }
  };
  const renderTtsSelect = () => {
    cfgTtsSelect.innerHTML = '';
    for (const p of draftTtsProfiles) {
      cfgTtsSelect.add(new Option(p.name, p.id));
    }
    const cur = getEditingTts();
    editingTtsId = cur.id;
    cfgTtsSelect.value = cur.id;
    cfgTtsName.value = cur.name;
    cfgDir.value = cur.dir || '';
    cfgTtsScript.value = cur.launchScript || '';
    cfgUrl.value = cur.url || 'http://127.0.0.1:9880';
    btnTtsDel.disabled = draftTtsProfiles.length <= 1;
  };
  let draftOutfits = config.outfits.map((o) => ({ ...o }));
  let editingOutfitId = config.activeOutfitId || draftOutfits[0]?.id || 'uniform';
  let draftLlmProfiles = config.llmProfiles.map((p) => ({ ...p }));
  let editingLlmId = config.activeLlmId || draftLlmProfiles[0]?.id || 'gemini';

  // Expression buttons (build once; toggle active class without rebuilding DOM on every touch)
  const exprButtonEls = new Map<ExpressionId, HTMLButtonElement>();
  syncExprButtonState = () => {
    const active = exprCtrl.getActive();
    for (const [id, btn] of exprButtonEls) {
      btn.classList.toggle('active', active === id);
    }
  };
  const renderExprButtons = () => {
    if (exprButtonEls.size === 0) {
      exprList.innerHTML = '';
      for (const item of EXPRESSIONS) {
        const btn = document.createElement('button');
        btn.className = 'btn';
        btn.addEventListener('click', () => {
          exprCtrl.setBase(item.id);
        });
        exprButtonEls.set(item.id, btn);
        exprList.appendChild(btn);
      }
    }
    for (const item of EXPRESSIONS) {
      const btn = exprButtonEls.get(item.id);
      if (btn) btn.textContent = t(item.label);
    }
    syncExprButtonState();
  };
  renderExprButtons();

  // Temporary reaction helper with synchronized cached TTS voice (head pat / face tap / body tap)
  let reactionTtsBusy = false;
  let lastTtsCheckAt = 0;
  let ensureTtsStatus = async (): Promise<boolean> => ttsOnline;

  const speakReactionLine = async (cacheKey: string, text: string, lang: LanguageCode) => {
    if (reactionTtsBusy) return;
    reactionTtsBusy = true;
    try {
      cacheKey += '-' + config.zhScript;
      const fileName = `${cacheKey}.wav`;
      const cached = await window.petAPI.audioCacheRead(fileName);
      if (cached.ok && cached.audioBase64) {
        await ttsPlayer.playBase64(cached.audioBase64);
        return;
      }

      const profile = config.langProfiles[lang] || config.langProfiles.ja;
      if (!profile?.refAudioPath) return;
      if (!(await ensureTtsStatus())) return;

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
    if (exprCtrl.isFarewell()) return;
    const lang: LanguageCode = config.activeLang || 'ja';
    const pool = lines(config,lang).REACTION_LINES[kind];
    const idx = Math.floor(Math.random() * pool.length);
    const line = pool[idx];

    exprCtrl.showTransient(expr, 'touch', durationMs);
    api.stage({type:'playMotion',args:[motion]});
    const readMs = Math.max(durationMs, calcReadingDurationMs(line, lang));
    showBubble(line, readMs);

    const activeVoiceId = (config.langProfiles[lang]?.activeVoiceId || 'default').replace(/[^a-zA-Z0-9_-]/g, '');
    const cacheKey = `react-${lang}-${activeVoiceId}-${kind}-${idx}`;
    speakReactionLine(cacheKey, line, lang);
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
    btn.dataset.text = m.label;
    btn.textContent = t(m.label);
    btn.addEventListener('click', () => {
      if (m.id === 'pet') triggerHeadPet();
      else api.stage({type:'playMotion',args:[m.id]});
    });
    motionList.appendChild(btn);
  }

  // Graceful farewell on quit (matches active language & voice)
  window.petAPI.onFarewell(async () => {
    if (farewellRunning) return;
    farewellRunning = true;
    syncControlBgKeepAlive();

    const lang: LanguageCode = config.activeLang || 'ja';
    const profile = config.langProfiles[lang] || config.langProfiles.ja;
    const farewellText = lines(config, lang).FAREWELL_LINES;
    const voiceId = (profile?.activeVoiceId || 'default').replace(/[^a-zA-Z0-9_-]/g, '');
    const cacheId = `farewell-${lang}-${voiceId}-${config.zhScript}`;

    uiRoot.hidden = true;
    exprCtrl.beginFarewell('smile');
    api.stage({type:'playMotion',args:['farewell']});
    showBubble(farewellText, 6000);

    try {
      const cached = await window.petAPI.audioCacheRead(`${cacheId}.wav`);
      if (cached.ok && cached.audioBase64) {
        await ttsPlayer.playBase64(cached.audioBase64);
      } else if (profile && profile.refAudioPath && (await ensureTtsStatus())) {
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

    api.stage({type:'leave'});
    await new Promise((r) => window.setTimeout(r, 700));
    window.petAPI.farewellDone();
  });

  // Autonomous behavior, PC system audio beat detector, and VMD library
  let autoBehaviorOn = config.autoBehavior !== false;
  const syncAutoBtn = () => {
    btnAutoBehavior.textContent = autoBehaviorOn ? t('自律動作 ON') : t('自律動作 OFF');
    btnAutoBehavior.classList.toggle('active', autoBehaviorOn);
    api.stage({type:'setAutoBehavior',args:[autoBehaviorOn]});
  };
  syncAutoBtn();

  btnAutoBehavior.addEventListener('click', async () => {
    autoBehaviorOn = !autoBehaviorOn;
    syncAutoBtn();
    if (!await save({ autoBehavior: autoBehaviorOn })) {
      autoBehaviorOn = config.autoBehavior;
      syncAutoBtn();
    }
  });

  const beatDetector = new SystemAudioBeatDetector(
    (frame) => api.stage({type:'setMusicReaction',args:[frame.beat, frame.energy, frame.beatSide]}),
    (active) => {
      beatActive = active;
      syncControlBgKeepAlive();
      btnBeatReact.textContent = active ? t('音反応 ON') : t('音反応 OFF');
      btnBeatReact.classList.toggle('active', active);
    }
  );

  btnBeatReact.addEventListener('click', async () => {
    if (beatDetector.isRunning()) {
      beatDetector.stop();
      toast(t('音反応 OFF'));
    } else {
      const res = await beatDetector.start();
      if (!res.ok) { console.error(res.error); toast(t('音反応を開始できませんでした')); }
      else toast(t('音反応 ON'));
    }
  });

  let vmdList: VmdFileEntry[] = [];
  const renderVmdSelect = () => {
    const prev = vmdSelect.value;
    vmdSelect.innerHTML = '';
    if (vmdList.length === 0) {
      const opt = document.createElement('option');
      opt.value = '';
      opt.textContent = t('VMD未設定');
      vmdSelect.appendChild(opt);
      vmdSelect.disabled = true;
      btnVmdPlay.disabled = true;
      return;
    }
    vmdSelect.disabled = false;
    btnVmdPlay.disabled = false;
    for (const item of vmdList) {
      const opt = document.createElement('option');
      opt.value = item.path;
      const tags = `${item.propPmxPath && item.propVmdPath ? ' ✦' : ''}${item.audioPath ? ' ♪' : ''}`;
      opt.textContent = `${item.name}${tags}`;
      vmdSelect.appendChild(opt);
    }
    if (prev && vmdList.some((x) => x.path === prev)) {
      vmdSelect.value = prev;
    }
  };

  const refreshVmdLibrary = async (dirPath?: string) => {
    const list = await window.petAPI.listVmdFiles(dirPath || config.vmdDir);
    vmdList = list.slice().sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    vmdCount = vmdList.length;
    api.stage({type:'setVmdLibrary',args:[vmdList]});
    vmdStatus.textContent = `VMD ${vmdCount}`;
    renderVmdSelect();
  };

  btnVmdPlay.addEventListener('click', () => {
    const picked = vmdList.find((x) => x.path === vmdSelect.value);
    if (!picked) {
      toast(t('VMD未設定'));
      return;
    }
    api.stage({type:'playVmd',args:[picked.path, picked.name, 0]});
  });

  btnVmdRefresh.addEventListener('click', async () => {
    await refreshVmdLibrary(config.vmdDir);
    toast(`VMD ${vmdCount}`);
  });

  btnVmdRandom.addEventListener('click', async () => {
    if (vmdCount === 0) {
      toast(t('VMD未設定'));
      return;
    }
    api.stage({type:'playRandomVmd',args:[0]});
  });

  const syncVmdVolumeUi = (vol: number) => {
    const pct = Math.round(Math.max(0, Math.min(1, vol)) * 100);
    vmdVolumeSlider.value = String(pct);
    vmdVolumeVal.textContent = `${pct}%`;
  };
  const initVmdVol = typeof config.vmdVolume === 'number' ? config.vmdVolume : 0.85;
  syncVmdVolumeUi(initVmdVol);
  api.stage({ type: 'setVmdVolume', args: [initVmdVol] });

  vmdVolumeSlider.addEventListener('input', () => {
    const vol = Math.max(0, Math.min(1, Number(vmdVolumeSlider.value) / 100));
    vmdVolumeVal.textContent = `${Math.round(vol * 100)}%`;
    api.stage({ type: 'setVmdVolume', args: [vol] });
  });

  vmdVolumeSlider.addEventListener('change', () => {
    const vol = Math.max(0, Math.min(1, Number(vmdVolumeSlider.value) / 100));
    save({ vmdVolume: vol });
  });

  btnVmdStop.addEventListener('click', () => {
    api.stage({type:'stopVmd',args:[]});
    toast(t('VMD停止'));
  });

  // View mode & window size
  let viewMode: ViewMode = config.viewMode || 'full';
  const syncViewBtn = () => {
    const viewKey = viewMode === 'full' ? '全身' : 'バスト';
    const labelEl = btnView.querySelector('span');
    if (labelEl) {
      labelEl.dataset.text = viewKey;
      labelEl.textContent = t(viewKey);
    }
    btnView.title = t('視点') + ' · ' + t(viewKey);
    btnView.setAttribute('aria-label', btnView.title);
    btnView.classList.toggle('active', viewMode === 'bust');
    api.stage({type:'setViewMode',args:[viewMode]});
  };
  btnView.addEventListener('click', async () => {
    viewMode = viewMode === 'full' ? 'bust' : 'full';
    syncViewBtn();
    if (!await save({ viewMode })) {
      viewMode = config.viewMode;
      syncViewBtn();
    }
  });

  let outfitSwitching = false;

  const saveOutfit = document.querySelector<HTMLButtonElement>('#save-outfit')!;
  let pending = '';
  function renderQuickOutfits() {
    outfitButtons(config, pending, id => {
      const item = config.outfits.find(o => o.id === id);
      if (item) void loadCurrentModel('outfit',item);
    });
  }
  const loadCurrentModel = async (
    mode: 'startup' | 'outfit' | 'silent' = 'silent',
    target = config.outfits.find(o => o.id === config.activeOutfitId),
    edit = false
  ) => {
    if (outfitSwitching) return;
    const path = target?.pmxPath || (mode === 'startup' ? config.pmxPath : '');
    if (!target || !path) { toast(t('モデル読込失敗')); return; }
    const snapshot = edit ? structuredClone(draftOutfits) : undefined;
    let outfitOutRev: number | null = null;
    outfitSwitching = true;
    pending = target.id;
    for (const control of [saveOutfit,btnOutfitAdd,btnOutfitDel,cfgOutfitSelect,cfgOutfitName,btnPickPmx,btnReloadModel]) {
      control.disabled = true;
    }
    renderQuickOutfits();

    const lang: LanguageCode = config.activeLang || 'ja';
    const voiceId = (config.langProfiles[lang]?.activeVoiceId || 'default').replace(/[^a-zA-Z0-9_-]/g, '');

    try {
      if (mode === 'outfit') {
        // Keep the old model on stage while preparing its replacement.
        const outLine = lines(config, lang).OUTFIT_OUT_LINES;
        outfitOutRev = exprCtrl.showTransient('smile', 'outfit', 12000);
        api.stage({type:'playMotion',args:['walk']});
        showBubble(outLine, 2600);
        speakReactionLine(`outfit-out-${lang}-${voiceId}`, outLine, lang);
      }
      await new Promise<void>((resolve,reject)=>{
        finishLoad = error => error ? reject(new Error(error)) : resolve();
        api.stage({type:'load',path});
      });
      if (edit || target.id !== config.activeOutfitId) {
        const ok = await save(edit ? {outfits: snapshot, activeOutfitId: target.id} : {activeOutfitId: target.id});
        if (!ok) throw new Error(t('保存失敗'));
      }
      loadLightingForActiveOutfit();
      syncViewBtn();

      api.stage({type:'commit'});

      if (mode === 'outfit') {
        const inLine = lines(config, lang).OUTFIT_IN_LINES;
        exprCtrl.showTransient('happy', 'outfit', 3600);
        api.stage({type:'playMotion',args:['wave']});
        showBubble(inLine, 3800);
        speakReactionLine(`outfit-in-${lang}-${voiceId}`, inLine, lang);
      } else if (mode === 'startup') {
        const enterLine = lines(config, lang).ENTER_LINES;
        exprCtrl.showTransient('smile', 'startup', 3600);
        api.stage({type:'playMotion',args:['wave']});
        showBubble(enterLine, 3800);
        speakReactionLine(`enter-${lang}-${voiceId}`, enterLine, lang);
      }
    } catch (err) {
      console.error(err);
      api.stage({type:'rollback'});
      if (outfitOutRev !== null) exprCtrl.clearTransient('outfit', outfitOutRev);
      toast(t('モデル読込失敗') + ' · ' + String(err));
    } finally {
      outfitSwitching = false;
      pending = '';
      for (const control of [saveOutfit,btnOutfitAdd,cfgOutfitSelect,cfgOutfitName,btnPickPmx,btnReloadModel]) {
        control.disabled = false;
      }
      btnOutfitDel.disabled = draftOutfits.length <= 1 || editingOutfitId === config.activeOutfitId;
      renderQuickOutfits();
      recheck();
    }
  };

  const getEditingOutfit = () => draftOutfits.find((o) => o.id === editingOutfitId) || draftOutfits[0];

  const flushEditingOutfit = () => {
    const o = getEditingOutfit();
    if (o) {
      o.name = cfgOutfitName.value.trim() || o.name || t('衣装');
      o.pmxPath = cfgPmx.value.trim();
    }
  };

  const renderOutfitSelects = () => {
    renderQuickOutfits();
    cfgOutfitSelect.innerHTML = '';
    for (const o of draftOutfits) {

      cfgOutfitSelect.add(new Option(o.name, o.id));
    }

    const cur = getEditingOutfit();
    cfgOutfitSelect.value = cur.id;
    cfgOutfitName.value = cur.name;
    cfgPmx.value = cur.pmxPath;
    btnOutfitDel.disabled = draftOutfits.length <= 1 || editingOutfitId === config.activeOutfitId;
  };

  saveOutfit.onclick = () => {
    flushEditingOutfit();
    void loadCurrentModel('outfit', structuredClone(getEditingOutfit()), true);
  };

  cfgOutfitSelect.addEventListener('change', () => {
    flushEditingOutfit();
    editingOutfitId = cfgOutfitSelect.value;
    renderOutfitSelects();
  });

  btnOutfitAdd.addEventListener('click', () => {
    flushEditingOutfit();
    const id = `outfit-${Date.now().toString(36)}`;
    draftOutfits.push({ id, name: `${t("衣装")} ${draftOutfits.length + 1}`, pmxPath: '' });
    editingOutfitId = id;
    renderOutfitSelects();
  });

  btnOutfitDel.addEventListener('click', async () => {
    if (draftOutfits.length <= 1 || editingOutfitId === config.activeOutfitId) return;
    draftOutfits = draftOutfits.filter((o) => o.id !== editingOutfitId);
    editingOutfitId = draftOutfits[0].id;
    renderOutfitSelects();
  });

  const lightGlobalBox = document.getElementById('light-global-box') as HTMLDivElement;
  const lightPartBox = document.getElementById('light-part-box') as HTMLDivElement;
  const cfgPartBright = document.getElementById('cfg-part-bright') as HTMLInputElement;
  const cfgPartBrightVal = document.getElementById('cfg-part-bright-val') as HTMLSpanElement;
  const cfgPartSat = document.getElementById('cfg-part-sat') as HTMLInputElement;
  const cfgPartSatVal = document.getElementById('cfg-part-sat-val') as HTMLSpanElement;
  const cfgPartRim = document.getElementById('cfg-part-rim') as HTMLInputElement;
  const cfgPartRimVal = document.getElementById('cfg-part-rim-val') as HTMLSpanElement;
  const cfgPartSpec = document.getElementById('cfg-part-spec') as HTMLInputElement;
  const cfgPartSpecVal = document.getElementById('cfg-part-spec-val') as HTMLSpanElement;
  const cfgPartGlow = document.getElementById('cfg-part-glow') as HTMLInputElement;
  const cfgPartGlowVal = document.getElementById('cfg-part-glow-val') as HTMLSpanElement;
  const cfgDisplay = document.getElementById('cfg-display') as HTMLSelectElement;
  const btnDisplayMove = document.getElementById('btn-display-move') as HTMLButtonElement;
  const btnDisplayRefresh = document.getElementById('btn-display-refresh') as HTMLButtonElement;

  const refreshDisplays = async () => {
    const list = await window.petAPI.listDisplays();
    cfgDisplay.innerHTML = '';
    for (const d of list) {
      const opt = document.createElement('option');
      opt.value = String(d.id);
      const scalePct = Math.round(d.scaleFactor * 100);
      const name = d.label ? `${d.label} · ` : `#${d.index} · `;
      const primaryMark = d.primary ? ' ★' : '';
      opt.textContent = `${name}${d.width}×${d.height} (${scalePct}%)${primaryMark}`;
      cfgDisplay.appendChild(opt);
      if (d.active) cfgDisplay.value = String(d.id);
    }
  };

  btnDisplayMove.onclick = async () => {
    const id = Number(cfgDisplay.value);
    if (!Number.isFinite(id)) return;
    const ok = await window.petAPI.moveToDisplay(id);
    if (ok) await refreshDisplays();
  };

  btnDisplayRefresh.onclick = async () => {
    await refreshDisplays();
  };

  const fpsButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('.fps-preset'));
  const syncFpsButtons = (fps: number) => {
    const active = fps === 30 || fps === 120 ? fps : 60;
    for (const btn of fpsButtons) {
      btn.classList.toggle('active', Number(btn.dataset.fps) === active);
    }
  };
  syncFpsButtons(config.targetFps ?? 60);
  for (const btn of fpsButtons) {
    btn.onclick = async () => {
      const raw = Number(btn.dataset.fps);
      const nextFps: 30 | 60 | 120 = raw === 30 || raw === 120 ? raw : 60;
      const prevFps: 30 | 60 | 120 = config.targetFps === 30 || config.targetFps === 120 ? config.targetFps : 60;
      syncFpsButtons(nextFps);
      api.stage({ type: 'setTargetFps', args: [nextFps] });
      if (!await save({ targetFps: nextFps })) {
        syncFpsButtons(prevFps);
        api.stage({ type: 'setTargetFps', args: [prevFps] });
      }
    };
  }

  const appIconGrid = document.getElementById('app-icon-grid') as HTMLDivElement;
  const appIconCurrent = document.getElementById('app-icon-current') as HTMLSpanElement;
  const appIconThumb = document.getElementById('app-icon-thumb') as HTMLImageElement;
  const btnAppIconToggle = document.getElementById('btn-app-icon-toggle') as HTMLButtonElement;
  let appIconList: AppIconEntry[] = [];
  let appIconRendered = false;

  const syncAppIconSelection = (activeId: string) => {
    const matched = appIconList.find((item) => item.id === activeId) || appIconList[0];
    if (matched) {
      appIconCurrent.textContent = `${matched.code} / ${String(appIconList.length).padStart(2, '0')}`;
      if (appIconThumb) {
        appIconThumb.src = matched.previewUrl;
        appIconThumb.alt = matched.name;
      }
    }
    appIconGrid.querySelectorAll<HTMLButtonElement>('.app-icon-tile').forEach((tile) => {
      const selected = tile.dataset.iconId === (matched?.id ?? activeId);
      tile.classList.toggle('active', selected);
      tile.setAttribute('aria-checked', String(selected));
    });
  };

  const renderAppIconGrid = () => {
    if (appIconRendered || !appIconGrid || appIconList.length === 0) return;
    appIconRendered = true;
    appIconGrid.innerHTML = '';
    const activeId = config.appIcon || '01';
    for (const item of appIconList) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'app-icon-tile';
      btn.dataset.iconId = item.id;
      btn.setAttribute('role', 'radio');
      btn.title = item.name;
      const img = document.createElement('img');
      img.src = item.previewUrl;
      img.alt = item.name;
      img.loading = 'lazy';
      img.decoding = 'async';
      const label = document.createElement('span');
      label.textContent = item.code;
      btn.append(img, label);
      btn.onclick = async () => {
        if ((config.appIcon || '01') === item.id) return;
        syncAppIconSelection(item.id);
        if (!await save({ appIcon: item.id })) {
          syncAppIconSelection(config.appIcon || '01');
        }
      };
      appIconGrid.appendChild(btn);
    }
    syncAppIconSelection(activeId);
  };

  btnAppIconToggle.onclick = () => {
    const opening = appIconGrid.classList.contains('hidden');
    if (opening) renderAppIconGrid();
    appIconGrid.classList.toggle('hidden', !opening);
    btnAppIconToggle.classList.toggle('active', opening);
  };

  const refreshAppIcons = async () => {
    if (!appIconGrid || typeof window.petAPI.listAppIcons !== 'function') return;
    appIconList = await window.petAPI.listAppIcons();
    appIconRendered = false;
    syncAppIconSelection(config.appIcon || '01');
    if (!appIconGrid.classList.contains('hidden')) {
      renderAppIconGrid();
    }
  };

  const lightOutfitSwitcher = document.getElementById('light-outfit-switcher') as HTMLDivElement;
  const btnPartReset = document.getElementById('btn-part-reset') as HTMLButtonElement;

  const DEFAULT_PART_ADJUST: PartAdjust = { brightness: 1.0, saturation: 1.0, rim: 1.0, specular: 1.0, glow: 1.0 };
  let activeMaterialPart: 'all' | MaterialPartId = 'all';
  let activeRenderStyle: RenderStyleId = 'enhanced';
  const draftPartAdjusts: Partial<Record<MaterialPartId, PartAdjust>> = {};

  const getActiveOutfit = () =>
    config.outfits.find((o) => o.id === config.activeOutfitId) || config.outfits[0];

  const getActiveOutfitLighting = (): LightingConfig => {
    const active = getActiveOutfit();
    return active?.lighting || config.lighting;
  };

  type SliderPreset = Required<Omit<LightingConfig, 'parts' | 'renderStyle'>>;
  // Live lighting & material sliders + one-click look presets + per-part fine-tuning
  const LOOK_PRESETS_BY_STYLE: Record<'cel' | 'classic', Record<string, SliderPreset>> = {
    cel: {
      standard: { brightness: 1.04, warmth: 0.06, rim: 0.95, contrast: 1.08, saturation: 1.14, skinSoft: 0.52, specular: 1.05, lightAngle: 28 },
      game:     { brightness: 1.10, warmth: 0.08, rim: 1.18, contrast: 1.13, saturation: 1.22, skinSoft: 0.46, specular: 1.28, lightAngle: 35 },
      soft:     { brightness: 1.08, warmth: 0.38, rim: 0.78, contrast: 0.98, saturation: 1.06, skinSoft: 0.84, specular: 0.72, lightAngle: 18 },
      night:    { brightness: 0.88, warmth: -0.54, rim: 1.32, contrast: 1.1, saturation: 1.16, skinSoft: 0.48, specular: 1.18, lightAngle: -32 }
    },
    classic: {
      standard: { brightness: 1.0, warmth: 0.0, rim: 1.0, contrast: 1.04, saturation: 1.08, skinSoft: 0.55, specular: 1.0, lightAngle: 25 },
      game:     { brightness: 1.08, warmth: 0.1, rim: 1.4, contrast: 1.12, saturation: 1.16, skinSoft: 0.65, specular: 1.35, lightAngle: 35 },
      soft:     { brightness: 1.1, warmth: 0.25, rim: 0.85, contrast: 0.94, saturation: 1.02, skinSoft: 0.85, specular: 0.7, lightAngle: 15 },
      night:    { brightness: 0.92, warmth: -0.45, rim: 1.5, contrast: 1.1, saturation: 1.1, skinSoft: 0.5, specular: 1.25, lightAngle: -30 }
    }
  };
  const getStylePresets = (style: RenderStyleId) =>
    style === 'classic' ? LOOK_PRESETS_BY_STYLE.classic : LOOK_PRESETS_BY_STYLE.cel;

  const findMatchingPresetName = (l: LightingConfig, style: RenderStyleId): string | null => {
    const table = getStylePresets(style);
    for (const [name, p] of Object.entries(table)) {
      if (
        Math.abs(l.brightness - p.brightness) < 0.005 &&
        Math.abs(l.warmth - p.warmth) < 0.005 &&
        Math.abs(l.rim - p.rim) < 0.005 &&
        Math.abs((l.contrast ?? p.contrast) - p.contrast) < 0.005 &&
        Math.abs((l.saturation ?? p.saturation) - p.saturation) < 0.005 &&
        Math.abs((l.skinSoft ?? p.skinSoft) - p.skinSoft) < 0.005 &&
        Math.abs((l.specular ?? p.specular) - p.specular) < 0.005 &&
        Math.abs((l.lightAngle ?? p.lightAngle) - p.lightAngle) < 0.5
      ) {
        return name;
      }
    }
    return null;
  };

  const syncRenderStyleButtons = (style: RenderStyleId) => {
    activeRenderStyle = style;
    document.querySelectorAll<HTMLButtonElement>('#render-style-row .render-style-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.style === style);
    });
  };

  const readLightingFromUI = (): LightingConfig => ({
    brightness: Number(cfgLightBright.value),
    warmth: Number(cfgLightWarm.value),
    rim: Number(cfgLightRim.value),
    contrast: Number(cfgLightContrast.value),
    saturation: Number(cfgLightSat.value),
    skinSoft: Number(cfgLightSkin.value),
    specular: Number(cfgLightSpec.value),
    lightAngle: Number(cfgLightAngle.value),
    renderStyle: activeRenderStyle,
    parts: { ...draftPartAdjusts }
  });

  const syncPartInputs = (partId: MaterialPartId) => {
    const p = draftPartAdjusts[partId] || DEFAULT_PART_ADJUST;
    cfgPartBright.value = String(p.brightness);
    cfgPartSat.value = String(p.saturation);
    cfgPartRim.value = String(p.rim);
    cfgPartSpec.value = String(p.specular);
    cfgPartGlow.value = String(p.glow);
    cfgPartBrightVal.textContent = p.brightness.toFixed(2);
    cfgPartSatVal.textContent = p.saturation.toFixed(2);
    cfgPartRimVal.textContent = p.rim.toFixed(2);
    cfgPartSpecVal.textContent = p.specular.toFixed(2);
    cfgPartGlowVal.textContent = p.glow.toFixed(2);
  };

  const syncLightingInputs = (l?: Partial<LightingConfig>) => {
    const style: RenderStyleId =
      l?.renderStyle === 'classic' || l?.renderStyle === 'cel' || l?.renderStyle === 'enhanced'
        ? l.renderStyle
        : 'enhanced';
    syncRenderStyleButtons(style);
    const std = getStylePresets(style).standard;
    cfgLightBright.value = String(l?.brightness ?? std.brightness);
    cfgLightWarm.value = String(l?.warmth ?? std.warmth);
    cfgLightRim.value = String(l?.rim ?? std.rim);
    cfgLightContrast.value = String(l?.contrast ?? std.contrast);
    cfgLightSat.value = String(l?.saturation ?? std.saturation);
    cfgLightSkin.value = String(l?.skinSoft ?? std.skinSoft);
    cfgLightSpec.value = String(l?.specular ?? std.specular);
    cfgLightAngle.value = String(l?.lightAngle ?? std.lightAngle);
  };

  const applyLightingFromUI = () => {
    const lighting = readLightingFromUI();
    const std = getStylePresets(activeRenderStyle).standard;
    cfgLightBrightVal.textContent = lighting.brightness.toFixed(2);
    cfgLightWarmVal.textContent = lighting.warmth.toFixed(2);
    cfgLightRimVal.textContent = lighting.rim.toFixed(2);
    cfgLightContrastVal.textContent = (lighting.contrast ?? std.contrast).toFixed(2);
    cfgLightSatVal.textContent = (lighting.saturation ?? std.saturation).toFixed(2);
    cfgLightSkinVal.textContent = (lighting.skinSoft ?? std.skinSoft).toFixed(2);
    cfgLightSpecVal.textContent = (lighting.specular ?? std.specular).toFixed(2);
    cfgLightAngleVal.textContent = `${Math.round(lighting.lightAngle ?? std.lightAngle)}°`;
    api.stage({type:'setLighting',args:[lighting]});
  };

  const renderLightOutfitSwitcher = () => {
    if (!lightOutfitSwitcher) return;
    lightOutfitSwitcher.innerHTML = '';
    for (const o of config.outfits) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn' + (o.id === config.activeOutfitId ? ' active' : '');
      btn.textContent = o.id === config.activeOutfitId ? `✦ ${o.name}` : o.name;
      btn.onclick = () => {
        if (o.id === config.activeOutfitId) return;
        const item = config.outfits.find((x) => x.id === o.id);
        if (item) void loadCurrentModel('outfit', item);
      };
      lightOutfitSwitcher.appendChild(btn);
    }
  };

  const loadLightingForActiveOutfit = () => {
    const l = getActiveOutfitLighting();
    for (const k of Object.keys(draftPartAdjusts) as MaterialPartId[]) {
      delete draftPartAdjusts[k];
    }
    if (l?.parts) {
      for (const [k, v] of Object.entries(l.parts)) {
        if (v) draftPartAdjusts[k as MaterialPartId] = { ...DEFAULT_PART_ADJUST, ...v };
      }
    }
    syncLightingInputs(l);
    if (activeMaterialPart !== 'all') syncPartInputs(activeMaterialPart);
    renderLightOutfitSwitcher();
    applyLightingFromUI();
  };

  const saveActiveOutfitLighting = async (lighting: LightingConfig): Promise<boolean> => {
    const activeId = config.activeOutfitId;
    const nextOutfits = config.outfits.map((o) =>
      o.id === activeId ? { ...o, lighting: structuredClone(lighting) } : o
    );
    const draftMatch = draftOutfits.find((o) => o.id === activeId);
    if (draftMatch) draftMatch.lighting = structuredClone(lighting);
    return await save({ outfits: nextOutfits, lighting });
  };

  loadLightingForActiveOutfit();

  let lightingTimer = 0;
  const scheduleLightingSave = () => {
    clearTimeout(lightingTimer);
    lightingTimer = window.setTimeout(async () => {
      const lighting = readLightingFromUI();
      if (!await saveActiveOutfitLighting(lighting)) {
        api.stage({type:'setLighting',args:[getActiveOutfitLighting()]});
      }
    }, 350);
  };

  const allLightSliders = [
    cfgLightBright, cfgLightWarm, cfgLightRim,
    cfgLightContrast, cfgLightSat, cfgLightSkin, cfgLightSpec, cfgLightAngle
  ];
  for (const slider of allLightSliders) {
    slider.oninput = () => {
      applyLightingFromUI();
      scheduleLightingSave();
    };
  }

  for (const slider of [cfgPartBright, cfgPartSat, cfgPartRim, cfgPartSpec, cfgPartGlow]) {
    slider.oninput = () => {
      if (activeMaterialPart === 'all') return;
      const next: PartAdjust = {
        brightness: Number(cfgPartBright.value),
        saturation: Number(cfgPartSat.value),
        rim: Number(cfgPartRim.value),
        specular: Number(cfgPartSpec.value),
        glow: Number(cfgPartGlow.value)
      };
      draftPartAdjusts[activeMaterialPart] = next;
      syncPartInputs(activeMaterialPart);
      applyLightingFromUI();
      scheduleLightingSave();
    };
  }

  btnPartReset.onclick = () => {
    if (activeMaterialPart === 'all') return;
    draftPartAdjusts[activeMaterialPart] = { ...DEFAULT_PART_ADJUST };
    syncPartInputs(activeMaterialPart);
    applyLightingFromUI();
    scheduleLightingSave();
  };

  document.querySelectorAll<HTMLButtonElement>('#light-part-tabs .part-tab').forEach((btn) => {
    btn.onclick = () => {
      const nextPart = (btn.dataset.part || 'all') as 'all' | MaterialPartId;
      activeMaterialPart = nextPart;
      document.querySelectorAll<HTMLButtonElement>('#light-part-tabs .part-tab').forEach((b) => {
        b.classList.toggle('active', b.dataset.part === nextPart);
      });
      const isGlobal = nextPart === 'all';
      lightGlobalBox.style.display = isGlobal ? '' : 'none';
      lightPartBox.style.display = isGlobal ? 'none' : '';
      if (!isGlobal) syncPartInputs(nextPart);
    };
  });

  document.querySelectorAll<HTMLButtonElement>('#render-style-row .render-style-btn').forEach((btn) => {
    btn.onclick = async () => {
      const nextStyle = btn.dataset.style as RenderStyleId | undefined;
      if (nextStyle !== 'enhanced' && nextStyle !== 'cel' && nextStyle !== 'classic') return;
      if (nextStyle === activeRenderStyle) return;
      const prevStyle = activeRenderStyle;
      const currentLighting = readLightingFromUI();
      const matchedPreset = findMatchingPresetName(currentLighting, prevStyle);
      syncRenderStyleButtons(nextStyle);
      if (matchedPreset) {
        const nextPreset = getStylePresets(nextStyle)[matchedPreset];
        if (nextPreset) syncLightingInputs({ ...nextPreset, renderStyle: nextStyle });
      }
      applyLightingFromUI();
      const fullLighting = readLightingFromUI();
      if (!await saveActiveOutfitLighting(fullLighting)) {
        loadLightingForActiveOutfit();
      }
    };
  });

  document.querySelectorAll<HTMLButtonElement>('.look-preset').forEach((btn) => {
    btn.onclick = async () => {
      const preset = getStylePresets(activeRenderStyle)[btn.dataset.preset || 'standard'];
      if (!preset) return;
      syncLightingInputs({ ...preset, renderStyle: activeRenderStyle });
      applyLightingFromUI();
      const fullLighting = readLightingFromUI();
      if (!await saveActiveOutfitLighting(fullLighting)) {
        loadLightingForActiveOutfit();
      }
    };
  });

  // Custom saved look presets (stores renderStyle + all 8 global sliders + all 6 per-part adjustments)
  const customLookSelect = document.getElementById('custom-look-select') as HTMLSelectElement;
  const btnCustomLookApply = document.getElementById('btn-custom-look-apply') as HTMLButtonElement;
  const btnCustomLookSave = document.getElementById('btn-custom-look-save') as HTMLButtonElement;
  const btnCustomLookDel = document.getElementById('btn-custom-look-del') as HTMLButtonElement;

  const renderCustomLookPresets = (selectId?: string) => {
    const list: CustomLookPreset[] = Array.isArray(config.customLookPresets) ? config.customLookPresets : [];
    const prev = selectId ?? customLookSelect.value;
    customLookSelect.innerHTML = '';
    if (list.length === 0) {
      const opt = document.createElement('option');
      opt.value = '';
      opt.textContent = t('保存済みなし');
      customLookSelect.appendChild(opt);
      customLookSelect.disabled = true;
      btnCustomLookApply.disabled = true;
      btnCustomLookDel.disabled = true;
      return;
    }
    customLookSelect.disabled = false;
    btnCustomLookApply.disabled = false;
    btnCustomLookDel.disabled = false;
    for (const p of list) {
      const opt = document.createElement('option');
      opt.value = p.id;
      opt.textContent = p.name;
      customLookSelect.appendChild(opt);
    }
    if (prev && list.some((p) => p.id === prev)) {
      customLookSelect.value = prev;
    }
  };
  renderCustomLookPresets();

  btnCustomLookSave.onclick = async () => {
    const existing: CustomLookPreset[] = Array.isArray(config.customLookPresets) ? config.customLookPresets : [];
    const outfitName = getActiveOutfit()?.name || 'Look';
    let num = 1;
    while (existing.some((p) => p.name === `${outfitName} #${num}`)) num++;
    const created: CustomLookPreset = {
      id: `look-${Date.now()}`,
      name: `${outfitName} #${num}`,
      lighting: structuredClone(readLightingFromUI())
    };
    const nextList = [...existing, created];
    if (await save({ customLookPresets: nextList })) {
      renderCustomLookPresets(created.id);
      toast(`${t('保存しました')}: ${created.name}`);
    }
  };

  btnCustomLookApply.onclick = async () => {
    const list: CustomLookPreset[] = Array.isArray(config.customLookPresets) ? config.customLookPresets : [];
    const picked = list.find((p) => p.id === customLookSelect.value);
    if (!picked) return;
    for (const k of Object.keys(draftPartAdjusts) as MaterialPartId[]) {
      delete draftPartAdjusts[k];
    }
    if (picked.lighting.parts) {
      for (const [k, v] of Object.entries(picked.lighting.parts)) {
        if (v) draftPartAdjusts[k as MaterialPartId] = { ...DEFAULT_PART_ADJUST, ...v };
      }
    }
    syncLightingInputs(picked.lighting);
    if (activeMaterialPart !== 'all') syncPartInputs(activeMaterialPart);
    applyLightingFromUI();
    const fullLighting = readLightingFromUI();
    if (!await saveActiveOutfitLighting(fullLighting)) {
      loadLightingForActiveOutfit();
    } else {
      toast(`${t('適用')}: ${picked.name}`);
    }
  };

  btnCustomLookDel.onclick = async () => {
    const list: CustomLookPreset[] = Array.isArray(config.customLookPresets) ? config.customLookPresets : [];
    const targetId = customLookSelect.value;
    if (!targetId) return;
    const nextList = list.filter((p) => p.id !== targetId);
    if (await save({ customLookPresets: nextList })) {
      renderCustomLookPresets();
    }
  };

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

  });

  btnLlmAdd.addEventListener('click', () => {
    flushEditingLlm();
    const id = `llm-${Date.now().toString(36)}`;
    draftLlmProfiles.push({
      id,
      name: `${t("カスタム")} ${draftLlmProfiles.length + 1}`,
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
      v.name = cfgVoiceName.value.trim() || v.name || t('音声');
      v.refAudioPath = cfgRef.value.trim();
      v.promptText = cfgPrompt.value.trim();
      p.refAudioPath = v.refAudioPath;
      p.promptText = v.promptText;
    }
    if (cfgSysPrompt.value !== p.systemPrompt.replace(/\r\n/g, '\n')) {
      p.systemPrompt = cfgSysPrompt.value;
    }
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
      btn.setAttribute('aria-pressed', String(btn.dataset.lang === editingLang));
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
    document.getElementById('prompt-language')!.textContent = LANG_META[editingLang].short;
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

  });

  voiceQuickSelect.addEventListener('change', async () => {
    flushEditingProfileToDraft();
    const activeLang = config.activeLang || 'ja';
    const p = draftProfiles[activeLang];
    p.activeVoiceId = voiceQuickSelect.value;
    const active = getActiveVoiceOf(activeLang);
    p.refAudioPath = active.refAudioPath;
    p.promptText = active.promptText;
    const persisted = structuredClone(config.langProfiles);
    persisted[activeLang].activeVoiceId = active.id;
    await save({langProfiles: persisted});
    if (editingLang === activeLang) renderLangTabs();
    renderQuickVoiceSelect();
  });

  btnVoiceAdd.addEventListener('click', () => {
    flushEditingProfileToDraft();
    const p = draftProfiles[editingLang];
    const newId = `${editingLang}-v-${Date.now().toString(36)}`;
    p.voices.push({
      id: newId,
      name: `${LANG_META[editingLang].short} ${t("音声")} ${p.voices.length + 1}`,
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

  });

  let chatMode: 'ai' | 'tts' = 'ai';
  let chatHistory: ChatMessage[] = [];

  const syncModeUI = () => {
    const activeLang = config.activeLang || 'ja';
    const meta = LANG_META[activeLang];
    langQuick.value = activeLang;
    renderQuickVoiceSelect();
    btnModeToggle.textContent = chatMode === 'ai' ? t('AI会話') : t('読み上げ');
    btnModeToggle.classList.toggle('active', chatMode === 'ai');
    talkInput.placeholder = t(chatMode === 'ai' ? '入力' : '朗読入力') + ' · ' + meta.short;
  };

  const changeLanguage = async (lang: LanguageCode) => {
    flushEditingProfileToDraft();
    editingLang = lang;
    renderLangTabs();
    if (!await save({activeLang:lang})) {
      editingLang = config.activeLang;
      renderLangTabs();
    }
    syncModeUI();
  };
  document.querySelectorAll<HTMLButtonElement>('.lang-tab').forEach(btn => {
    btn.onclick = () => changeLanguage(btn.dataset.lang as LanguageCode);
  });
  bindQuickLanguage(langQuick, changeLanguage);

  const syncConfigInputs = () => {
    cfgVmdDir.value = config.vmdDir || '';
    renderTtsSelect();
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
    toast(t('会話リセット'));
  });

  // Microphone Speech-to-Text (Web Speech API)
  const SpeechRecognitionCtor =
    (window as unknown as { SpeechRecognition?: new () => unknown; webkitSpeechRecognition?: new () => unknown })
      .SpeechRecognition ||
    (window as unknown as { webkitSpeechRecognition?: new () => unknown }).webkitSpeechRecognition;

  let activeRec: { stop: () => void } | null = null;
  btnMic.addEventListener('click', () => {
    if (!SpeechRecognitionCtor) {
      toast(t('この環境では音声認識を利用できません'));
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
    rec.lang = activeLang === 'zh' && config.zhScript === 'zh-Hant' ? 'zh-TW' : LANG_META[activeLang].bcp47;
    rec.interimResults = false;
    rec.maxAlternatives = 1;

    btnMic.classList.add('active');
    toast(t('聞き取り中…'));
    activeRec = rec;

    rec.onresult = (ev) => {
      const transcript = ev.results?.[0]?.[0]?.transcript?.trim();
      if (transcript) {
        talkInput.value = transcript;
        handleSpeak();
      }
    };
    rec.onerror = (ev) => {
      toast(`${t("音声認識エラー")} · ${ev.error}`);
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
  const validUrl = (value:string) => {
    try { return ['http:', 'https:'].includes(new URL(value).protocol); }
    catch { return false; }
  };
  const cfgDot = document.getElementById('cfg-tts-dot')!;
  const cfgStatus = document.getElementById('cfg-tts-status')!;
  const checkTts = async (url:string) => {
    const {online} = await api.ttsHealth(url).catch(() => ({online:false}));
    const status = t(online ? 'TTS接続中' : 'TTS未起動');
    if (url === config.ttsUrl) {
      ttsOnline = online;
      lastTtsCheckAt = Date.now();
      ttsDot.classList.toggle('online', online);
      ttsStatus.textContent = status;
    }
    if (url === cfgUrl.value.trim()) {
      cfgDot.classList.toggle('online', online);
      cfgStatus.textContent = status;
    }
    return online;
  };
  ensureTtsStatus = async () => {
    if (Date.now() - lastTtsCheckAt < 15000) return ttsOnline;
    return checkTts(config.ttsUrl);
  };
  cfgUrl.oninput = () => {
    cfgDot.classList.remove('online');
    cfgStatus.textContent = t(validUrl(cfgUrl.value.trim()) ? 'checkingTts' : '無効なURL');
  };
  let healthInFlight = false;
  let healthTimer: number | null = null;
  const scheduleHealthPoll = () => {
    if (healthTimer !== null) {
      window.clearTimeout(healthTimer);
      healthTimer = null;
    }
    if (!controlPanelVisible || farewellRunning) return;
    healthTimer = window.setTimeout(() => {
      healthTimer = null;
      void refreshServiceHealth();
    }, 3000);
  };
  const refreshServiceHealth = async () => {
    if (healthInFlight) return;
    healthInFlight = true;
    try {
      const draftUrl = cfgUrl.value.trim();
      if (!validUrl(draftUrl)) cfgStatus.textContent = t('無効なURL');
      const [llmRes] = await Promise.all([
        api.llmHealth(config.llmUrl),
        checkTts(config.ttsUrl),
        draftUrl !== config.ttsUrl && validUrl(draftUrl) && checkTts(draftUrl)
      ]);
      const wasStarting = llmStarting;
      llmOnline = llmRes.online;
      if (llmOnline) llmStarting = false;

      llmDot.classList.toggle('online', llmRes.online);
      if (llmRes.isCloud) {
        llmStatus.textContent = llmRes.online ? t('クラウド接続') : t('API Key未設定');
        btnToggleLlm.style.display = 'none';
      } else {
        llmStatus.textContent = llmRes.online ? t('LLM接続中') : llmStarting ? t('LLM読込中...') : t('LLM未起動');
        btnToggleLlm.style.display = '';
        btnToggleLlm.textContent = llmRes.online ? t('LLM停止') : llmStarting ? t('読込中...') : t('LLM起動');
        btnToggleLlm.disabled = llmStarting;
        btnToggleLlm.classList.toggle('active', llmRes.online);
      }

      if (wasStarting && llmOnline) {
        toast(t('LLM接続中'));
      }
    } finally {
      healthInFlight = false;
      scheduleHealthPoll();
    }
  };
  void refreshServiceHealth();

  btnToggleLlm.addEventListener('click', async () => {
    if (llmStarting) return;
    if (llmOnline) {
      btnToggleLlm.disabled = true;
      const res = await window.petAPI.llmStop();
      toast(res.ok ? t('LLMを停止しました') : res.error || t('LLMの停止に失敗しました'));
      window.setTimeout(async () => {
        btnToggleLlm.disabled = false;
        await refreshServiceHealth();
      }, 1000);
    } else {
      llmStarting = true;
      btnToggleLlm.disabled = true;
      btnToggleLlm.textContent = t('読込中...');
      llmStatus.textContent = t('LLM読込中...');
      const res = await window.petAPI.llmStart();
      if (!res.ok) {
        llmStarting = false;
        btnToggleLlm.disabled = false;
        btnToggleLlm.textContent = t('LLM起動');
        toast(res.error || t('LLMの起動に失敗しました'));
      } else {
        toast(t('LLM読込中...'));
        window.setTimeout(() => {
          if (llmStarting && !llmOnline) {
            llmStarting = false;
            refreshServiceHealth();
          }
        }, 45000);
      }
    }
  });

  const startService = async () => {
    const res = await api.ttsStart().catch(() => ({ok:false, error:''}));
    if (!res.ok) toast(res.error || t('TTS API を起動できませんでした'));
    else toast(t('TTS起動中'));
  };
  const saveDir = async () => {
    flushEditingTts();
    const cur = getEditingTts();
    return save({
      activeTtsId: cur.id,
      ttsProfiles: structuredClone(draftTtsProfiles),
      gptSovitsDir: cur.dir,
      ttsUrl: validUrl(cur.url) ? cur.url : config.ttsUrl
    }, false);
  };
  cfgTtsSelect.addEventListener('change', async () => {
    flushEditingTts();
    editingTtsId = cfgTtsSelect.value;
    renderTtsSelect();
    const cur = getEditingTts();
    if (validUrl(cur.url)) {
      await save({
        activeTtsId: cur.id,
        ttsProfiles: structuredClone(draftTtsProfiles),
        gptSovitsDir: cur.dir,
        ttsUrl: cur.url
      }, false);
      await refreshServiceHealth();
    }
  });
  btnTtsAdd.addEventListener('click', () => {
    flushEditingTts();
    const id = `tts-${Date.now().toString(36)}`;
    draftTtsProfiles.push({
      id,
      name: `TTS #${draftTtsProfiles.length + 1}`,
      dir: '',
      launchScript: '',
      url: 'http://127.0.0.1:9881'
    });
    editingTtsId = id;
    renderTtsSelect();
    cfgTtsName.focus();
    cfgTtsName.select();
  });
  btnTtsDel.addEventListener('click', async () => {
    if (draftTtsProfiles.length <= 1) return;
    draftTtsProfiles = draftTtsProfiles.filter((p) => p.id !== editingTtsId);
    editingTtsId = draftTtsProfiles[0].id;
    renderTtsSelect();
    const cur = getEditingTts();
    await save({
      activeTtsId: cur.id,
      ttsProfiles: structuredClone(draftTtsProfiles),
      gptSovitsDir: cur.dir,
      ttsUrl: validUrl(cur.url) ? cur.url : 'http://127.0.0.1:9880'
    }, false);
    await refreshServiceHealth();
  });
  document.getElementById('btn-pick-gpt-sovits')!.onclick = async () => {
    const picked = await api.pickGptSovitsDir();
    if (picked) {
      cfgDir.value = picked;
      await saveDir();
    }
  };
  document.getElementById('btn-pick-tts-script')!.onclick = async () => {
    const picked = await api.pickTtsScript();
    if (picked) {
      cfgTtsScript.value = picked;
      await saveDir();
    }
  };
  document.getElementById('btn-start-service')!.onclick = async () => {
    if (await saveDir()) await startService();
  };
  document.getElementById('btn-test-tts')!.onclick = async () => {
    const url = cfgUrl.value.trim();
    if (!validUrl(url)) return toast(t('無効なURL'));
    toast(t(await checkTts(url) ? 'TTS接続中' : 'ttsOffline'));
  };
  const preview = document.querySelector<HTMLButtonElement>('#btn-preview-voice')!;
  preview.onclick = async () => {
    const ttsUrl = cfgUrl.value.trim();
    if (!validUrl(ttsUrl)) return toast(t('無効なURL'));
    preview.disabled = true;
    try {
      const error = await previewVoice(editingLang, {
        ttsUrl, refAudioPath:cfgRef.value.trim(), promptText:cfgPrompt.value.trim(),
        speedFactor:Number(cfgSpeed.value)
      }, checkTts, payload => ttsPlayer.speak(payload));
      if (error) toast(t(error));
    } finally {
      preview.disabled = false;
    }
  };

  // Scheduled reminder & hourly chime (zero LLM tokens, matches active language & voice!)
  let lastReminderAt = Date.now();
  let lastChimeHour = new Date().getHours();
  window.setInterval(async () => {
    const mode = Number(config.reminderMinutes ?? 0);
    if (mode === 0 || farewellRunning || btnSpeak.disabled || Date.now()<bubbleUntil) return;
    const lang: LanguageCode = config.activeLang || 'ja';
    const profile = config.langProfiles[lang] || config.langProfiles.ja;
    const now = new Date();
    let msg = '';
    if (mode === -1) {
      if (now.getMinutes() === 0 && now.getHours() !== lastChimeHour) {
        lastChimeHour = now.getHours();
        msg = (lines(config, lang).HOURLY_CHIME)(now.getHours());
      }
    } else if (mode > 0 && Date.now() - lastReminderAt >= mode * 60 * 1000) {
      lastReminderAt = Date.now();
      const pool = lines(config, lang).REMINDER_LINES;
      msg = pool[Math.floor(Math.random() * pool.length)];
    }

    if (msg) {
      const readMs = calcReadingDurationMs(msg, lang);
      exprCtrl.showTransient('smile', 'reminder', Math.max(4200, readMs));
      api.stage({type:'playMotion',args:['wave']});
      showBubble(msg, readMs);
      if (profile?.refAudioPath && (await ensureTtsStatus())) {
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
    memAffectionText.textContent = `${t("好感度")} Lv.${lv} (${memoryState.affection}/100) · ${t("長期記憶")} ${memoryState.facts.length}/15`;
    const enabled = config.longTermMemoryEnabled !== false;
    btnMemToggle.textContent = enabled ? t('長期記憶 ON') : t('長期記憶 OFF');
    btnMemToggle.classList.toggle('active', enabled);

    memListEl.innerHTML = '';
    if (memoryState.facts.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'history-empty';
      empty.textContent = t('記憶なし');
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
      del.textContent = t('削除');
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
    await save({ longTermMemoryEnabled: next });
    renderMemoryUI();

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
    audioCacheSizeEl.textContent = `${t("音声")} ${stats.totalMB}MB`;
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
    const origLabel = btn.textContent || t('▶ 再生');
    btn.disabled = true;
    btn.textContent = t('再生中…');

    try {
      const lang: LanguageCode = ['zh', 'ja', 'en', 'ko'].includes(entry.lang) ? entry.lang : 'ja';
      const bubbleText = entry.subtitle ? `${entry.speech}\n${entry.subtitle}` : entry.speech;
      const readMs = calcReadingDurationMs(bubbleText, lang);
      if (entry.expression && VALID_EXPRESSIONS.has(entry.expression as ExpressionId)) {
        exprCtrl.showTransient(entry.expression as ExpressionId, 'replay', Math.max(3600, readMs));
      }
      const nextMotion =
        entry.motion && VALID_MOTIONS.has(entry.motion as MotionId) ? (entry.motion as MotionId) : 'nod';
      api.stage({type:'playMotion',args:[nextMotion === 'none' ? 'nod' : nextMotion]});

      showBubble(bubbleText, readMs);

      if (entry.audioFile) {
        const cached = await window.petAPI.audioCacheRead(entry.audioFile);
        if (cached.ok && cached.audioBase64) {
          await ttsPlayer.playBase64(cached.audioBase64);
          return;
        }
      }

      // If TTS is offline, gracefully replay text + expression + motion without error
      if (!(await ensureTtsStatus())) return;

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

    historyCount.textContent = `${filtered.length}`;
    historyListEl.innerHTML = '';

    if (filtered.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'history-empty';
      empty.textContent = q ? t('該当する履歴がありません') : t('まだ会話履歴がありません');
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
        cachedBadge.textContent = t('音声保存済');
        meta.appendChild(cachedBadge);
      }

      const playBtn = document.createElement('button');
      playBtn.className = 'btn';
      playBtn.style.marginLeft = 'auto';
      playBtn.style.padding = '2px 7px';
      playBtn.style.fontSize = '11px';
      playBtn.textContent = t('▶ 再生');
      playBtn.addEventListener('click', () => replayHistoryEntry(entry, playBtn));
      meta.appendChild(playBtn);

      const delBtn = document.createElement('button');
      delBtn.className = 'btn';
      delBtn.style.padding = '2px 6px';
      delBtn.style.fontSize = '11px';
      delBtn.textContent = t('削除');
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
        userDiv.textContent = `${t("あなた")}：${entry.userText}`;
        item.appendChild(userDiv);
      }

      const speechDiv = document.createElement('div');
      speechDiv.className = 'history-speech';
      speechDiv.textContent = `${t("エイメス")}：${entry.speech}`;
      item.appendChild(speechDiv);

      historyListEl.appendChild(item);
    }
  };

  historySearch.addEventListener('input', renderHistoryList);
  btnAudioClean.addEventListener('click', async () => {
    const res = await window.petAPI.audioCacheCleanup(true);
    historyEntries = res.history;
    renderHistoryList();
    audioCacheSizeEl.textContent = `${t("音声")} ${res.totalMB}MB`;
    toast(t('音声消去済'));
  });
  btnHistoryClear.addEventListener('click', async () => {
    historyEntries = await window.petAPI.historyClear();
    renderHistoryList();
    refreshAudioStats();
    toast(t('履歴消去済'));
  });

  // Speak / Chat handler
  const handleSpeak = async () => {
    const text = talkInput.value.trim();
    if (!text || btnSpeak.disabled) return;
    btnSpeak.disabled = true;
    btnModeToggle.disabled = true;

    const activeLang = config.activeLang || 'ja';
    const profile = config.langProfiles[activeLang] || config.langProfiles.ja;

    const chatStartRev = exprCtrl.getRevision();
    try {
      let speakText = text;
      let subtitleText = '';
      let bubbleText = text;
      let chosenExpr: ExpressionId = exprCtrl.getBase();
      let chosenMotion: MotionId = 'nod';

      let bubbleSeqId = 0;
      const willSpeakTts = (ttsOnline && Boolean(profile.refAudioPath)) || (chatMode === 'tts' && ttsOnline);
      if (chatMode === 'ai') {
        btnSpeak.textContent = t('応答中...');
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
          toast(llmRes.error || t('LLMの応答に失敗しました'));
          return;
        }

        speakText = llmRes.speech;
        subtitleText = llmRes.subtitle || '';
        bubbleText = subtitleText ? `${speakText}\n${subtitleText}` : speakText;
        chatHistory.push({ role: 'user', content: text });
        chatHistory.push({ role: 'assistant', content: llmRes.raw || speakText });
        if (chatHistory.length > 14) chatHistory = chatHistory.slice(-14);

        const readMs = calcReadingDurationMs(bubbleText, activeLang);
        if (llmRes.expression && VALID_EXPRESSIONS.has(llmRes.expression as ExpressionId)) {
          chosenExpr = llmRes.expression as ExpressionId;
          exprCtrl.showTransient(chosenExpr, 'chat', Math.max(4500, readMs), chatStartRev);
        }

        chosenMotion =
          llmRes.motion && VALID_MOTIONS.has(llmRes.motion as MotionId) ? (llmRes.motion as MotionId) : 'nod';
        talkInput.value = '';
        // When TTS will speak, hold bubble open for the entire audio duration instead of expiring mid-sentence
        bubbleSeqId = showBubble(bubbleText, willSpeakTts ? 0 : readMs);
        api.stage({type:'playMotion',args:[chosenMotion === 'none' ? 'nod' : chosenMotion]});

        // Refresh affection & any newly learned short memory fact
        memoryState = await window.petAPI.memoryLoad();
        renderMemoryUI();
      } else {
        talkInput.value = '';
        bubbleSeqId = showBubble(bubbleText, willSpeakTts ? 0 : calcReadingDurationMs(bubbleText, activeLang));
        api.stage({type:'triggerNod',args:[]});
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
        btnSpeak.textContent = t('音声生成...');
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
          // TTS failed: release held bubble after normal reading time so user can still read it
          if (willSpeakTts && bubbleSeq === bubbleSeqId) {
            releaseBubble(bubbleSeqId, calcReadingDurationMs(bubbleText, activeLang));
          }
          if (chatMode === 'tts') {
            toast(ttsRes.error || t('音声合成に失敗しました'));
          } else {
            refreshServiceHealth();
          }
        } else {
          // Voice finished playing: gently dismiss the held bubble after a short beat (no duplicate pop-up!)
          if (willSpeakTts && bubbleSeq === bubbleSeqId) {
            releaseBubble(bubbleSeqId, 1400);
          }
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
    } catch (error) {
      console.error(error);
      toast(t(chatMode === 'ai' ? 'LLMの応答に失敗しました' : '音声合成に失敗しました'));
    } finally {
      btnSpeak.disabled = false;
      btnModeToggle.disabled = false;
      btnSpeak.textContent = t('送信');
    }
  };

  btnSpeak.addEventListener('click', handleSpeak);
  talkInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.isComposing && !btnSpeak.disabled) handleSpeak();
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
      await save({ vmdDir: picked });
      await refreshVmdLibrary(picked);

    }
  });

  btnPickRef.addEventListener('click', async () => {
    const picked = await window.petAPI.pickAudioFile();
    if (picked) {
      cfgRef.value = picked;
      flushEditingProfileToDraft();
    }
  });

  const theme = document.querySelector<HTMLSelectElement>('#theme')!;
  const langSelect = document.querySelector<HTMLSelectElement>('#ui-lang')!;
  const script = document.querySelector<HTMLSelectElement>('#script')!;
  const scriptRow = script.closest<HTMLElement>('.row')!;
  theme.value = config.theme;
  script.value = config.zhScript;
  langSelect.value = config.uiLang;
  scriptRow.style.display = config.uiLang === 'zh' ? '' : 'none';
  theme.onchange = async () => {
    document.documentElement.dataset.theme = theme.value;
    if (!await save({theme:theme.value as PetConfig['theme']})) {
      document.documentElement.dataset.theme = theme.value = config.theme;
    }
    api.stage({type:"theme",theme:config.theme});
  };
  function updateLanguage(lang: LanguageCode) {
    localize(lang);
    scriptRow.style.display = lang === 'zh' ? '' : 'none';
    controls.label();
    syncAutoBtn();
    syncModeUI();
    syncViewBtn();
    renderExprButtons();
    renderQuickOutfits();
    renderMemoryUI();
    renderHistoryList();
    btnBeatReact.textContent = t(beatDetector.isRunning() ? '音反応 ON' : '音反応 OFF');
    void refreshServiceHealth();
    void refreshAudioStats();
    recheck();
  }
  langSelect.onchange = async () => {
    const lang = langSelect.value as LanguageCode;
    updateLanguage(lang);
    if (!await save({uiLang:lang})) {
      langSelect.value = config.uiLang;
      updateLanguage(config.uiLang);
    }
  };
  script.onchange = async () => {
    flushEditingProfileToDraft();
    const old = config.langProfiles.zh.systemPrompt;
    if (!await save({zhScript:script.value as PetConfig['zhScript']})) script.value = config.zhScript;
    if (draftProfiles.zh.systemPrompt === old) {
      draftProfiles.zh.systemPrompt = config.langProfiles.zh.systemPrompt;
      if (editingLang === 'zh' && cfgSysPrompt.value === old) cfgSysPrompt.value = draftProfiles.zh.systemPrompt;
    }
  };
  cfgReminder.onchange = async () => {
    lastReminderAt = Date.now();
    lastChimeHour = new Date().getHours();
    if (!await save({reminderMinutes:+cfgReminder.value})) cfgReminder.value = String(config.reminderMinutes);
  };
  // Both editors share profiles on disk. Commit only the fields owned by the current page.
  const profilesForSave = (page:'ai'|'voice') => {
    flushEditingProfileToDraft();
    const profiles = structuredClone(page === 'ai' ? config.langProfiles : draftProfiles);
    for (const lang of Object.keys(profiles) as LanguageCode[]) {
      profiles[lang].systemPrompt = (page === 'ai' ? draftProfiles : config.langProfiles)[lang].systemPrompt;
    }
    return profiles;
  };
  btnSaveCfg.onclick = async () => {
    if (currentPage() === 1) {
      flushEditingLlm();
      const llm = getEditingLlm();
      if (!validUrl(llm.url)) return toast(t('無効なURL'));
      await save({langProfiles:profilesForSave('ai'),activeLlmId:llm.id,llmProfiles:draftLlmProfiles,llmUrl:llm.url,
        llmModel:llm.model,llmApiKey:llm.apiKey});
      renderLlmSelect();
      await refreshServiceHealth();
    } else if (currentPage() === 2) {
      flushEditingTts();
      const cur = getEditingTts();
      const ttsUrl = cur.url.trim();
      if (!validUrl(ttsUrl)) return toast(t('無効なURL'));
      if (await save({
        activeTtsId: cur.id,
        ttsProfiles: structuredClone(draftTtsProfiles),
        ttsUrl,
        gptSovitsDir: cur.dir,
        langProfiles: profilesForSave('voice')
      })) {
        renderTtsSelect();
        renderQuickVoiceSelect();
        renderLangTabs();
        await refreshServiceHealth();
      }
    } else if (currentPage() === 3 && cfgCacheMb.reportValidity()) {
      if (await save({audioCacheMaxDays:+cfgCacheDays.value,audioCacheMaxMB:Math.max(20,+cfgCacheMb.value)})) {
        const cleaned = await window.petAPI.audioCacheCleanup(false);
        historyEntries = cleaned.history;
        renderHistoryList();
        await refreshAudioStats();
      }
    }
  };

  btnReloadModel.addEventListener('click', () => loadCurrentModel('outfit'));

  const apply = (state:import('./types').Runtime) => {
    if (state.version < (config.version ?? 0)) return;
    config.version = state.version;
    if (config.gameMode !== state.gameMode && state.active) {
      showBubble(t(state.gameMode ? 'gameModeOn' : 'gameModeOff'), state.gameMode ? 3400 : 2400);
    }
    config.gameMode = state.gameMode;
    config.petHidden = state.petHidden;
    config.alwaysOnTop = state.alwaysOnTop;
    stageActive = state.active;
    const nextControlVisible = Boolean(state.controlVisible && !state.appHidden);
    const becameVisible = nextControlVisible && !controlPanelVisible;
    controlPanelVisible = nextControlVisible;
    if (!controlPanelVisible && healthTimer !== null) {
      window.clearTimeout(healthTimer);
      healthTimer = null;
    } else if (becameVisible) {
      void refreshServiceHealth();
    }
    controls.label();
    beatDetector.pauseAnalysis(!state.active);
    ttsPlayer.pauseAnalysis(!state.active);
    syncControlBgKeepAlive();
  };
  api.onRuntime(apply);
  api.onReport(event=>{
    switch (event.type) {
      case 'ready': exprCtrl.sync(); break;
      case 'loaded': finishLoad?.(event.error); break;
      case 'head': void triggerHeadPet(); break;
      case 'face': triggerFaceTap(); break;
      case 'body': triggerBodyTap(); break;
      case 'vmd': vmdStatus.textContent = event.name ? t('再生中') + ': ' + event.name : 'VMD ' + vmdCount; break;
      case 'saveError': toast(t('保存失敗')); break;
    }
  });
  apply(await api.getRuntime());
  const startup = loadCurrentModel('startup');
  historyEntries = await window.petAPI.historyList();
  renderHistoryList();
  await refreshAudioStats();
  await refreshServiceHealth();
  await startup;
  api.stage({ type: 'setVmdVolume', args: [initVmdVol] });
  await refreshVmdLibrary(config.vmdDir);
  await refreshDisplays();
  await refreshAppIcons();
}

if (new URLSearchParams(location.search).get('window') === 'pet') void import('./stage').then(m=>m.start());
else void bootstrap();
