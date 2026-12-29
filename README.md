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

Download `Vopicast-Setup.exe` from [Releases](https://github.com/Ndeta100/vopicast/releases). It needs 64-bit Windows 11 and no administrator password. The app is new and not signed yet, so Windows may ask you to confirm.

So far it has mostly run on one PC with an AMD graphics card. Reports from NVIDIA and Intel are very welcome. Streaming to TikTok has not been tried with a real TikTok account yet, so tell us how it goes.

## Privacy

Vopicast has no server, no ads and no tracking. Your video goes straight to the service you choose. Sign-ins are encrypted on your PC. The [privacy policy](website/vopicast/privacy.html) lists everything that leaves your PC and when.

## Build it yourself

You need Windows and Node.js 22 or newer.

```
npm ci
npm start          # opens the app
npm test           # unit tests
npm run package    # installer and zip in dist
```

Continue with YouTube needs your own Google app file. [How Vopicast works](docs/guide.md) explains that, the code and every test.

## Help out

Read [CONTRIBUTING.md](CONTRIBUTING.md). Found a security problem? Please follow [SECURITY.md](SECURITY.md) instead of opening an issue.

## License

[GPL 3.0](LICENSE). Use it, change it and share it; copies you share must stay open too. Vopicast includes [FFmpeg](https://ffmpeg.org), also under the GPL. Made by Vopiqo. Vopicast is not connected to OBS, YouTube, Twitch, Facebook, OpenAI or Anthropic.
