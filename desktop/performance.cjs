const { app } = require('electron')
const os = require('node:os')

// Windows 11 24H2 can hand over captured pictures on the graphics card. Without this, every frame
// is copied to main memory and back, which costs about a fifth of a processor core at 1080p60.
module.exports = function tune() {
  const build = Number(os.release().split('.')[2])
  if (process.platform === 'win32' && build >= 26100)
    app.commandLine.appendSwitch(
      'enable-features',
      'ZeroCopyDesktopCapture,WebRtcAllowWgcUsingTexture',
    )
}
