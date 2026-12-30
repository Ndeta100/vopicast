# Vopicast broadcasting reliability and compatibility

The Windows desktop build has three native C++ helpers: a device inventory, a microphone path, and `broadcaster.exe`, which takes over a live stream when the studio window fails. It also has an offline neural microphone filter, tested choice of graphics card, a readiness check, a Direct3D compositing path and recordings with separate audio tracks. It has been tested on AMD graphics only. Intel and NVIDIA still need a run on real hardware.

## The broadcaster

`desktop/broadcast/` is a separate process. It starts with a stream that has **Keep primary stream on air** switched on, which is the default. Until it is needed it opens no screen, camera or microphone.

1. While you are live, the window tells it the format, which sources are on air, where they sit in the scene and how loud they are. The scene around them travels as two pictures: everything that does not move, and how much of the screen and camera shows through at each pixel.
2. If the window crashes, or sends nothing for five seconds, `desktop/output/output.cjs` tells the broadcaster to go. It captures the screen through Windows Graphics Capture, the camera and the encoder through Media Foundation, and sound through WASAPI, and draws with Direct3D 11.
3. Its FLV output continues the timestamps of the same connection, so the platform sees one stream. The window opens again and says **You are still live**. Resume broadcast or End broadcast decides what happens next.
4. If the broadcaster fails too, FFmpeg sends a silent standby picture for up to 60 seconds.

Measured on the AMD desktop: on air 185 to 264 ms after being told, no missing picture in the received stream after a crash, and at most 4 of 1468 compared points of the scene changed by a visible amount. Sound was 81 ms after the picture before the takeover and 52 ms before it afterwards.

**Limits.** The takeover needs a graphics card that encodes video. When the processor does the encoding, a crash ends the stream. A frozen window is only noticed after five seconds, so viewers see the picture stand still for that long. In normal use the window still draws and encodes the picture; the broadcaster is a takeover, not the everyday engine. During a takeover chat and alerts are hidden, a second platform ends, and noise suppression and echo cancellation do not run. The microphone keeps its volume, low cut, ducking and limiter. A recording goes on as a second file with the mix only. Nothing here protects against a power cut, a lost connection, or the end of the main process.

## Choosing the graphics card

`desktop/graphics.cjs` runs `broadcaster.exe --cards` and `--probe` before the window opens, only on PCs with two or more cards, and remembers the result until a card or driver changes. If the usual card cannot encode H.264 and another can, the whole app moves to that one. Fallback encoding in FFmpeg tries NVENC, Quick Sync, AMF and Windows Media Foundation in the order that fits the cards, and each has to pass a real encode first.

