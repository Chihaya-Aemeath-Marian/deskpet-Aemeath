const { contextBridge, ipcRenderer } = require('electron');

const api = {
  getRuntime: () => ipcRenderer.invoke('runtime'),
  onRuntime: cb => ipcRenderer.on('runtime', (_,state)=>cb(state)),
  stage: command => ipcRenderer.send('stage-command',command),
  onStage: cb => ipcRenderer.on('stage-command',(_,command)=>cb(command)),
  report: event => ipcRenderer.send('stage-event',event),
  onReport: cb => ipcRenderer.on('stage-event',(_,event)=>cb(event)),
  redock: () => ipcRenderer.send('redock'),
  characterMenu: () => ipcRenderer.invoke('character-menu'),
  loadConfig: () => ipcRenderer.invoke('load-config'),
  saveConfig: (partial) => ipcRenderer.invoke('save-config', partial),
  setIgnoreMouse: (ignore) => ipcRenderer.send('set-ignore-mouse', ignore),
  moveWindowBy: (dx, dy) => ipcRenderer.send('move-window-by', dx, dy),
  setWindowSize: (width, height) => ipcRenderer.invoke('set-window-size', width, height),
  listDisplays: () => ipcRenderer.invoke('list-displays'),
  moveToDisplay: (displayId, targetRole) => ipcRenderer.invoke('move-to-display', displayId, targetRole),
  listAppIcons: () => ipcRenderer.invoke('list-app-icons'),
  pickPmxFile: () => ipcRenderer.invoke('pick-pmx-file'),
  pickAudioFile: () => ipcRenderer.invoke('pick-audio-file'),
  pickGptSovitsDir: () => ipcRenderer.invoke('pick-gpt-sovits-dir'),
  pickTtsScript: () => ipcRenderer.invoke('pick-tts-script'),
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
  hideControls: () => ipcRenderer.send('hide-controls'),
  hideWindow: () => ipcRenderer.send('hide-window'),
  setPanelHeight: (height) => ipcRenderer.send('set-panel-height', height),
  setBackgroundKeepAlive: (active) => ipcRenderer.send('control-bg-active', Boolean(active)),
  onResizeSaved: (cb) => ipcRenderer.on('resize-saved', (_event, ok) => cb(ok)),

  onFocusChat: (cb) => {
    ipcRenderer.on('focus-chat', () => cb());
  },
  onFarewell: (cb) => {
    ipcRenderer.on('pet-farewell', () => cb());
  }
};
const stage = new URL(location.href).searchParams.get('window') === 'pet';
const allowed = ['loadConfig','getRuntime','onRuntime','onStage','report','characterMenu','moveWindowBy','setWindowSize','setIgnoreMouse','onResizeSaved'];
contextBridge.exposeInMainWorld('petAPI',stage ? Object.fromEntries(allowed.map(k=>[k,api[k]])) : api);
