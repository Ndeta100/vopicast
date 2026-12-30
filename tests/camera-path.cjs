// Opens the REAL camera for a few seconds in a hidden window and counts unfinished pictures.
// Nothing is shown, saved or sent. Run it only when the person at this PC agrees.
const { app, BrowserWindow } = require('electron')
const fs = require('node:fs')
const path = require('node:path')
if (process.env.REAL_DEVICES !== 'yes') {
  console.log('This opens the real camera. Set REAL_DEVICES=yes to allow it.')
  app.exit(0)
}
app.setPath('userData', path.join(app.getPath('temp'), 'vopicast-camera-path'))
if (process.env.OFF) app.commandLine.appendSwitch('disable-features', process.env.OFF)
const code = fs
  .readFileSync(path.join(__dirname, '..', 'app', 'media', 'torn.mjs'), 'utf8')
  .replaceAll('export ', '')
app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, webPreferences: { backgroundThrottling: false } })
  await win.loadFile(path.join(__dirname, 'hdr-card.html'))
  for (const height of [1080, 720]) {
    const result = await win.webContents
      .executeJavaScript(
        `(async()=>{${code}
        const stream=await navigator.mediaDevices.getUserMedia({video:{width:{ideal:${height}*16/9},height:{ideal:${height}},frameRate:{ideal:30,max:60}}})
        const v=document.createElement('video');v.muted=true;v.srcObject=stream;await v.play()
        await new Promise(r=>setTimeout(r,1500))
        const h=v.videoHeight,x=new OffscreenCanvas(48,h).getContext('2d',{willReadFrequently:true})
        const found=[];for(let i=0;i<24;i++){
          const b=await createImageBitmap(v,{resizeWidth:48,resizeHeight:h,resizeQuality:'pixelated'})
          x.drawImage(b,0,0);b.close();found.push(+stripes(x.getImageData(0,0,48,h).data,48,h).toFixed(2))
          await new Promise(r=>setTimeout(r,120))}
        const s=stream.getVideoTracks()[0].getSettings();stream.getTracks().forEach(t=>t.stop())
        return JSON.stringify({size:v.videoWidth+'x'+h,fps:Math.round(s.frameRate),torn:found.filter(Boolean).length+' of '+found.length,shares:[...new Set(found)].slice(0,12)})})()`,
        true,
      )
      .catch(String)
    console.log(process.env.OFF || 'as usual', result)
  }
  app.exit(0)
})
setTimeout(() => app.exit(2), 25000)
