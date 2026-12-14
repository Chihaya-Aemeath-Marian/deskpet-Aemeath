export type ViewMode = 'full' | 'bust';

export type LanguageCode = 'ja' | 'zh' | 'en';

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
}

export interface LlmProfile {
  id: string;
  name: string;
  url: string;
  model: string;
  apiKey: string;
}

export interface LightingConfig {
  brightness: number; // 0.6 .. 1.6 (default 1.0)
  warmth: number;     // -1.0 (cool) .. +1.0 (warm), default 0
  rim: number;        // 0 .. 2.0 (default 1.0)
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

export interface VmdFileEntry {
  name: string;
  path: string;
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
  pmxPath: string;
  activeOutfitId: string;
  outfits: OutfitPreset[];
  vmdDir: string;
  autoBehavior: boolean;
  reminderMinutes: number; // 0 = off, 30, 60, -1 = hourly (:00)
  longTermMemoryEnabled: boolean;
  lighting: LightingConfig;
  audioCacheMaxDays: number;
  audioCacheMaxMB: number;
  gptSovitsDir: string;
  ttsUrl: string;
  activeLang: LanguageCode;
  langProfiles: Record<LanguageCode, LangProfile>;
  speedFactor: number;
  activeLlmId: string;
  llmProfiles: LlmProfile[];
  llmUrl: string;
  llmModel: string;
  llmApiKey: string;
  viewMode: ViewMode;
  alwaysOnTop: boolean;
  gameMode: boolean;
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

export interface PetAPI {
  loadConfig: () => Promise<PetConfig>;
  saveConfig: (partial: Partial<PetConfig>) => Promise<PetConfig>;
  setIgnoreMouse: (ignore: boolean) => void;
  setGameMode: (enabled: boolean) => Promise<boolean>;
  moveWindowBy: (dx: number, dy: number) => void;
  setWindowSize: (width: number, height: number) => Promise<PetConfig>;
  pickPmxFile: () => Promise<string | null>;
  pickAudioFile: () => Promise<string | null>;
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
  onToggleUI: (cb: () => void) => void;
  onFocusChat: (cb: () => void) => void;
  onFarewell: (cb: () => void) => void;
  onGameModeChanged: (cb: (enabled: boolean) => void) => void;
}

declare global {
  interface Window {
    petAPI: PetAPI;
  }
}
