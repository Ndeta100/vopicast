// Things a real session has around it: a game in its own program and a very busy chat.
const { app, BrowserWindow, screen } = require('electron')
const { spawn } = require('node:child_process')
const path = require('node:path')
const GAME = 'Vopicast stand-in game'

// Runs as its own program and closes with the test, even if the test crashed.
function openGame({ small = false } = {}) {
  const game = spawn(process.execPath, [__filename], {
    env: { ...process.env, STAND_IN_GAME: String(process.pid), STAND_IN_SMALL: small ? '1' : '' },
    stdio: 'ignore',
  })
  process.once('exit', () => game.kill())
}
// Plays the part of Twitch and sends 100 messages a second.
const busyChat = `
  window.WebSocket=class{constructor(){setTimeout(()=>{this.onopen?.();this.onmessage?.({data:':tmi.twitch.tv ROOMSTATE #test\\r\\n'})},50)
    let n=0;this.timer=setInterval(()=>{let data='';for(let i=0;i<5;i++)data+='@display-name=Viewer'+(++n%90)+';id=m'+n+' :viewer'+(n%90)+'!v@v PRIVMSG #test :This is message number '+n+' in a very busy chat\\r\\n';this.onmessage?.({data})},50)}
    send(){}close(){clearInterval(this.timer);this.onclose?.()}};0`
// Windows cannot copy a window where no screen is attached. There the picture comes from a moving page
// in this program. Which window is shared, and its sound, stay real.
function shareWithoutScreen() {
  let page
  app.once('browser-window-created', (_, studio) => {
    const { session } = studio.webContents
    const set = session.setDisplayMediaRequestHandler.bind(session)
    session.setDisplayMediaRequestHandler = (handler) =>
      set((request, done) =>
        handler(request, async (answer) => {
          if (!answer.video) return done(answer)
          if (!page) {
            page = new BrowserWindow({
              ...{ width: 1920, height: 1080, frame: false, focusable: false },
              webPreferences: { backgroundThrottling: false, partition: 'stand-in' },
            })
            await page.loadURL(movingPage('Stand-in picture'))
          }
          done({ ...answer, video: page.webContents.mainFrame })
        }),
      )
  })
}
const movingPage = (title) =>
  'data:text/html,' +
  encodeURIComponent(`<title>${title}</title><body style="margin:0;overflow:hidden"><canvas width=1920 height=1080></canvas>
      <script>const x=document.querySelector('canvas').getContext('2d');const draw=()=>{const t=performance.now()
      x.fillStyle='#234';x.fillRect(0,0,1920,1080);for(let i=0;i<60;i++){x.fillStyle='hsl('+i*6+' 70% 55%)';x.fillRect((t*(.2+i/90)+i*97)%1920,i*18,90,16)}
      requestAnimationFrame(draw)};draw()</script>`)
if (process.env.NO_SCREEN && !process.env.STAND_IN_GAME) shareWithoutScreen()

async function showChat({ run, click }) {
  await click('Chat')
  await run(
    `{const el=document.querySelector('[aria-label="Twitch channel"]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,'test');el.dispatchEvent(new Event('input',{bubbles:true}));0}`,
  )
  await click('Show chat')
  await run(`document.querySelector('#panel-chat label input').click();0`)
}
async function share({ run, click, delay }, title) {
  await click('Screen · Off')
  for (let i = 0; i < 40; i++) {
    if (await run(`document.querySelector('dialog[open]')?.innerText.includes('${title}')`)) break
    await delay(150)
  }
  await click(title)
}

function play() {
  app.setPath('userData', path.join(app.getPath('temp'), 'vopicast-stand-in-game'))
  app.whenReady().then(() => {
    // The small one stays out of the way in a corner during long runs.
    const small = !!process.env.STAND_IN_SMALL
    const area = screen.getPrimaryDisplay().workArea
    const size = small
      ? { width: 480, height: 270, x: area.x + area.width - 490, y: area.y + area.height - 280 }
      : { width: 1920, height: 1080 }
    const win = new BrowserWindow({
      ...{ ...size, frame: false, useContentSize: true, focusable: !small },
      webPreferences: { backgroundThrottling: false },
    })
    win.loadURL(movingPage(GAME))
    // Close with the test, even if it crashed.
    setInterval(() => {
      try {
        process.kill(+process.env.STAND_IN_GAME, 0)
      } catch {
        app.exit()
      }
    }, 1000)
  })
}

module.exports = { GAME, openGame, busyChat, showChat, share, shareWithoutScreen }
if (process.env.STAND_IN_GAME) play()
