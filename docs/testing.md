# Testing

How Vopicast is tested, what the last results were, and what nobody has tested yet.

Results below are from 29 December 2026 to 1 January 2027, for versions 0.4.0 to 0.7.0, on one PC: Ryzen 7 7800X3D, Radeon RX 7800 XT and AMD integrated graphics, Windows 11 with a 175 Hz HDR monitor.

## New in 0.7.0

Tested on 1 January 2027, after a real stream that froze at its end. The unit tests and these window tests passed: closing, report, handover, takeover, headset, first-stream, youtube, closeup and mics. In the closing test, the recorded stream went from the game straight to the break scene. The other window tests were not repeated for this version.

The tests for the next day (report, first-stream and youtube) never really opened the window again before. Now they do, and pass.

Not tested: a real microphone being plugged in, and the new answer to a closing game with a real game. What made the window freeze is not known yet; the problem log now says more about it.

## New in 0.6.0

Moving pictures, transitions, thumbnails with pictures, the fuller report and the assistant's new abilities passed the unit tests and these window tests: smoke, editor, report, plans, youtube, scenes, together, extras, motion, closing and edges. The window tests use a generated camera and stand-ins for YouTube and the assistants. The other tests below were not repeated for this version.

Nobody has tried a long stream with moving pictures yet.

## In short

| What                                               | Result                                                                                  |
| -------------------------------------------------- | --------------------------------------------------------------------------------------- |
| Unit tests                                         | 195 of 195 pass in 0.7.0                                                                |
| Tests in the real window                           | All pass, except the exclusive full-screen game, which is not steady yet                |
| Build and tests on a clean PC                      | Pass on GitHub, with Microsoft's compiler                                               |
| Six-minute 1080p60 stream                          | Passes. Sound stayed within −2 to 13 ms of the picture                                  |
| 8-hour 1080p60 stream                              | **Failed the sound check.** The stream never dropped. [The full report](8-hour-test.md) |
| 24-hour stream                                     | Not done. Stopped after 54 minutes on 30 December 2026, healthy until then              |
| Intel and NVIDIA graphics                          | **Not tested yet**                                                                      |
| Hiding the room with a real camera, or on a laptop | **Not tested yet**                                                                      |
| Lens controls on a camera you can buy              | **Not tested yet**                                                                      |
| A real camera or mic in takeover                   | **Not tested yet**                                                                      |

## Running the tests

You need Windows and Node.js 22 or newer. Run `npm ci` and `npm run preview` first, and `npm run preview` again after every change in `app`.

```
npm test                 # unit tests, a few seconds
npm run smoke            # one test in the real window
npx electron tests/handover.cjs   # tests without a short name
```

Tests in the real window start Vopicast with an empty profile in a temporary folder. Pictures and sound are generated, and streams go to a receiver on the same PC. Twitch, Google and OpenAI are replaced by stand-ins, so no account, key or money is needed. The windows are see-through, so you can go on working; set `VOPICAST_WATCH=1` to watch them. `npm run scenes` needs that for its last part, which photographs the screen. No test opens your camera or microphone unless you set `REAL_DEVICES=yes`.

Close other heavy programs first, and do not run two tests that need the full screen at the same time.

## Staying on air

| Test                  | What it proves                                                                             | Last result                                                                                                            |
| --------------------- | ------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------- |
| `npm run takeover`    | The window crashes while live and recording. A separate program takes over the same stream | Pass, also for two crashes in a row. No picture missing, back on air after 216 to 275 ms. Needs speakers or headphones |
| `tests/handover.cjs`  | The window freezes. The scene has to look the same afterwards, with sound in time          | Pass on both graphics cards. At most 4 of 1468 points differ. Sound 81 ms late before, 52 ms early after               |
| `npm run standby`     | The takeover program is missing, so viewers get a standby picture                          | Pass                                                                                                                   |
| `npm run crash`       | The protection is off. The recording still has to play                                     | Pass                                                                                                                   |
| `npm run recovery`    | The receiver disappears and comes back                                                     | Pass                                                                                                                   |
| `npm run independent` | A recording survives a stream that breaks                                                  | Pass                                                                                                                   |
| `npm run one-drops`   | One of two platforms drops. The other must not pause                                       | Pass                                                                                                                   |
| `npm run congestion`  | A slow upload lowers the quality instead of ending the stream                              | Pass. Needs a quiet PC: on a busy one the stream never reached the bitrate the test starts from                        |
| `npm run fallback`    | The graphics encoder fails during a stream, and the processor takes over                   | Pass                                                                                                                   |

