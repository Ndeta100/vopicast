// What people stream, and the scenes each of them needs. Order is the order on screen and of the keys.
const opening = ['Starting soon', 'While people join']
const pause = ['Be right back', 'When you step away']
const ending = ['Stream ending', 'Say thanks and goodbye']

export const kinds = {
  game: {
    name: 'Games',
    scenes: {
      intro: opening,
      mix: ['Gameplay', 'Your game, you in a corner'],
      duo: ['Side by side', 'Game and you, both framed'],
      camera: ['Just chatting', 'Only you, full screen'],
      break: pause,
      end: ending,
    },
  },
  talk: {
    name: 'Chatting',
    scenes: {
      intro: opening,
      camera: ['Just chatting', 'Only you, full screen'],
      mix: ['React', 'Watch something together'],
      duo: ['Side by side', 'You beside what you show'],
      break: pause,
      end: ending,
    },
  },
  show: {
    name: 'Tutorials',
    scenes: {
      intro: opening,
      mix: ['Screen and you', 'Explain while you show'],
      screen: ['Screen only', 'Every detail, no camera'],
      camera: ['Talk to camera', 'Only you, full screen'],
      break: pause,
      end: ending,
    },
  },
}
const spare = { mix: 'Screen and camera', duo: 'Side by side', screen: 'Screen only' }

export const sceneOrder = (kind) => Object.keys(kinds[kind].scenes)
export const sceneName = (kind, id) => kinds[kind].scenes[id]?.[0] ?? spare[id]
// The scene to show when someone wants viewers to see and hear them.
export const mainScene = (kind) => sceneOrder(kind)[1]
