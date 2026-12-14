const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('petAPI', {
  loadConfig: () => ipcRenderer.invoke('load-config'),
  saveConfig: (partial) => ipcRenderer.invoke('save-config', partial),
  setIgnoreMouse: (ignore) => ipcRenderer.send('set-ignore-mouse', ignore),
  setGameMode: (enabled) => ipcRenderer.invoke('set-game-mode', enabled),
  moveWindowBy: (dx, dy) => ipcRenderer.send('move-window-by', dx, dy),
  setWindowSize: (width, height) => ipcRenderer.invoke('set-window-size', width, height),
  pickPmxFile: () => ipcRenderer.invoke('pick-pmx-file'),
  pickAudioFile: () => ipcRenderer.invoke('pick-audio-file'),
  pickVmdDir: () => ipcRenderer.invoke('pick-vmd-dir'),
  listVmdFiles: (dirPath) => ipcRenderer.invoke('list-vmd-files', dirPath),
  ttsStart: () => ipcRenderer.invoke('tts-start'),
  ttsHealth: (ttsUrl) => ipcRenderer.invoke('tts-health', ttsUrl),
  ttsSpeak: (payload) => ipcRenderer.invoke('tts-speak', payload),
  llmStart: () => ipcRenderer.invoke('llm-start'),
  llmStop: () => ipcRenderer.invoke('llm-stop'),
  llmHealth: (llmUrl) => ipcRenderer.invoke('llm-health', llmUrl),
  llmChat: (payload) => ipcRenderer.invoke('llm-chat', payload),
  memoryLoad: () => ipcRenderer.invoke('memory-load'),
  memoryAddFact: (text) => ipcRenderer.invoke('memory-add-fact', text),
  memoryDeleteFact: (id) => ipcRenderer.invoke('memory-delete-fact', id),
  memoryAddAffection: (delta) => ipcRenderer.invoke('memory-add-affection', delta),
  historyList: () => ipcRenderer.invoke('history-list'),
  historyAdd: (entry) => ipcRenderer.invoke('history-add', entry),
  historyDelete: (id) => ipcRenderer.invoke('history-delete', id),
  historyClear: () => ipcRenderer.invoke('history-clear'),
  audioCacheSave: (id, audioBase64) => ipcRenderer.invoke('audio-cache-save', id, audioBase64),
  audioCacheRead: (audioFile) => ipcRenderer.invoke('audio-cache-read', audioFile),
  audioCacheStats: () => ipcRenderer.invoke('audio-cache-stats'),
  audioCacheCleanup: (clearAll) => ipcRenderer.invoke('audio-cache-cleanup', clearAll),
  farewellDone: () => ipcRenderer.send('farewell-done'),
  onToggleUI: (cb) => {
    ipcRenderer.on('toggle-ui', () => cb());
  },
  onFocusChat: (cb) => {
    ipcRenderer.on('focus-chat', () => cb());
  },
  onFarewell: (cb) => {
    ipcRenderer.on('pet-farewell', () => cb());
  },
  onGameModeChanged: (cb) => {
    ipcRenderer.on('game-mode-changed', (_event, enabled) => cb(Boolean(enabled)));
  }
});