`npm run takeover` plays a tone in a generated game, so Windows needs speakers or headphones to play it on. Two runs without any had no tone, before the crash as well as after. It was repeated with speakers or headphones available, and passed with sound. `npm run silent-game` checks the warning people get when there are none.

The takeover needs a graphics card that encodes video. A frozen window is noticed after five seconds, so the picture stands still for that long.

## Sound

| Test                     | What it proves                                                                        | Last result                             |
| ------------------------ | ------------------------------------------------------------------------------------- | --------------------------------------- |
| `npm run tracks`         | Each separate track holds only its own sound                                          | Pass                                    |
| `npm run game-sound`     | Two programs play. Viewers hear only the shared one                                   | Pass, after a fix. It was far too quiet |
| `npm run sync`           | Sound and picture stay together in a recording                                        | Pass, within 37 ms                      |
| `npm run stall`          | The window is held up for a moment while live. Sound must stay with the picture       | 0.4.0 fails. 0.5.0 passes, within 26 ms |
| `npm run echo`           | A mic that hears its own stream is muted                                              | Pass, muted after 11 seconds            |
| `npm run silent-game`    | A shared game is silent and Windows has no speakers or headphones. The studio says so | Pass                                    |
| `npm run headset`        | A Bluetooth headset drops out and returns                                             | Pass                                    |
| `npm run mics`           | A headset is plugged in while a webcam microphone is on. Only a click may switch      | Pass                                    |
| `npm run music`          | Music plays softly and drops while someone talks                                      | Pass                                    |
| `tests/mic-pipeline.cjs` | The Windows microphone path, with a generated signal                                  | Pass                                    |

## Picture