[OBS lists the cards without NVENC](https://github.com/obsproject/obs-studio/wiki/NVENC-support-in-OBS). The bundled FFmpeg needs NVIDIA driver 531.61 or newer. The readiness check tells an old driver and a card without an encoder apart.

## Separate audio tracks

With the option on, a recording has four tracks: Everything, Microphone, Game and PC sound, Music. Players use the first one. The window encodes each track, `app/media/mkv.mjs` packs them, and FFmpeg writes the MP4.

## Using the new paths

| Settings control            | When to use it                                                                                                      | Boundaries                                                                                                                                                                                                                          |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Refresh Windows devices     | Compare Windows input and GPU names with the app selectors.                                                         | Discovery reads names and never opens a mic.                                                                                                                                                                                        |
| Native Windows mic · WASAPI | Try this if the normal capture path misbehaves. It opens the microphone chosen under Voice, or the Windows default. | The name must match exactly one active input. Two inputs with the same name are refused, because guessing could put the wrong one on air. The helper does not follow a replacement device while live.                               |
| AI noise suppression        | Enable Voice cleanup and test the mic in typical room noise. Listen to a short rehearsal.                           | RNNoise is local, needs no GPU and replaces browser suppression. It can affect music and cannot reliably separate two speakers. Use headphones with WASAPI because that path bypasses browser echo cancellation and automatic gain. |
| Direct3D 11                 | Start a landscape camera and screen mix with the screen filling the entire frame.                                   | Uses WebGL 2 through ANGLE only on a reported D3D11 backend. Custom layouts, letterboxing, lower thirds, portrait mode and unsupported devices use the standard compositor.                                                         |

### How the media paths work

- **Audio.** `desktop/capture/wasapi.cpp` uses event-driven shared-mode capture and asks Windows to convert to mono float samples at 48 kHz. The helper duplicates mono to stereo and emits silence for silent packets. Capture runs on a Pro Audio scheduled thread and writing on another, with a quarter-second queue between them (`desktop/capture/ring.h`), so a busy app cannot stall the microphone. The desktop bridge caps outstanding packets and tears down the child on renderer loss. An AudioWorklet buffers the PCM with a 45 ms starting target before the existing Web Audio mixer. A buffer underrun adds 10 ms of reserve up to a 65 ms target per session. This trades some latency for fewer audible gaps. Measure end-to-end delay separately on real devices. The native path needs manual reactivation after input loss.
- **Cleanup.** The desktop build embeds the pinned processor and WebAssembly module from `@sapphi-red/web-noise-suppressor`. The app uses the same capture and denoise functions for source activation and mic testing. Compare peak level with the RMS reading after the first second. The controls apply to microphone input only. The package includes the processor license and RNNoise notices.
- **Video.** `app/media/d3d.mjs` blends the screen and camera textures in a shader with crop, mirroring, exposure, rounded edges and the theme border. The existing overlay and output canvas still handle final presentation. This is a hybrid path. Measure it on each GPU before assuming it saves CPU or power.
- **Continuity.** `desktop/output/continuity.cjs` parses FLV boundaries, carries timestamps across producers and repeats H.264 parameter sets on the first replacement keyframe. The broadcaster and the standby picture both go through it. The recovered window never opens a camera or mic by itself.

## Field report and first checks

An 11th-generation Core i7 laptop with 48 GB RAM and a 4 GB NVIDIA T500 showed a delayed graphics result, a missing microphone and loud background video in a recording. The controls remained responsive. The exact CPU model, drivers, selected inputs, recording and logs were unavailable. These are possible causes and repeatable checks, not a confirmed diagnosis.

| Observation                                   | What to check                                                                                                                              | How to interpret it                                                                                                                  |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------ |
| Graphics appears late                         | Open Settings and refresh Windows devices. Run the separate encoder test.                                                                  | A listed adapter can render a scene even if it cannot encode H.264.                                                                  |
| Windows lists no active audio inputs          | Check hardware mute, connections, Bluetooth profile and Windows Sound → Input.                                                             | Resolve the Windows device issue first. An unavailable inventory means the query itself failed.                                      |
| Windows sees a mic but the app cannot open it | Check Windows microphone and desktop app permissions. Turn the source off, select Default or the intended device, then test the mic alone. | A stored exact ID can become stale. Other apps or a driver can also prevent opening.                                                 |
| Test shows a signal but recording is silent   | Check the selected scene, source status, mute and mixer levels. Switch out of title or break cards.                                        | Card scenes deliberately silence mic and PC audio.                                                                                   |
| Another computer is audible                   | Record once with PC sound off, then repeat with the other computer muted or using headphones.                                              | If the noise follows that speaker, the mic is picking up room audio. Echo cancellation lacks a reference for that separate playback. |
| A video on the broadcasting PC is audible     | Mute the mic and repeat with PC audio on, then off. Check per-app sound selection.                                                         | Game mode can capture desktop audio directly. Mic filtering cannot remove sound mixed through another channel.                       |

If no mic was open, investigate every active audio source before blaming room pickup. For a first rehearsal use mains power, headphones, automatic encoding, 720p30, voice cleanup on, automatic mic gain off and PC sound off unless needed. Use a normal scene. Speak, pause and listen back. Automatic gain can raise the room noise during pauses. Check 1080p30 next and reserve 1080p60 for a measured workload. RAM capacity alone says little about sustained encoding speed.

See Microsoft's [microphone permissions](https://support.microsoft.com/en-us/windows/privacy/turn-on-app-permissions-for-your-microphone-in-windows) and [input test](https://support.microsoft.com/en-us/windows/hardware/drivers/how-to-set-up-and-test-microphones-in-windows).

## Graphics and encoding

[OBS lists the NVIDIA T500 Mobile among GPUs without NVENC](https://github.com/obsproject/obs-studio/wiki/NVENC-support-in-OBS). The laptop may have an Intel integrated GPU with Quick Sync. Verify that it is enabled and passes a real encode before recommending it. CPU encoding remains an option. A later successful result does not identify which device did the work.

- The primary path in `app/media/engine.mjs` requests hardware-preferred H.264 through WebCodecs and checks AAC and track processing too. A combined failure cannot establish that the GPU is missing. The Settings benchmark uses synthetic frames. A fast result cannot predict performance under gaming load.
- The FFmpeg live fallback in `desktop/output/hardware.cjs` prioritizes adapters found by DXGI. Intel Quick Sync ranks above an NVIDIA T500 on hybrid systems. Other encoders and CPU x264 remain available as fallbacks. Each eight-frame probe has a 4.5-second limit. Failed probes expire after 30 seconds and successes after ten minutes. Adapter names refresh after one minute. This can add startup delay on that path. The Settings benchmark does not run that sequence.
- The primary WebCodecs path checks AAC support and requires a six-frame H.264 trial before use. Results expire after five minutes on success and 15 seconds on failure. The footer identifies the active encoder path. WebCodecs cannot identify a specific vendor here. Benchmark the selected scene, resolution, orientation and bitrate while capturing and mixing. Avoid promising a vendor when the encoder API cannot identify one.

## First implementation

| Area              | Behaviour in this source tree                                                                                                                                                                                                                                                 |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Windows discovery | Settings requests an on-demand snapshot from `desktop/capture/inventory.cpp`. DXGI lists hardware adapters. Core Audio lists active capture endpoints, which can include virtual inputs. Each list distinguishes query failure from zero results.                             |
| Process boundary  | Electron launches a fixed executable through the trusted bridge. Concurrent requests share a bounded five-second query. Device names stay local. The helper does not record, select a source or change Windows defaults.                                                      |
| App device list   | Refresh also enumerates Chromium devices. The app reports refresh failure and keeps the previous list. A Windows friendly name is unsuitable as an automatic mapping to a browser device ID.                                                                                  |
| Mic diagnostics   | Test mic only bypasses the camera, measures three seconds of input and releases tracks. The combined test remains available. Permission, selection, device startup and interruption errors have separate guidance. A timed-out request releases any stream that arrives late. |
| Encoder feedback  | The benchmark reports synthetic speed or test failure. It no longer infers a missing graphics card or a guaranteed CPU fallback from a combined failure.                                                                                                                      |

Build from the repository root using the x64 MSVC developer environment and Windows SDK, or set `VOPICAST_MINGW` to the x64 MinGW-w64 compiler executable. The latter also supports cross-compilation.

```sh
node scripts/build-inventory.mjs --required
npm run preview
node --test tests/inventory.test.mjs
npx --no-install electron tests/windows-inventory.cjs
npm test
```

The build produces `inventory.exe`, `wasapi.exe` and `broadcaster.exe` in `build`. All three are packaged outside ASAR. A development preview can skip compilation if a compiler is missing. Both packaging commands require current copies. The Electron test uses an isolated profile, actual inventory and simulated mic denial. It never needs a live input. Test physical devices separately with consent. The Windows helper has been exercised on an AMD desktop with two adapters and a microphone. Repeat on the T500 laptop, including unplug/replug, disabled inputs, changed defaults, Bluetooth reconnection and privacy denial.

## Audio quality roadmap

The current mixer has browser noise suppression, echo cancellation, automatic gain, a low-cut filter, speech compression, a limiter and game ducking. Live feedback detection compares outgoing audio with delayed mic sound. That protection is limited to live sessions with cleanup enabled. It cannot isolate arbitrary voices in a local recording.

1. **Standard** — tune cleanup, compression and optional automatic gain for everyday recording. Add preflight meters, quiet-room noise measurement, a local playback sample and explicit warnings for silent or clipped audio.
2. **Studio** — add adjustable suppression, gate or expander, parametric EQ, de-esser, compressor, limiter, loudness metering and headphone monitoring. Evaluate optional isolated tracks for editing while retaining a simple mixed output.
3. **Voice isolation** — compare the implemented RNNoise baseline with WebRTC audio processing, DeepFilterNet or compatible ONNX Runtime models for stronger enhancement and NVIDIA Audio Effects only on supported devices. Measure latency, CPU usage, speech distortion and residual noise with fans, keyboards, television, music and competing speakers. Review model and redistribution licenses before shipping. Treat speaker-specific isolation as experimental.

Offer independent input testing even during camera use, smooth switching and explicit replacement selection. Preserve the current same-device recovery principle. A disconnected mic must never silently put an unrelated input on air.

## Architecture and sequencing

Keep React, Electron and JavaScript for the interface, scene controls, accounts and orchestration. Retain the existing C# helpers for screen conversion and per-app sound. Use C++ where a direct Windows API or measured timing bottleneck justifies the extra maintenance. Benchmark each replacement against the current path on the same scenes. Record CPU, memory, GPU usage, frame times, input latency, audio drift and recovery time.

| Priority | Deliverable                         | Acceptance evidence                                                                                                                                           |
| -------- | ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1        | Device discovery and precise errors | Hybrid adapter and microphone tests, unavailable devices, disconnects and privacy failures                                                                    |
| 2        | Encoder selection and preflight     | Successful real-scene recording with the chosen path and a verified fallback                                                                                  |
| 3        | Audio isolation and metering        | Controlled noisy-room samples, listening comparisons and latency measurements                                                                                 |
| 4        | Native audio prototype              | WASAPI mic and loopback capture, resampling, bounded queues and stable 48 kHz timing across device changes                                                    |
| 5        | Native video prototype              | Compare Windows Graphics Capture and Direct3D 11 compositing against the existing canvas and helper paths. Measure frame copies, HDR conversion and GPU load. |
| 6        | Broadcaster as the everyday engine  | Same scenes, chat and alerts as the window, equal or better frame times, and a UI restart that viewers cannot see.                                            |
| 7        | Endurance and release validation    | Complete the matrix below on AMD, Intel, NVIDIA and hybrid laptops, including lower-powered machines.                                                         |

The next step for the media process is to become the everyday engine: all scene drawing, including chat and alerts, and every output clock. Keep the window's path as a tested fallback during that move.

### Studio readiness and live health

Before going live, check CPU, memory, adapters, encoder, camera frames, mic level, noise floor, network capacity and recording space. Offer fixes beside failed checks. Show the recommended resolution, FPS, bitrate and verified encoder path. A local rehearsal should use the actual sources, effects and output settings. Request consent for network tests and keep private rehearsals local by default.

During output, display delivered FPS, repeated and dropped frames, encoder queue and load, memory, disk space, bitrate, network congestion, audio peaks and sync drift. Add thermal warnings where sensors are available. Explain each warning and offer a concrete action. Keep device names, account data and stream keys out of exported logs by default.

## Long-stream validation

Current safeguards include reconnect attempts, software fallback for some live failures, congestion response, shared encoding, separate destination handling, recording recovery and same-device mic recovery. A shared encoder failure can still affect multiple outputs. The earlier 1080p30 rehearsal lasted one hour. It does not certify the current GPU build for extended broadcasts. See the [release checklist](../release-checklist.md) and [test guide](../guide.md).

Add an encoder watchdog, bounded buffers, disk-space forecasting, segmented crash-recoverable recordings, memory trend monitoring, sleep prevention during output, network recovery and graceful quality reduction. Check that normal power settings return after stopping. Track audio and video against a common clock and verify perceptual sync with a repeated visual and audible cue.

| Duration   | Exercise                                                                                             |
| ---------- | ---------------------------------------------------------------------------------------------------- |
| 30 minutes | Record a normal session and play back the beginning, middle and end.                                 |
| 1 hour     | Stream a moving scene with camera, mic, game capture and busy chat.                                  |
| 4 hours    | Stream and record together. Save clips and change scenes.                                            |
| 8 hours    | Add a second destination, interrupt one receiver and reconnect devices.                              |
| 12 hours   | Run a representative production workload on mains power and inspect heat, memory and sync.           |
| 24 hours   | Exercise sustained output, disk limits, reconnection and recording recovery on a controlled fixture. |

Run `npm run soak` for the one-hour synthetic fixture. Set `SOAK_MINUTES` for duration and `SOAK_TWO=1` for two destinations. Budget disk space before extending a run. Synthetic tests need companion trials with physical devices, representative networks and authorized private platform streams. Deliberately test driver failure, disk exhaustion and process crashes only in isolated disposable sessions.

Save the build, hardware and driver versions, power mode, scene, encoder, timestamps, frame gaps, repeated frames, memory trend, reconnect outcomes and playable recording duration. Treat unplanned stops, unrecovered audio loss, unbounded resource growth, unintended mic switching and unusable recordings as release blockers. Publish results per tested configuration and avoid extrapolating one desktop's results to other machines.

## Reproducing the Windows checks

Use a fresh preview build before the Electron tests. The GPU check intentionally fails if the shader is unavailable. The audio test substitutes generated PCM at the child-process boundary. It cannot certify a physical microphone or its driver. Set `SPEECH_WAV` to a local speech fixture of at least five seconds to compare levels with suppression on and off as well.

```sh
npm run preview
npm run media-paths
npx --no-install electron tests/mic-pipeline.cjs
npm run standby
npm run takeover
npx --no-install electron tests/handover.cjs
npm run tracks
npm run readiness
npm run headset
npm run silent-game
npm run fallback
npm run endurance -- 8 1080p30
```

The endurance runner accepts 8, 12 or 24 hours and 720p30, 1080p30 or 1080p60. It uses two generated video sources, a synchronized tone, simulated chat, local RTMP and simultaneous recording in a temporary profile. It enables D3D11 and continuity and logs the compositor actually used. It never needs a real mic, camera, account or public receiver. It checks the microphone warning every five seconds. Set `SOAK_PORT` to choose another local receiver port. It samples memory, disk space, status and output sizes once a minute, checks both files continue growing and tests sync at 13 positions per file. It stops below an 8 GB disk reserve. The startup allowance is approximately 87 GB free for eight hours or 237 GB for 24 hours with one destination. Use mains power. The test inhibits display sleep while running. Successful runs remove the two large media files and retain measurements in the printed temporary directory. Failed runs leave the files for diagnosis.

### Observations on the AMD desktop

- The D3D11 check found both generated foreground and background colors in the composed frame. A one-minute 1080p60 test sampled 53–55 fps, with 0.1 ms estimated drift in the recording and −1.0 ms in the received stream. The measured FPS falls short of a sustained 60 fps claim.
- The original white-noise fixture measured −28 dBFS RMS before suppression and −50 dBFS after settling. The startup peak changed by only 1 dB. Under concurrent test load suppression sometimes fell to 1–2 dB with a 25 ms starting buffer. With a 45 ms starting buffer five consecutive trials measured −28 dBFS before and −78 dBFS after settling. These are readings for a seeded synthetic source. With locally synthesized English speech alone the RMS level moved from −22 to −23 dBFS. Speech quality and real-room isolation need listening tests.
- A local receiver stayed connected across a deliberate renderer crash, standby and manual resumption. A first run surfaced decoder warnings. Repeating the H.264 parameter sets removed those warnings on the repeated test. External streaming services still need independent validation.
- With explicit permission, the compiled WASAPI helper delivered 133,920 frames from the AMD desktop's default microphone in a three-second test window. Peak was −14.7 dBFS and RMS was −31.3 dBFS. Both duplicated channels matched. The test retained no audio. To repeat with permission, set `REAL_DEVICES=yes` for `node tests/wasapi.cjs`. These levels do not establish intelligibility, latency or laptop compatibility.
- The FFmpeg automatic hardware probe selected AMD AMF first and encoded 120 generated frames at 260 fps on the desktop. This measures a short synthetic encode only.

### Long-session failure analysis

An eight-hour 1080p30 run on 0.3.2 kept writing video after the microphone muted. The generated tone stopped at 648.8 seconds, resumed at 664.5 seconds and stopped again at 670.8 seconds. The session counters showed 655 seconds on and 28,149 seconds muted. This matches the echo guard’s temporary mute followed by a persistent mute on a second detection. Checking file growth alone missed the failure.

The guard now requires at least half a second of broadband microphone activity within six seconds before a delayed match can mute the microphone. This reduces false alarms on repeated beeps. A pure tone feeding back may go undetected. The test still runs with echo protection enabled and now reports separate flash and tone counts on a sync failure.

A second failure mode appeared on the Windows desktop. A generated game tone passed through a renderer crash with a playback device available. Later Windows listed only a microphone. Process loopback still opened, but two runs had no game tone even before the crash. When Windows lists no audio output and app audio stays silent for five seconds during streaming or recording, the studio warns the user to check playback. It keeps the selected program isolated. Repeat `npm run takeover` with active headphones or speakers.

During native takeover the extra recording branch has a 32 MiB queue limit. If disk writes fall behind, the app ends that recording and logs the reason so the publisher can keep sending. Check the original file and continuation separately after recovery.
