export type ViewMode = 'full' | 'bust';

export type TargetFps = 30 | 60 | 120;

export type LanguageCode = 'ja' | 'zh' | 'en' | 'ko';

export type HitZone = 'head' | 'face' | 'body' | 'none';

export interface VoicePreset {
  id: string;
  name: string;
  refAudioPath: string;
  promptText: string;
}

export interface OutfitPreset {
  id: string;
  name: string;
  pmxPath: string;
  lighting?: LightingConfig;
}

export interface LlmProfile {
  id: string;
  name: string;
  url: string;
  model: string;
  apiKey: string;
}

export interface TtsProfile {
  id: string;
  name: string;
  dir: string;
  url: string;
  launchScript?: string;
}

export type MaterialPartId = 'face' | 'eye' | 'skin' | 'hair' | 'cloth' | 'accent';

export type RenderStyleId = 'enhanced' | 'cel' | 'classic';

export interface PartAdjust {
  brightness: number; // 0.6 .. 1.5 (default 1.0)
  saturation: number; // 0.5 .. 1.6 (default 1.0)
  rim: number;        // 0.0 .. 2.0 (default 1.0)
  specular: number;   // 0.0 .. 2.0 (default 1.0)
  glow: number;       // 0.0 .. 2.0 (default 1.0)
}

export interface LightingConfig {
  brightness: number; // 0.6 .. 1.6 (default 1.0)
  warmth: number;     // -1.0 (cool) .. +1.0 (warm), default 0
  rim: number;        // 0 .. 2.0 (default 1.0)
  contrast?: number;  // 0.75 .. 1.35 (default 1.04)
  saturation?: number;// 0.6 .. 1.4 (default 1.08)
  skinSoft?: number;  // 0 .. 1.0 (default 0.55)
  specular?: number;  // 0 .. 2.0 (default 1.0)
  lightAngle?: number;// -90 .. +90 deg (default 25)
  renderStyle?: RenderStyleId;
  parts?: Partial<Record<MaterialPartId, PartAdjust>>;
}

export interface CustomLookPreset {
  id: string;
  name: string;
  lighting: LightingConfig;
}

export interface LangProfile {
  textLang: LanguageCode;
  promptLang: LanguageCode;
  activeVoiceId: string;
  voices: VoicePreset[];
  refAudioPath: string;
  promptText: string;
  systemPrompt: string;
}

export type MotionId =
  | 'none'
  | 'wave'
  | 'nod'
  | 'tilt'
  | 'happy'
  | 'shy'
  | 'stretch'
  | 'yawn'
  | 'lookAround'
  | 'swayDance'
  | 'pet'
  | 'farewell'
  | 'walk';

export interface DisplayInfo {
  id: number;
  index: number;
  label: string;
  width: number;
  height: number;
  dipWidth: number;
  dipHeight: number;
  scaleFactor: number;
  primary: boolean;
  active: boolean;
}

export interface AppIconEntry {
  id: string;
  code: string;
  name: string;
  previewUrl: string;
}

export interface VmdFileEntry {
  name: string;
  path: string;
  propPmxPath?: string;
  propVmdPath?: string;
  audioPath?: string;
}

export type ExpressionId =
  | 'normal'
  | 'smile'
  | 'happy'
  | 'wink'
  | 'angry'
  | 'sad'
  | 'surprised'
  | 'tsun'
  | 'star'
  | 'heart';

export interface PetConfig {
  version?:number;
  readOnly?: boolean;
  gameMode: boolean;
  petHidden?: boolean;
  uiLang: LanguageCode;
  theme: 'snow' | 'cosmos';
  appIcon?: string;
  zhScript: 'zh-Hans' | 'zh-Hant';
  pmxPath: string;
  activeOutfitId: string;
  outfits: OutfitPreset[];
  vmdDir: string;
  vmdVolume?: number;
  autoBehavior: boolean;
  reminderMinutes: number; // 0 = off, 30, 60, -1 = hourly (:00)
  longTermMemoryEnabled: boolean;
  lighting: LightingConfig;
  customLookPresets?: CustomLookPreset[];
  audioCacheMaxDays: number;
  audioCacheMaxMB: number;
  gptSovitsDir: string;
  ttsUrl: string;
  activeTtsId?: string;
  ttsProfiles?: TtsProfile[];
  activeLang: LanguageCode;
  langProfiles: Record<LanguageCode, LangProfile>;
  speedFactor: number;
  ttsVolume?: number;
  activeLlmId: string;
  llmProfiles: LlmProfile[];
  llmUrl: string;
  llmModel: string;
  llmApiKey: string;
  viewMode: ViewMode;
  targetFps?: TargetFps;
  alwaysOnTop: boolean;
  windowWidth: number;
  windowHeight: number;
  windowX?: number;
  windowY?: number;
}

export interface MemoryItem {
  id: string;
  text: string;
  createdAt: number;
}

export interface MemoryState {
  affection: number; // 0 .. 100
  facts: MemoryItem[];
}

export interface TtsSpeakPayload {
  text: string;
  ttsUrl?: string;
  textLang?: string;
  refAudioPath?: string;
  promptText?: string;
  promptLang?: string;
  speedFactor?: number;
}

export interface TtsSpeakResult {
  ok: boolean;
  audioBase64?: string;
  mimeType?: string;
  error?: string;
}

