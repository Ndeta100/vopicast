const { ipcMain } = require('electron')

// Every message from the window passes through here, so none can skip the sender check.
module.exports = function createBridge(win) {
  const contents = win.webContents
  const trusted = (event) =>
    event.sender === contents && event.senderFrame === contents.mainFrame && !!event.senderFrame
  return {
    handle(name, fn) {
      ipcMain.handle(name, (event, value) => {
        if (!trusted(event)) throw Error('Invalid window')
        return fn(value)
      })
    },
    on(name, fn) {
      ipcMain.on(name, (event, value) => {
        if (trusted(event)) fn(value)
      })
    },
    send(name, value) {
      if (!contents.isDestroyed()) contents.send(name, value)
    },
  }
}
