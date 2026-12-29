const { contextBridge, ipcRenderer, sharedTexture } = require('electron')
function listen(channel, fn) {
  const handler = (_, value) => fn(value)
  ipcRenderer.on(channel, handler)
  return () => ipcRenderer.removeListener(channel, handler)
}
// Pictures converted by the screen helper wait on the graphics card. Each message names the newest.
const pictures = []
sharedTexture?.setSharedTextureReceiver(async ({ importedSharedTexture }, slot) => {
  pictures[slot]?.release()
  pictures[slot] = importedSharedTexture
})
ipcRenderer.on('capture:frame', (_, slot) => {
  const frame = pictures[slot]?.getVideoFrame()
  if (frame) window.postMessage(frame, '*', [frame])
})
contextBridge.exposeInMainWorld('studio', {
  twitchBegin: (id) => ipcRenderer.invoke('output:twitch-begin', id),
  twitchPoll: () => ipcRenderer.invoke('output:twitch-poll'),
  disconnect: () => ipcRenderer.invoke('output:twitch-disconnect'),
  choose: (index) => ipcRenderer.send('capture:select', index),
  list: () => ipcRenderer.invoke('capture:list'),
  server: () => ipcRenderer.invoke('output:server'),
  save: (data) => ipcRenderer.invoke('output:save', data),
  forget: () => ipcRenderer.invoke('output:forget'),
  platformPage: (id) => ipcRenderer.invoke('output:page', id),
  follow: (fps) => ipcRenderer.invoke('capture:follow', fps),
  leave: (run) => ipcRenderer.send('capture:leave', run),
  followFps: (fps) => ipcRenderer.send('capture:fps', fps),
  again: () => ipcRenderer.invoke('capture:again'),
  onHelper: (fn) => listen('capture:helper', fn),
  thumbnails: () => ipcRenderer.invoke('capture:thumbnails'),
  hideSelf: (hidden) => ipcRenderer.send('studio:hide-self', hidden),
  theme: (night) => ipcRenderer.send('studio:theme', night),
  start: (options) => ipcRenderer.invoke('output:start', options),
  write: (kind, chunk) => ipcRenderer.invoke('output:write', { kind, chunk }),
  finish: (kind) => ipcRenderer.invoke('output:finish', kind),
  shortcuts: (enabled) => ipcRenderer.invoke('studio:shortcuts', enabled),
  about: () => ipcRenderer.invoke('studio:about'),
  openLog: () => ipcRenderer.invoke('studio:log'),
  update: () => ipcRenderer.invoke('studio:update'),
  recovered: () => ipcRenderer.invoke('studio:recovered'),
  failed: (text) => ipcRenderer.send('studio:failed', text),
  problem: (text) => ipcRenderer.send('studio:problem', text),
  onVisible: (fn) => listen('studio:visible', fn),
  onShortcut: (fn) => listen('studio:shortcut', fn),
  subscribe: (fn) => listen('output:status', fn),
  youtube: {
    status: () => ipcRenderer.invoke('youtube:status'),
    signIn: () => ipcRenderer.invoke('youtube:sign-in'),
    cancelSignIn: () => ipcRenderer.invoke('youtube:sign-in-stop'),
    signOut: () => ipcRenderer.invoke('youtube:sign-out'),
    prepare: (details) => ipcRenderer.invoke('youtube:prepare', details),
    live: () => ipcRenderer.invoke('youtube:live'),
    change: (details) => ipcRenderer.invoke('youtube:change', details),
    finish: () => ipcRenderer.invoke('youtube:finish'),
  },
  assistant: {
    status: () => ipcRenderer.invoke('assistant:status'),
    page: (provider) => ipcRenderer.invoke('assistant:page', provider),
    signIn: () => ipcRenderer.invoke('assistant:sign-in'),
    cancelSignIn: () => ipcRenderer.invoke('assistant:sign-in-stop'),
    claudeApp: () => ipcRenderer.invoke('assistant:claude-app'),
    attention: () => ipcRenderer.send('assistant:attention'),
    connect: (data) => ipcRenderer.invoke('assistant:connect', data),
    forget: () => ipcRenderer.invoke('assistant:forget'),
    ask: (text) => ipcRenderer.invoke('assistant:ask', text),
    stop: () => ipcRenderer.invoke('assistant:stop'),
    clear: () => ipcRenderer.invoke('assistant:clear'),
    result: (value) => ipcRenderer.send('assistant:result', value),
    onRun: (fn) => listen('assistant:run', fn),
    onText: (fn) => listen('assistant:text', fn),
  },
})
