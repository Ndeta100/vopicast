# The 8-hour stream test

On 30 December 2026 we let Vopicast 0.4.0 stream and record for eight hours without a break. The stream never dropped, but the test **failed** its sound check and showed us a real bug. This page says what we did, what we measured, what went wrong and how we fixed it.

**The fix is not in 0.4.0.** It comes with the next version. The eight hours have not been repeated with it yet.

## What we did

```
npm run endurance -- 8 1080p60
```

- **PC:** Ryzen 7 7800X3D, Radeon RX 7800 XT, 32 GB of memory, Windows 11 Pro.
- **Picture:** 1080p60, drawn through Direct3D 11 and encoded by the graphics card.
- **Load:** a live stream and a recording at the same time, with a very busy chat on the picture.
- **Receiver:** a program on the same PC, so this says nothing about the internet, Twitch or YouTube.
- **Sources:** generated, not a real game, camera or microphone. The picture flashes white once a second, and a tone starts with every flash.

Once a minute the test checked that the stream and the recording were still running and that both files were growing. It also wrote down memory, frame rate and bitrate.

At the end it looked at 13 places in the recording and compared each flash with its tone. That shows how far apart sound and picture are. It allows sound from 40 ms before to 60 ms after the picture, and less than 20 ms of drift over the whole recording.

## What we measured

| Checked              | Result                                                          |
| -------------------- | --------------------------------------------------------------- |
| Stream and recording | Never stopped. "Connection healthy" at all 480 readings         |
| Memory               | 982 to 1042 MB. The last hour averaged 6 MB more than the first |
| Frame rate           | 49 to 59 fps, 55 on average. Not a full 60                      |
| Bitrate              | 6.4 to 7.9 Mbps, 7.3 on average                                 |
| Files                | 27 GB each for the stream and the recording                     |
| Sound and picture    | **Failed.** 21.9 ms of drift, and the limit is 20               |

Sound after the picture at each place, in milliseconds:

```
14 12 11 13 16 11 13 17 15 13 13 41 43
```

## What went wrong

Slow drift would grow a little at every place. These numbers are steady and then jump, so we searched for the moment it happened.

1. After 6 hours and 57 minutes the picture stood still for about 350 ms.
2. Sound from that moment was lost, but Vopicast stamped the next sound as if nothing was missing.
3. Sound then ran about 300 ms **before** the picture. It took around 15 seconds to come back, and settled about 28 ms later than before.

We do not know what held up the PC. The Windows event log shows nothing that explains it.

Vopicast collects sound on the same thread that draws the picture. The browser engine keeps only a little sound waiting. Our explanation is that the thread was held up, and the waiting sound was thrown away.

## How we checked that

`npm run stall` holds up that thread on purpose during a stream, once for 0.35 seconds and once for 1.8 seconds. Then it compares every flash with its tone.

| Hold-up      | Version 0.4.0                               | With the fix |
| ------------ | ------------------------------------------- | ------------ |
| 0.35 seconds | About 260 ms early, 11 seconds to come back | Within 26 ms |
| 1.8 seconds  | Still out of step when the test ended       | Within 26 ms |

The short hold-up in 0.4.0 gave the same picture as the long night, so we are confident about the cause.

## The fix

Both parts are in `app/media/engine.mjs`:

- **More room.** About a second of sound can wait now, so a short hold-up loses nothing.
- **A clock that notices.** When sound really is lost, its time jumps forward at once. Sound that is only late does not move it.

A unit test covers the clock, and `npm run stall` covers the real window. After the fix, `sync`, `smoke`, `tracks`, `stall`, `recovery`, `media-paths` and `standby` pass. `congestion` failed that day with the fix and without it: the PC was busy with another long test, and the stream never reached the bitrate the test starts from.

## What comes next

- Repeat the long run with the fix, then run 24 hours.
- Find out why the frame rate stays near 55 instead of 60.
- Repeat it on Intel and NVIDIA graphics, and with a real camera and microphone.

You can help with the last one. [Testing](testing.md) explains how to run everything.
