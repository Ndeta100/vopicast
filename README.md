<img src="assets/logo.svg" width="72" alt="">

# Vopicast

**The streaming studio you do not have to learn.** A free, open-source app for Windows. Pick what you are making, check what viewers will see, and go live on YouTube, Twitch, Facebook or TikTok.

![The Vopicast window](website/vopicast/pictures/studio.jpg)

|                       | OBS                                        | Vopicast                                                |
| --------------------- | ------------------------------------------ | ------------------------------------------------------- |
| First setup           | Build scenes and add sources yourself      | Pick Play a game, Talk to camera or Show my screen      |
| Going live            | Choose a service, key, encoder and bitrate | Continue with YouTube, or paste a key                   |
| Before you start      | You check everything                       | A checklist says what viewers will see and hear         |
| When it struggles     | Dropped-frame statistics                   | A sentence saying what to do                            |
| Chat, alerts and logo | Browser sources from other websites        | Type your channel name, pick a picture                  |
| Two platforms at once | A plugin or a paid service                 | Press Stream to a second platform too                   |
| Clips for TikTok      | Save, then cut in a video editor           | Press Clip: one wide video and one upright              |
| When you are stuck    | Search for a tutorial                      | Ask the assistant, with your own ChatGPT or Claude plan |

OBS remains the better choice for plugins, complex layouts and multi-track production. Vopicast will not chase those.

## Get it

Download `Vopicast-Setup.exe` from [Releases](https://github.com/Ndeta100/vopicast/releases). It needs 64-bit Windows 11 and no administrator password. The app is new and [not signed yet](docs/code-signing.md), so Windows may ask you to confirm.

So far it has mostly run on one PC with an AMD graphics card. Reports from NVIDIA and Intel are very welcome. Streaming to TikTok has not been tried with a real TikTok account yet, so tell us how it goes.

## Made for long streams and ordinary laptops

- **Check my setup** tests your graphics card, microphone and camera for real, then suggests the best quality. You find it in Go live and in Settings.
- **Graphics cards are chosen by testing them.** Some laptops have an NVIDIA chip without a video encoder, such as the T500 or MX450. Vopicast then moves to the Intel or AMD chip by itself.
- **If the window crashes, your stream goes on.** A separate C++ program takes over the same connection with your screen, camera, microphone and game sound until the window is back. Chat, alerts and AI noise suppression pause during that time. This needs a graphics card that can encode video.
- **Separate audio tracks.** Recordings can keep your microphone, the game and the music apart for editing. Switch it on in Settings → Streaming.

[How broadcasting works](docs/broadcasting/README.md) has the details, the limits and the test results.

## Privacy

Vopicast has no server, no ads and no tracking. Your video goes straight to the service you choose. Sign-ins are encrypted on your PC. The [privacy policy](website/vopicast/privacy.html) lists everything that leaves your PC and when.

## Build it yourself

You need Windows and Node.js 22 or newer. For the three C++ helpers, run these commands from an x64 Visual Studio Developer Command Prompt with the C++ build tools and Windows SDK installed, or set `VOPICAST_MINGW` to an x64 MinGW-w64 g++ executable. Development previews can run without them. Packaging needs all three.

```
npm ci
npm start          # opens the app
npm test           # unit tests
npm run endurance -- 8 1080p30  # optional, 8 real hours and substantial temporary disk space
npm run package    # installer and zip in dist
```

Continue with YouTube needs your own Google app file. [How Vopicast works](docs/guide.md) explains that, the code and every test.

## Help out

Read [CONTRIBUTING.md](CONTRIBUTING.md). Found a security problem? Please follow [SECURITY.md](SECURITY.md) instead of opening an issue.

## License

[GPL 3.0](LICENSE). Use it, change it and share it; copies you share must stay open too. Vopicast includes [FFmpeg](https://ffmpeg.org), also under the GPL. Made by Vopiqo. Vopicast is not connected to OBS, YouTube, Twitch, Facebook, OpenAI or Anthropic.
