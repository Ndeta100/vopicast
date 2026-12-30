// Keeps test windows off the screen of whoever is using this PC, and leaves them their keyboard.
// VOPICAST_WATCH=1 shows them, for someone who wants to watch.
module.exports = function unseen(win) {
  win.show = win.showInactive
  if (process.env.VOPICAST_WATCH) return
  win.setOpacity(0)
  win.setIgnoreMouseEvents(true)
  win.setSkipTaskbar(true)
  const restore = win.restore.bind(win)
  win.restore = () => {
    restore()
    win.setOpacity(0)
  }
}
