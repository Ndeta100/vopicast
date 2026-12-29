"""Measure a local FLV test capture with ffprobe. Never copy media or credentials."""
import argparse
import subprocess
import time
from pathlib import Path

def analyze(path):
    command = ['ffprobe','-v','error','-show_entries','packet=stream_index,pts_time','-of','csv=p=0',str(path)]
    first, last, count, gap = {}, {}, {}, {}
    with subprocess.Popen(command, stdout=subprocess.PIPE, text=True) as proc:
        for line in proc.stdout:
            key, stamp = line.strip().split(',')[:2]
            if stamp=='N/A':
                continue
            t=float(stamp)
            first.setdefault(key,t)
            gap[key]=max(gap.get(key,0),t-last.get(key,t))
            last[key]=t
            count[key]=count.get(key,0)+1
        if proc.wait()!=0:
            raise RuntimeError('ffprobe could not parse capture')
    duration=min(last[key]-first[key] for key in ('0','1'))
    ok=duration>=3600 and max(gap.values())<.2 and abs(last['0']-last['1'])<.2
    return f"""# Local synthetic rehearsal

The receiver captured {duration:.3f} seconds of overlapping audio and video on the earlier studio build. This test used a moving timecode and simulated sound over loopback. It does not validate physical devices, public services or the new hardware encoder.

- Video packets {count['0']:,}
- Audio packets {count['1']:,}
- Largest forward video timestamp gap {gap['0']*1000:.1f} ms
- Largest forward audio timestamp gap {gap['1']*1000:.1f} ms
- Final timestamp difference {abs(last['0']-last['1'])*1000:.1f} ms

The one-hour duration and 200 ms timestamp checks {'passed' if ok else 'did not pass'}. Timestamps alone cannot establish lip sync or rule out repeated frames.
"""

if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('capture',type=Path)
    parser.add_argument('--wait',action='store_true')
    parser.add_argument('--report',type=Path,required=True)
    args=parser.parse_args()
    if args.wait:
        previous=args.capture.stat().st_size
        for _ in range(75):
            time.sleep(20)
            current=args.capture.stat().st_size
            if current==previous:
                break
            previous=current
    args.report.write_text(analyze(args.capture),encoding='utf8')
