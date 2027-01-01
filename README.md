<img src="assets/logo.svg" width="72" alt="">

# Vopicast

**The streaming studio you do not have to learn.** A free, open-source app for Windows. Pick what you are making, check what viewers will see, and go live on YouTube, Twitch, Kick, Facebook or TikTok.

![Vopicast during a live stream, with a game, a camera and the scene buttons](website/vopicast/pictures/studio.jpg)

|                        | OBS                                        | Vopicast                                                   |
| ---------------------- | ------------------------------------------ | ---------------------------------------------------------- |
| First setup            | Build scenes and add sources yourself      | Pick Play a game, Talk to camera or Show my screen         |
| Going live             | Choose a service, key, encoder and bitrate | Continue with YouTube, or paste a key                      |
| Before you start       | You check everything                       | A checklist says what viewers will see and hear            |
| When it struggles      | Dropped-frame statistics                   | A sentence saying what to do                               |
| Chat, alerts and logo  | Browser sources from other websites        | Type your channel name, pick a picture                     |
| Two platforms at once  | A plugin or a paid service                 | Press Stream to a second platform too                      |
| Clips for TikTok       | Save, then cut in a video editor           | Press Clip: one wide video and one upright                 |
| Looking good on camera | Filters and plugins                        | One-tap looks, blur or remove your room, and lens controls |
| When you are stuck     | Search for a tutorial                      | Ask the assistant, with your own ChatGPT or Claude plan    |

OBS remains the better choice for plugins, complex layouts and large productions. Vopicast will not chase those.

## See it

|                                                                                                                                              |                                                                                                                                         |
| -------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| ![The Go live window with Continue with YouTube](website/vopicast/pictures/go-live.jpg) **Go live** with one sign-in, or paste a stream key. | ![Check my setup with its results](website/vopicast/pictures/check.jpg) **Check my setup** tests this PC and suggests the best quality. |
| ![Chat beside a live stream](website/vopicast/pictures/chat.jpg) **Chat** stays beside your stream.                                          | ![The scene editor](website/vopicast/pictures/own-scene.jpg) **Your own scenes**, made by dragging.                                     |
| ![Streaming settings](website/vopicast/pictures/settings.jpg) **Settings** in plain words.                                                   | ![The light theme](website/vopicast/pictures/light.jpg) **Light or dark**, whichever you like.                                          |

The game, the streamer and the chat in these pictures are drawn examples.

## Get it

Download `Vopicast-Setup.exe` from [Releases](https://github.com/Ndeta100/vopicast/releases). It needs 64-bit Windows 11 and no administrator password. The app is new and [not signed yet](docs/code-signing.md), so Windows may ask you to confirm.

What changed in each version is on the [Releases](https://github.com/Ndeta100/vopicast/releases) page. If you already have Vopicast, close it and run the new installer.

![The camera controls with looks, a goal and a countdown on the picture](website/vopicast/pictures/camera.jpg)

**Look the way you want.** Pick a look, soften your skin, blur or remove your room, or use a green screen. Add a goal, a countdown, your latest supporter and your links. All of it happens on your PC.

## Made for long streams and ordinary laptops

- **Check my setup** tests your graphics card, microphone and camera for real, then suggests the best quality. You find it in Go live and in Settings.
- **Graphics cards are chosen by testing them.** Some laptops have an NVIDIA chip without a video encoder, such as the T500 or MX450. Vopicast then moves to the Intel or AMD chip by itself.
- **If the window crashes, your stream goes on.** A separate C++ program takes over the same connection with your screen, camera, microphone and game sound until the window is back. Chat, alerts and AI noise suppression pause during that time. This needs a graphics card that can encode video.
- **Microphone and background sound.** In Settings, test the microphone alone. If browser capture misses it, try Native Windows mic. AI noise suppression runs locally and can reduce steady noise. Use headphones and select Only the game or Only the app to keep other videos out of the mix. A second voice in the room can still come through.
- **Direct3D 11.** Enable it in Settings for supported scenes. The studio falls back to the standard compositor when the graphics path is unavailable.
- **Separate audio tracks.** Recordings can keep your microphone, the game and the music apart for editing. Switch it on in Settings → Streaming.

[How broadcasting works](docs/broadcasting/README.md) has the details, the limits and the test results.

## How it is tested

Version 0.7.0 passed all 195 unit tests, and every release is built and opened on a clean Windows PC by GitHub before it goes out. More than 40 tests drive the real window: they crash it during a stream, cut the connection, slow down the upload, unplug a headset, and compare colors, sound and timing in the finished video.

| Tested                                          | Result                                                                                    |
| ----------------------------------------------- | ----------------------------------------------------------------------------------------- |
| The window crashes during a stream              | No picture missing. The takeover was on air after about 0.2 seconds                       |
| The window freezes                              | Noticed after 5 seconds, then the same scene goes on                                      |
| Separate audio tracks                           | Each track holds only its own sound                                                       |
| Colors in recordings                            | At most 3 of 255 off                                                                      |
| Hiding your room                                | No sign of the room in 212 checks while it started. No lost pictures at 1080p60           |
| Sound and picture over six minutes              | Never more than 13 ms apart                                                               |
| A 1080p60 game on a Radeon RX 7800 XT           | About 58 of 60 pictures a second                                                          |
| Games that take the whole screen for themselves | Work when you share the screen. Not steady yet when shared as a window                    |
| Streaming and recording for 8 hours             | Never dropped, but failed the sound check. [What we found and fixed](docs/8-hour-test.md) |
| 24-hour stream                                  | Not done. A run was stopped after 54 minutes, healthy until then                          |
| **Intel and NVIDIA graphics**                   | **Not tested yet. Your report would help most**                                           |
| **A real TikTok account**                       | **Not tested yet**                                                                        |

[Testing](docs/testing.md) lists every test, its last result and how to run it.

## Documentation

- [How Vopicast works](docs/guide.md): every feature, the code, and how to build and release it
- [How broadcasting works](docs/broadcasting/README.md): the takeover, graphics cards, audio and long streams
- [Testing](docs/testing.md): what is tested and what is not
- [The 8-hour stream test](docs/8-hour-test.md): how we did it, the bug it found and the fix
- [Code signing](docs/code-signing.md) and the [release checklist](docs/release-checklist.md)

## Privacy

Vopicast has no server, no ads and no tracking. Your video goes straight to the service you choose. Sign-ins are encrypted on your PC. The [privacy policy](website/vopicast/privacy.html) lists everything that leaves your PC and when.

## Build it yourself

You need Windows and Node.js 22 or newer. For the three C++ helpers, run these commands from an x64 Visual Studio Developer Command Prompt with the C++ build tools and Windows SDK installed, or set `VOPICAST_MINGW` to an x64 MinGW-w64 g++ executable. Development previews can run without them. Packaging needs all three.

```
npm ci
npm start          # opens the app
npm test           # unit tests
npm run smoke      # one test in the real window
npm run endurance -- 8 1080p30  # optional, 8 real hours and substantial temporary disk space
npm run package    # installer and zip in dist
```

Continue with YouTube needs your own Google app file. [How Vopicast works](docs/guide.md) explains that, the code and every test.

## Help out

Read [CONTRIBUTING.md](CONTRIBUTING.md). Found a security problem? Please follow [SECURITY.md](SECURITY.md) instead of opening an issue.

## License

[GPL 3.0](LICENSE). Use it, change it and share it; copies you share must stay open too. Vopicast includes [FFmpeg](https://ffmpeg.org), also under the GPL. Made by Vopiqo. Vopicast is not connected to OBS, YouTube, Twitch, Facebook, OpenAI or Anthropic.
