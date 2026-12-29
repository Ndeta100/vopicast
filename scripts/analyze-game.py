"""Validate the synthetic game stream at the receiver. Requires ffmpeg and ffprobe."""
import argparse
import array
import json
import math
import statistics
import subprocess

parser=argparse.ArgumentParser()
parser.add_argument('capture')
args=parser.parse_args()
def run(cmd):
    return subprocess.check_output(cmd)
meta=json.loads(run(['ffprobe','-v','error','-show_entries','stream=codec_name,width,height,r_frame_rate,sample_rate,channels:format=duration','-of','json',args.capture]))
print(meta)
def decode(*flags):
    return run(['ffmpeg','-v','error','-xerror','-i',args.capture,*flags,'-'])
# Locate the left pillarbox in a bright band of the test scene before decoding.
scan=decode('-frames:v','1','-vf','crop=1920:4:0:200,scale=1920:1','-pix_fmt','rgb24','-f','rawvideo')
left=next(i for i in range(960) if scan[3*i+2]>48)
width=1920-2*left
print('Game viewport width',width)
if width<1800:print('Pillarboxed test. Do not count as a full-width workload.')

bits=decode('-vf',f'crop={round(width*.75)}:32:{left}:20,scale=12:1:flags=area','-vsync','0','-pix_fmt','gray','-f','rawvideo')
frames=[sum((v>128)<<j for j,v in enumerate(bits[i:i+12])) for i in range(0,len(bits),12)]
fps=60
changes=[x!=y for x,y in zip(frames,frames[1:])]
motion=sum(changes)/(len(changes)/fps)
print('Frames',len(frames),'distinct changes/s',round(motion,2),'duplicate %',round(100*(1-motion/fps),1))
print('Motion by second', [sum(changes[i:i+fps]) for i in range(0,len(changes),fps)])
print('First codes',frames[:20])
samples=array.array('f',decode('-vn','-ar','48000','-ac','1','-f','f32le'))
def amp(chunk,freq):
    # Goertzel magnitude for each known input tone
    k=2*math.cos(2*math.pi*freq/48000)
    p=q=0
    for v in chunk:
        p,q=v+k*p-q,p
    return 2*math.sqrt(p*p+q*q-k*p*q)/len(chunk)
pairs=[(amp(samples[i:i+12000],330),amp(samples[i:i+12000],660)) for i in range(48000,len(samples)-12000,12000)]
talking=[g for g,v in pairs if v>.025]
silent=[g for g,v in pairs if v<.005]
print('Audio peak dBFS',round(20*math.log10(max(map(abs,samples))),1))
if not talking or not silent:raise SystemExit('Missing voice or quiet intervals')
drop=20*math.log10(statistics.median(talking)/statistics.median(silent))
print('Game attenuation during speech',round(drop,2),'dB')
assert motion>=45 and drop<-3 and len(frames)>900, 'Motion or ducking fell below the fixture threshold'
# The test overlay occupies the bottom-left circle. Check that the amber
# background survives and the dark bar crosses the centre of the frame.
patch = decode('-vf','fps=5,crop=200:200:88:792,scale=20:20:flags=area','-pix_fmt','rgb24','-f','rawvideo')
amber, positions = [], []
for offset in range(0,len(patch),1200):
    frame = patch[offset:offset+1200]
    points = [j//3%20 for j in range(0,len(frame),3) if frame[j]<70 and frame[j+1]<115]
    amber.append(sum(frame[j]>210 and 110<frame[j+1]<215 and frame[j+2]<95 for j in range(0,len(frame),3))/400)
    if points:
        positions.append(statistics.mean(points))
print('Camera overlay median amber coverage',round(statistics.median(amber)*100,1),'%')
if statistics.median(amber)<.2 or not positions or max(positions)-min(positions)<4:
    raise SystemExit('Missing or frozen simulated camera overlay')
