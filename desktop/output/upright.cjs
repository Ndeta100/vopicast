// Turns a wide clip into an upright one: a soft copy of the picture behind, the middle of the game
// in front, and the camera above it when its place in the picture is known.
function uprightArgs(file, camera) {
  const unit = 1080 / 720 // The studio places things in a picture of 1280 by 720.
  const even = (n) => Math.round(n / 2) * 2
  const known =
    camera && ['x', 'y', 'w', 'h'].every((side) => Number.isFinite(camera[side])) && camera.w > 0
  const steps = [
    `[0:v]scale=1920:1080,split=${known ? 3 : 2}[back][game]${known ? '[me]' : ''}`,
    '[back]scale=-2:192,crop=108:192,boxblur=7:2,scale=1080:1920,eq=brightness=-0.12[soft]',
    '[game]crop=972:1080,scale=1080:1200[front]',
    `[soft][front]overlay=0:${known ? 560 : 360}:shortest=1[base]`,
  ]
  const inputs = ['-i', file]
  if (!known) steps.push('[base]format=yuv420p[out]')
  else {
    const part = [camera.w, camera.h, camera.x, camera.y].map((n) => Math.max(0, even(n * unit)))
    const fit = Math.min(800 / camera.w, 480 / camera.h)
    const [w, h] = [even(camera.w * fit), even(camera.h * fit)]
    const edge = camera.shape === 'Circle' ? w / 2 : 28
    // A picture of the frame's shape, made once and laid over every picture of the camera.
    const inside = `lte(hypot(max(abs(X-W/2)-W/2+${edge}\\,0)\\,max(abs(Y-H/2)-H/2+${edge}\\,0))\\,${edge}-1)`
    inputs.push('-f', 'lavfi', '-i', `color=black:s=${w}x${h}:r=1:d=1`)
    steps.push(
      `[me]crop=${part.join(':')},scale=${w}:${h},format=yuv420p[face]`,
      `[1:v]format=gray,geq=lum='255*${inside}',loop=-1:1,setpts=N/60/TB[shape]`,
      '[face][shape]alphamerge[cut]',
      `[base][cut]overlay=(W-w)/2:${Math.max(24, Math.round((560 - h) / 2))}:shortest=1,format=yuv420p[out]`,
    )
  }
  return [...inputs, '-filter_complex', steps.join(';'), '-map', '[out]', '-map', '0:a?']
}
module.exports = { uprightArgs }