| Test                  | What it proves                                                                                                               | Last result                                                                                                                                                                                               |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run colour`      | Known colors look the same in the recording                                                                                  | Pass, at most 3 of 255 off                                                                                                                                                                                |
| `npm run hdr`         | Bright parts of HDR games keep their detail. Needs an HDR screen                                                             | Pass                                                                                                                                                                                                      |
| `npm run game`        | A 1080p60 game with a camera on top                                                                                          | 58 fps in the stream, about 179 fps in the game                                                                                                                                                           |
| `npm run usage`       | Memory and processor use at each stage                                                                                       | Pass, 939 MB while recording 1080p60                                                                                                                                                                      |
| `npm run media-paths` | The Direct3D drawing path and the noise filter                                                                               | Pass                                                                                                                                                                                                      |
| `npm run camera`      | Looks, a hidden room, green screen, borders and things on screen. The camera is a NASA photo in front of a pink wall         | Pass. None of the wall in 212 checks while the detector started, and no lost pictures, also while the window is minimized                                                                                 |
| `npm run lens`        | Exposure and focus are set, remembered and given back to automatic, on Chromium's own test camera                            | Pass                                                                                                                                                                                                      |
| `npm run touch`       | A dark camera that sends unfinished pictures, dragging and resizing with the mouse, and tall pictures without empty space    | Pass. The camera is asked for 720p by itself, and dragged things land within 6 pixels of the mouse                                                                                                        |
| `npm run cameras`     | Drawn cameras that are blocked, busy, missing, silent, frozen, covered or unplugged; five shapes of camera and six of screen | Pass                                                                                                                                                                                                      |
| `npm run edges`       | A drawn, very wide game with a button at its far left: it comes into view, stays, and gives way to the choice of the person  | Pass                                                                                                                                                                                                      |
| `npm run sizes`       | Nothing is cut off or covered in windows from 800 × 520 to 3840 × 2112                                                       | Pass                                                                                                                                                                                                      |
| `npm run monitors`    | Two made-up monitors: clear names, the right one is shared, and unplugging it never shows the other                          | Pass, not tried with two real monitors                                                                                                                                                                    |
| `npm run closing`     | A full-screen game closes. Viewers must not see the desktop                                                                  | Pass                                                                                                                                                                                                      |
| `tests/black.cjs`     | A window that viewers would see as black is noticed                                                                          | Pass                                                                                                                                                                                                      |
| `tests/exclusive.cjs` | A game that takes the whole screen for itself                                                                                | **Not steady.** Shared as a screen, or started first, it passes. Shared as a window it passed in some runs. Mostly Windows did not give the test game the screen, and one run had about a second of black |

## Going live and everything around it

These all pass.

| Test                                                    | What it proves                                                        |
| ------------------------------------------------------- | --------------------------------------------------------------------- |
| `npm run smoke`                                         | Recording, protected storage and a local stream                       |
| `npm run first-stream`                                  | A newcomer's first stream, and coming back later                      |
| `npm run readiness`                                     | Check my setup, with a generated microphone and camera                |
| `npm run youtube`, `twitch`, `tests/tiktok.cjs`         | Signing in, going live and ending, against stand-ins                  |
| `npm run together`                                      | A wide and an upright stream at once                                  |
| `npm run scenes`, `editor`, `extras`                    | Scenes, your own scenes, logo, music, chat and alerts                 |
| `npm run report`                                        | The report after a stream                                             |
| `npm run talk`, `tests/plans.cjs`, `assistant-live.cjs` | The assistant, both sign-ins, and that it asks before ending a stream |
| `npm run switch`, `motion`                              | Switching windows, and smooth animations                              |
| `tests/windows-inventory.cjs`                           | The list of Windows devices                                           |
| `npm run packaged`                                      | The finished app opens, not only the source code                      |

## Choosing a graphics card

Unit tests cover a laptop with an NVIDIA T500 and Intel graphics, an NVIDIA driver that is too old, a card without an encoder, and PCs with one or no card. In the real window, the switch was tested between the two AMD chips of the test PC. Encoding was tested through AMD's own encoder, Windows Media Foundation and the processor. NVIDIA's and Intel's encoders have only been tested for how Vopicast reacts when they are missing.

## Long streams

```
npm run soak                       # one hour
npm run endurance -- 8 1080p60     # 8, 12 or 24 hours
```

Both stream and record at once, with a very busy chat, and check that nothing stops, that memory does not keep growing and that sound stays with the picture. The 8-hour run needs about 87 GB of free space, the 24-hour run about 237 GB. The files are deleted when it passes.

| Run                | Result                                                                                                                                  |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------- |
| 6 minutes, 1080p60 | Pass. 55 to 59 fps, memory 1003 to 1029 MB, sound −2 to 13 ms after the picture                                                         |
| 1 minute, 1080p60  | Two of three runs pass with 0.5.0. In the third, sound moved from 4 to 15 ms after the picture, which this strict check counts as drift |
| 8 hours, 1080p60   | **Failed.** Never dropped, 49 to 59 fps, memory 982 to 1042 MB. Sound drifted 21.9 ms, and the limit is 20                              |
| 8 hours, 1080p30   | Not done. Stopped by us after 3 hours 32 minutes, healthy until then                                                                    |
| 24 hours, 1080p30  | Not done. Stopped by us after 54 minutes, healthy until then                                                                            |

[The 8-hour stream test](8-hour-test.md) explains how it was done, the bug it found and the fix.

## On GitHub

Every pull request, every change on `main` and every release is built on a clean Windows PC: code style, known security problems, unit tests, the installer, opening the finished app, and `smoke`, `first-stream`, `editor`, `touch`, `tiktok`, `twitch`, `recovery`, `plans` and `crash` in the real window. That PC has no graphics card, sound card or screen for games, so the other tests run by hand before a release.

## Help us test

Reports from Intel and NVIDIA PCs help most. Install the newest version, press **Check my setup**, and [tell us](https://github.com/Ndeta100/vopicast/issues/new/choose) your graphics card and what it said. Never include your stream key.
