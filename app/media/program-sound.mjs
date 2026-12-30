// The sound of only the game or the shared app, as Windows hands it over in small pieces.
// A short store in front of it evens out late pieces, and one sample more or less now and then keeps
// two clocks together without anyone hearing it.
export const RATE = 48000
const processor = `
const RATE=${RATE},TARGET=RATE*.06,SLACK=RATE*.02,MOST=RATE
registerProcessor('program-sound',class extends AudioWorkletProcessor{
  constructor(options){
    super();this.mic=!!options.processorOptions?.microphone
    this.target=this.mic?RATE*.045:TARGET
    this.left=new Float32Array(MOST);this.right=new Float32Array(MOST)
    this.at=0;this.fill=0;this.usual=this.target;this.ready=false;this.settled=0
    this.port.onmessage=({data})=>{
      const frames=data.length>>1; if(frames>MOST)return
      if(this.fill+frames>MOST){this.fill=0;this.ready=false}
      let to=(this.at+this.fill)%MOST
      for(let i=0;i<frames;i++){this.left[to]=data[i*2];this.right[to]=data[i*2+1];if(++to===MOST)to=0}
      this.fill+=frames
    }
  }
  process(_,[out]){
    const [l,r]=out,n=l.length
    if(!this.ready){if(this.fill<this.target)return true;this.ready=true;this.usual=this.fill}
    if(this.fill<=n){
      // A late packet creates a gap that also disrupts the neural filter. On
      // busy PCs reserve another 10 ms after a dropout, up to 65 ms per mic.
      if(this.mic)this.target=Math.min(RATE*.065,this.target+RATE*.01)
      this.ready=false;return true
    }
    this.usual+=(this.fill-this.usual)*.004
    // Sound that piled up while starting would play late and too fast for many seconds. Skip it.
    // Later on, only a pile so large that viewers would notice the delay.
    if(this.settled<RATE)this.settled+=n
    const extra=(this.settled<RATE?this.fill:this.usual)-this.target
    if(extra>(this.settled<RATE?SLACK:RATE*.12)){
      const skip=Math.min(Math.round(extra),this.fill-n-1)
      if(skip>0){this.at=(this.at+skip)%MOST;this.fill-=skip;this.usual=this.fill}
    }
    const step=this.usual>this.target+SLACK?1:this.usual<this.target-SLACK?-1:0
    for(let i=0;i<n;i++){
      l[i]=this.left[this.at];r[i]=this.right[this.at]
      if(i===0&&step===-1)continue
      const go=i===0&&step===1?2:1
      this.at=(this.at+go)%MOST;this.fill-=go
    }
    return true
  }
})`
const loaded = new WeakMap()
export function load(ctx) {
  if (!loaded.has(ctx)) {
    const address = URL.createObjectURL(new Blob([processor], { type: 'text/javascript' }))
    loaded.set(
      ctx,
      ctx.audioWorklet.addModule(address).finally(() => URL.revokeObjectURL(address)),
    )
  }
  return loaded.get(ctx)
}

let current = null
// Resolves to a normal sound stream, or null when this PC cannot do it.
export async function programSound(desktop, ctx, onState) {
  if (!desktop?.soundStart) return null
  const mine = (current = {})
  await load(ctx)
  const node = new AudioWorkletNode(ctx, 'program-sound', {
    numberOfInputs: 0,
    outputChannelCount: [2],
  })
  const out = ctx.createMediaStreamDestination()
  // Windows hands it over at full level, whatever the speakers are set to. Brought down to about where
  // most people keep them, so a voice is not lost behind a game.
  const level = new GainNode(ctx, { gain: 0.6 })
  node.connect(level).connect(out)
  const forget = [
    desktop.onSound((bytes) => {
      if (current !== mine) return
      const samples = new Float32Array(bytes.slice().buffer)
      node.port.postMessage(samples, [samples.buffer])
    }),
    desktop.onSoundState(({ state }) => current === mine && onState(state)),
  ]
  function stop() {
    forget.forEach((fn) => fn())
    node.disconnect()
    node.port.close()
    if (current !== mine) return
    current = null
    desktop.soundStop()
  }
  if (!(await desktop.soundStart().catch(() => false))) {
    stop()
    return null
  }
  return { stream: out.stream, stop }
}