export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface LlmChatPayload {
  userText: string;
  history: ChatMessage[];
  lang?: LanguageCode;
  llmUrl?: string;
  llmModel?: string;
  llmApiKey?: string;
  systemPrompt?: string;
}

export interface LlmChatResult {
  ok: boolean;
  speech?: string;
  subtitle?: string;
  expression?: string;
  motion?: string;
  memoryAdded?: string;
  affection?: number;
  raw?: string;
  error?: string;
}

export interface HistoryEntry {
  id: string;
  timestamp: number;
  mode: 'ai' | 'tts';
  lang: LanguageCode;
  userText: string;
  speech: string;
  subtitle?: string;
  expression: string;
  motion?: string;
  audioFile?: string;
}

export type Runtime = {
  version:number; gameMode:boolean; petHidden:boolean; active:boolean; appHidden:boolean; controlVisible:boolean; alwaysOnTop:boolean;
};
type Viewer = import('./pet/PmxPetViewer').PmxPetViewer;
type Methods = 'setExpression'|'playMotion'|'setAutoBehavior'|'setMusicReaction'|'setLipSync'|'setVmdLibrary'|'playRandomVmd'|'playVmd'|'stopVmd'|'setVmdVolume'|'setLighting'|'triggerNod'|'setViewMode'|'setTargetFps';
export type StageCommand = { [M in Methods]: {type:M; args:Parameters<Viewer[M]>} }[Methods]
  | {type:'bubble'; text:string; duration?:number}
  | {type:'load'; path:string}
  | {type:'theme'; theme:string}
  | {type:'size'; value:number}
  | {type:'reset'|'leave'|'commit'|'rollback'};
export type StageEvent = {type:'ready'|'head'|'body'|'face'|'saveError'}
  | {type:'loaded'; error?:string}
  | {type:'vmd'; name?:string}
  | {type:'size'; value:number}
  | {type:'limit'};
export interface PetAPI {
  getRuntime():Promise<Runtime>;
  onRuntime(cb:(state:Runtime)=>void):void;
  stage(command:StageCommand):void;
  report(event:StageEvent):void;
  onStage(cb:(command:StageCommand)=>void):void;
  onReport(cb:(event:StageEvent)=>void):void;
  redock():void;
  characterMenu():Promise<void>;
  loadConfig: () => Promise<PetConfig>;
  saveConfig: (partial: Partial<PetConfig>) => Promise<PetConfig>;
  setIgnoreMouse: (ignore: boolean) => void;
  moveWindowBy: (dx: number, dy: number) => void;
  setWindowSize: (width: number, height: number) => Promise<Partial<PetConfig>>;
  listDisplays: () => Promise<DisplayInfo[]>;
  moveToDisplay: (displayId: number, targetRole?: 'pet' | 'control') => Promise<boolean>;
  listAppIcons?: () => Promise<AppIconEntry[]>;
  pickPmxFile: () => Promise<string | null>;
  pickAudioFile: () => Promise<string | null>;
  pickGptSovitsDir: () => Promise<string | null>;
  pickTtsScript: () => Promise<string | null>;
  pickVmdDir: () => Promise<string | null>;
  listVmdFiles: (dirPath?: string) => Promise<VmdFileEntry[]>;
  ttsStart: () => Promise<{ ok: boolean; error?: string }>;
  ttsHealth: (ttsUrl?: string) => Promise<{ online: boolean }>;
  ttsSpeak: (payload: TtsSpeakPayload) => Promise<TtsSpeakResult>;
  llmStart: () => Promise<{ ok: boolean; error?: string }>;
  llmStop: () => Promise<{ ok: boolean; error?: string }>;
  llmHealth: (llmUrl?: string) => Promise<{ online: boolean; isCloud?: boolean }>;
  llmChat: (payload: LlmChatPayload) => Promise<LlmChatResult>;
  memoryLoad: () => Promise<MemoryState>;
  memoryAddFact: (text: string) => Promise<MemoryState>;
  memoryDeleteFact: (id: string) => Promise<MemoryState>;
  memoryAddAffection: (delta: number) => Promise<MemoryState>;
  historyList: () => Promise<HistoryEntry[]>;
  historyAdd: (entry: HistoryEntry) => Promise<HistoryEntry[]>;
  historyDelete: (id: string) => Promise<HistoryEntry[]>;
  historyClear: () => Promise<HistoryEntry[]>;
  audioCacheSave: (id: string, audioBase64: string) => Promise<{ ok: boolean; audioFile?: string }>;
  audioCacheRead: (audioFile: string) => Promise<{ ok: boolean; audioBase64?: string }>;
  audioCacheStats: () => Promise<{ count: number; totalMB: number }>;
  audioCacheCleanup: (clearAll?: boolean) => Promise<{ removed: number; totalMB: number; history: HistoryEntry[] }>;
  farewellDone: () => void;
  hideControls: () => void;
  hideWindow: () => void;
  setPanelHeight?: (height: number) => void;
  setBackgroundKeepAlive?: (active: boolean) => void;
  onResizeSaved: (cb: (ok: boolean) => void) => void;
  onFocusChat: (cb: () => void) => void;
  onFarewell: (cb: () => void) => void;
}

declare global {
  interface Window {
    petAPI: PetAPI;
  }
}
