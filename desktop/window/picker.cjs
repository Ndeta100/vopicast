const { desktopCapturer } = require('electron')
const createHelper = require('../capture/helper.cjs')
const { nameOf } = require('../capture/displays.cjs')

module.exports = function bindPicker(win, bridge) {
  const contents = win.webContents
  let listed = [],
    choices = [],
    selected = null,
    shared = null
  const helper = createHelper(win, bridge)
  bridge.handle('capture:list', async () => {
    selected = null
    listed = choices = (
      await desktopCapturer.getSources({
        types: ['screen', 'window'],
        thumbnailSize: { width: 0, height: 0 },
      })
    ).filter((item) => item.id !== win.getMediaSourceId())
    return choices.map((source, index) => ({
      index,
      name: nameOf(source),
      display: source.id.startsWith('screen:'),
    }))
  })
  // Pictures take longer than names, so the list opens first and fills in.
  bridge.handle('capture:thumbnails', async () => {
    const wanted = listed
    const sources = await desktopCapturer.getSources({
      types: ['screen', 'window'],
      thumbnailSize: { width: 320, height: 180 },
    })
    return wanted.map(({ id }) => {
      const image = sources.find((source) => source.id === id)?.thumbnail
      return image && !image.isEmpty() ? image.toDataURL() : ''
    })
  })
  bridge.on('capture:select', (index) => {
    if (!Number.isInteger(index)) return
    selected = choices[index]
    choices = []
  })
  // Sound can be added later to what is already shared, without choosing it again.
  bridge.handle('capture:again', () => {
    selected = shared
    return !!shared
  })
  contents.session.setDisplayMediaRequestHandler((request, done) => {
    const video = selected
    selected = null
    if (request.frame !== contents.mainFrame || !request.userGesture || !video) {
      try {
        done({})
      } catch {}
      return
    }
    shared = video
    helper.shared(video)
    try {
      done({ video, ...(request.audioRequested ? { audio: 'loopback' } : {}) })
    } catch {}
  })
}
