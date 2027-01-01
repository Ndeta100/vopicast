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
  choose: (index) => ipcRenderer.send('capture:select', index),
  inventory: () => ipcRenderer.invoke('capture:inventory'),
  person: () => ipcRenderer.invoke('camera:person'),
  micStart: (id, name) => ipcRenderer.invoke('mic:start', id, name),
  micStop: (id) => ipcRenderer.send('mic:stop', id),
  micAck: (id) => ipcRenderer.send('mic:ack', id),
  onMic: (fn) => listen('mic:audio', fn),
  onMicLost: (fn) => listen('mic:lost', fn),
  list: () => ipcRenderer.invoke('capture:list'),
  servers: () => ipcRenderer.invoke('output:servers'),
  save: (data) => ipcRenderer.invoke('output:save', data),
  forget: (server) => ipcRenderer.invoke('output:forget', server),
  platformPage: (id) => ipcRenderer.invoke('output:page', id),
  follow: (fps) => ipcRenderer.invoke('capture:follow', fps),
  leave: (run) => ipcRenderer.send('capture:leave', run),
  followPointer: (on) => ipcRenderer.send('capture:follow-pointer', on),
  onPointer: (fn) => listen('capture:pointer', fn),
  followFps: (fps) => ipcRenderer.send('capture:fps', fps),
  again: () => ipcRenderer.invoke('capture:again'),
  soundStart: () => ipcRenderer.invoke('capture:sound-start'),
  soundStop: () => ipcRenderer.send('capture:sound-stop'),
  onSound: (fn) => listen('capture:sound', fn),
  onSoundState: (fn) => listen('capture:sound-state', fn),
  onHelper: (fn) => listen('capture:helper', fn),
  thumbnails: () => ipcRenderer.invoke('capture:thumbnails'),
  hideSelf: (hidden) => ipcRenderer.send('studio:hide-self', hidden),
  theme: (night) => ipcRenderer.send('studio:theme', night),
  start: (options) => ipcRenderer.invoke('output:start', options),
  write: (kind, chunk) => ipcRenderer.invoke('output:write', { kind, chunk }),
  readiness: (quality) => ipcRenderer.invoke('readiness:check', quality),
  uploadSpeed: () => ipcRenderer.invoke('readiness:upload'),
  handover: (facts) => ipcRenderer.send('output:handover', facts),
  layers: (pictures) => ipcRenderer.send('output:layers', pictures),
  doing: (facts) => ipcRenderer.send('output:doing', facts),
  finish: (kind) => ipcRenderer.invoke('output:finish', kind),
  shortcuts: (enabled) => ipcRenderer.invoke('studio:shortcuts', enabled),
  about: () => ipcRenderer.invoke('studio:about'),
  usage: () => ipcRenderer.invoke('studio:usage'),
  openLog: () => ipcRenderer.invoke('studio:log'),
  update: () => ipcRenderer.invoke('studio:update'),
  recovered: () => ipcRenderer.invoke('studio:recovered'),
  failed: (text) => ipcRenderer.send('studio:failed', text),
  problem: (text) => ipcRenderer.send('studio:problem', text),
  onVisible: (fn) => listen('studio:visible', fn),
  onShortcut: (fn) => listen('studio:shortcut', fn),
  subscribe: (fn) => listen('output:status', fn),
  twitch: {
    status: () => ipcRenderer.invoke('twitch:status'),
    begin: () => ipcRenderer.invoke('twitch:begin'),
    poll: () => ipcRenderer.invoke('twitch:poll'),
    cancel: () => ipcRenderer.invoke('twitch:cancel'),
    prepare: () => ipcRenderer.invoke('twitch:prepare'),
    signOut: () => ipcRenderer.invoke('twitch:sign-out'),
  },
  openChat: (video) => ipcRenderer.invoke('chat:open', video),
  clips: {
    list: () => ipcRenderer.invoke('clips:list'),
    add: (chunk) => ipcRenderer.invoke('clips:add', chunk),
    save: (facts) => ipcRenderer.invoke('clips:save', facts),
    upright: (name) => ipcRenderer.invoke('clips:upright', name),
    play: (name) => ipcRenderer.invoke('clips:play', name),
    show: (name) => ipcRenderer.invoke('clips:show', name),
    remove: (name) => ipcRenderer.invoke('clips:remove', name),
    onChanged: (fn) => listen('clips:changed', fn),
    onFailed: (fn) => listen('clips:failed', fn),
  },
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
