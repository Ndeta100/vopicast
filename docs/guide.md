# How Vopicast works

For people who want the details. The [README](../README.md) is the short version.

## Plan

Every item should make streaming simpler or safer. If it needs explaining, it needs redesigning.

### 1. Never ruin a stream

- [x] Git history to make every change reversible
- [x] Camera overlay keeps its full frame rate over a still screen
- [x] Losing a camera no longer interrupts viewers who can still see the screen
- [x] Retries renew after 30 stable seconds, and network trouble no longer abandons the graphics card
- [x] Closing while live asks first, then really closes
- [x] Recording and streaming run separately, so an outage does not break the recording
- [x] The display stays awake during output
- [x] A separate program keeps the stream on air when the window crashes or freezes

### 2. Easier than OBS

- [x] One-click setup for games, camera and screen sharing
- [x] Twitch, YouTube and Facebook presets with directions to the stream key
- [x] TikTok, with an upright picture: camera on top and game below, or the camera over the game
- [x] Continue with YouTube: title, description, thumbnail and who can watch, without a key (needs the Google file below)
- [x] Checklist of what viewers will see and hear
- [x] Plain-language warnings when the connection or PC falls behind
- [x] Scene and microphone shortcuts that work inside a game
- [x] Preview pictures in the screen picker
- [x] Scenes for games, chatting and tutorials, with a layout for each
- [x] Your own scenes, arranged by dragging or made by the assistant
- [x] HDR games in their real colors, game sound by default, and a hidden desktop when the game closes
- [x] A note on the picture whenever nobody can hear you
- [x] Fill, zoom and drag for very wide screens, and no studio inside the studio
- [x] Continue with Twitch: confirm a code once, then no stream key (needs the Twitch app below)
- [x] Two platforms at once, with a wide and an upright picture when they need it
- [x] Lower quality automatically when the connection struggles, then recover
- [x] Check my setup: tests the PC, microphone and camera, and suggests the best quality

### 3. Lighter on the PC

- [x] Encode once with the graphics card instead of VP8 and then H.264
- [x] Use that same encode for the recording
- [x] Save recordings as MP4
- [x] Redesigned window without costly blur effects

### 4. Worth staying for

- [x] Alerts, chat and a logo, without building layouts
- [x] Several songs, shuffle, and quiet music in every scene that drops while you talk
- [x] Clips of the last 15, 30 or 60 seconds, with an upright copy for TikTok and Shorts
- [x] Your own pictures in scenes
- [x] YouTube chat inside Vopicast
- [x] Sound from only the game, so notifications stay private
- [x] An assistant, powered by Claude or OpenAI, that sets things up when asked
- [ ] Follower alerts, and chat from Facebook and TikTok (these need a sign-in)
- [x] Separate audio tracks in recordings, for editing
- [ ] Audio sync adjustment

### 5. Release

- [ ] NVIDIA and Intel testing, real platform tests, and 8-hour and 24-hour runs
- [x] Logo, icon and a one-click installer
- [x] Every change is tested and built on a clean Windows PC by GitHub
- [x] An error log that stays on your PC
- [ ] Signed installer (the build is [ready for a certificate](code-signing.md)) and automatic updates

## About this build

Windows x64 desktop studio with local MP4 recording and live H.264/AAC output. Use the installer, or extract Vopicast-Windows-x64.zip and open Vopicast.exe. Both are unsigned for now.

## First session

1. Use the sun or moon button to switch between light and dark. Vopicast remembers this choice.
2. Open Go live and press Check my setup first. It takes about half a minute, stays on your PC and offers the best quality. To test only your devices, open Settings, choose them and use Test camera and mic. This local check reports frame dimensions, frame count and audio signal. It releases both devices after the check.
3. Choose 1080p30 to start. Add a screen and camera, then enable the microphone. Check the meters. Game sound is on for games. Viewers hear only the game or app you share, unless you choose Everything under Sources.
   Any shape of screen works. Very wide screens fill the picture and lose their sides, and laptop screens that are a little taller than a stream, such as 1920 × 1200, lose a thin strip at the top and bottom. When a game keeps a score or button at an edge that is cut, viewers see more of the screen by themselves, with soft bands no larger than needed. **Show the edges** under Sources sets this by hand. Drag the picture to choose the part, or press **Show whole screen**. Upright and 4:3 screens and single windows are shown whole.
4. Pick Games, Chatting or Tutorials above the scenes to get scenes with names that fit. Customize the opening, break and goodbye cards independently. All title cards silence the microphone and PC sound, and a note on the picture says so while you are live. Press 1 through 9 to select an available scene while Vopicast has focus. Inside a game, hold Ctrl + Shift and press F with the number on the scene, such as F5 for scene 5. Ctrl + Shift + F10 mutes the microphone and Ctrl + Shift + F11 saves a clip. Settings can turn these off. An ultrawide display fills the picture by itself, with its sides cut. Use Show whole screen to keep the entire picture over a soft background, or Fill the picture to crop the sides. Drag the picture to choose the part viewers see, or use Screen zoom for more detail. Vopicast leaves its own window out of screen sharing; Settings can turn this off.
5. Record a sample, stop and play the MP4. Desktop recording writes directly to disk in fragments, so it stays playable after a crash. The browser version saves WebM, so download it before closing.
6. Set visibility at the destination before pressing Start stream. The stream can publish immediately. Check platform reception separately. Switch screen keeps your current feed until the next window opens. Keep target windows visible and sensitive content off the captured screen.

## Check my setup

Find it in Go live and in Settings › Streaming. It tests how fast your graphics card encodes each quality, how loud your room and your voice are, how many pictures your camera delivers, and how much memory, processor and disk space is free. Then it suggests a quality, and **Use these settings** applies it. If something is wrong it says what to do, for example update an NVIDIA driver that is too old. Nothing is recorded or sent. **Test my upload** is a separate button, because it sends random data to Cloudflare for a few seconds.

## Separate audio tracks

Turn on **Separate audio tracks in recordings** in Settings › Streaming. A recording then has four tracks: Everything, Microphone, Game and PC sound, and Music. Players use the first. Editing programs such as DaVinci Resolve show all of them, so you can lower the game without touching your voice. It needs a graphics card that encodes video.

## When something breaks

If the window crashes, Vopicast finishes the recording, opens the window again and says what happened. A stream to your main platform goes on meanwhile, because a separate program takes it over (see [broadcasting](broadcasting/README.md)). A second platform ends. Faults are written to `problems.log` in the settings folder without keys, server addresses or your Windows user name, and never sent. Settings opens the file. `npm run crash` breaks the window on purpose and checks all of this.

## New versions

At the start, Vopicast asks GitHub for the newest version and offers it, but not while you are live. Settings can turn this off. The Microsoft Store updates its own copy.

## HDR games

Ordinary screen capture cuts everything brighter than normal white off to plain white, so HDR games look washed out. On an HDR screen Vopicast starts `screen-helper.exe`, which captures the full picture and converts it on the graphics card. Dark and middle tones stay as the game made them, and highlights keep their detail. Pictures without HDR are not changed. If the helper cannot run, the ordinary capture stays.

The helper also notices when a full-screen game closes, so viewers see your break scene instead of your desktop. Its source is in `desktop/capture`. `npm run preview` builds it with the C# compiler that is part of Windows, so nothing has to be installed.

## Sound from only the game

With **Only the game**, viewers hear the program you share and nothing else: no notifications, calls or music from other apps. When you share your whole screen, Vopicast follows the game that fills it, and is silent until there is one. If that takes longer than 20 seconds while you are live, it offers to share all sound. `screen-helper.exe sound` records the program through Windows (process loopback), without touching the game.

## Which microphone viewers hear

Vopicast uses the microphone that Windows has set as its default, unless you choose another one in the Audio mixer or in Settings. You can switch while you are live, and a muted microphone stays muted. The Audio mixer says so when it is the one in your webcam, which also hears the room. Plug in another one and Vopicast offers it, but it never switches by itself.

## Zoom in to read

A large monitor is made smaller to fit a stream, and then its words are too small for viewers. Press **Zoom in to read** under Sources, or Ctrl + Shift + F12 in any app, and half of the screen fills the picture, around the mouse. The picture follows when the mouse leaves its middle. Press again to zoom back out. With a single window shared, it zooms in on the middle.

## Clips

While you share, stream or record, Vopicast keeps the last 30 seconds in memory as finished video. Press **Clip**, or Ctrl + Shift + F11 inside a game, to save them. You can keep 15 or 60 seconds instead. The upright copy puts your camera above the middle of the game, for TikTok and Shorts. Clips go to Videos › Vopicast › Clips and are never uploaded.

Clips need a graphics card that encodes H.264. The buffer has a fixed size: 30 seconds at 1080p60 add about 100 MB while you share. Turning off "Keep the last moments ready" gives that back.

## Two platforms at once

In Go live, press **Stream to a second platform too**. If one is wide and the other upright, as with YouTube and TikTok, each gets its own picture: scenes that only exist in one shape show the main scene in the other. Platforms with the same shape share one encode, at the lowest bitrate either accepts. Each connection stands alone, so when one drops, the other never notices.

Your upload has to carry both; the Go live window shows how much that is. Read each platform's own rules on streaming to several at once before you do it.

## Your own scenes

Press New scene above the scenes. Start from a ready layout, then drag pieces and pull their corners. Edges and middles snap into line; hold Alt to place freely. Arrow keys move the chosen piece and Delete removes it. A scene can hold your screen, camera, chat, pictures, text and color boxes over one of the backgrounds or any color. Up to 12 scenes are kept, and they appear for every kind of stream.

The assistant makes and changes the same scenes. Ask for example for "me big on the left and chat on the right", or "make the text in Interview larger". It asks before changing a scene viewers can see, and before deleting one.

## Pictures that move

Add Picture takes stills, GIFs, animated WebP, and MP4 or WebM videos without their sound, up to 60 MB each. Use them in your own scenes, or as the background of a title card under Customize. Pictures, text and color boxes can also move gently: Float, Pulse or Drift.

Only one picture of an animation is in memory at a time, and nothing moves while it is not shown. Large videos still cost work, so prefer 1080p or less.

Under Settings › Look, **Change between scenes** sets the transition. Automatic picks a color sweep around title cards, a zoom to and from the full camera, and a short fade otherwise. When a closed game brings up the break scene, it appears at once.

YouTube thumbnails are always still. Design one can place your camera, your stream or one of your pictures beside or behind the words.

## After a stream

The report shows how long you streamed, pictures per second, upload, skipped pictures, your microphone, the game sound, and how busy the processor and graphics card were with every program together. It lists interruptions and up to four things to change next time. During a stream, Vopicast says once when viewers can hardly hear your game or your voice, with a button that raises it. All of this stays on your PC.

## More than one monitor

Vopicast shares one monitor at a time. Choose it from the pictures in the list; the main one is marked, and each shows its size. **Switch screen** changes to another while you are live, without a gap.

A good setup is the game on your main monitor and Vopicast with the chat on the other. Viewers only see the monitor you share, and Vopicast hides itself there too. With **Only the game**, sound comes from the game that fills the shared monitor.

If the shared monitor is unplugged or switched off, sharing ends after three seconds and Vopicast says so. It never moves to another monitor by itself, because something private could be on it. Showing two monitors in one picture is not possible yet.

## How you look on camera

Turn the camera on and the **Camera** panel appears under Sources. The big picture is the preview.

- **Look**: eight ready-made looks. Fine tune has contrast, color, warmth, tint, sharpness and smooth skin. Camera light brightens a dark picture by itself.
- **Background**: Blur softens your room and Remove cuts you out, so you stand in front of your game. Green screen is for a real cloth; Match my cloth reads its color from the two top corners. Without a cloth, use Remove; Vopicast says so when it sees none.
- **Frame**: zoom, position, mirror, size, shape, border color and width, and a soft shadow.
- **Lens**: exposure, white balance and focus of the camera itself. Only what your camera offers is shown, and it is remembered for each camera. Many built-in laptop cameras offer nothing here.

Drag the camera on the picture to move it, pull its corner to resize it, and scroll over it to zoom. When the camera fills its place, dragging chooses which part viewers see.

Some camera pictures end too early, and the bottom turns into vertical stripes. Vopicast cuts that part off. If its height keeps changing, a slow USB connection is likely, so Vopicast tries 720p once and goes back if that does not help. If it is always the same height, the camera itself does it, and its size stays as you chose. The check is in `app/media/torn.mjs`. `REAL_DEVICES=yes npx electron tests/camera-path.cjs` opens your real camera for a few seconds and counts such pictures; nothing is shown or saved.

### When a camera does not work

| What Vopicast says               | What it means                                                                                   |
| -------------------------------- | ----------------------------------------------------------------------------------------------- |
| Windows blocks the camera        | The privacy switch of Windows is off. The button opens the right page                           |
| Close other apps that may use it | Teams, Discord, OBS or the maker's own app may hold the camera                                  |
| The camera you chose is missing  | It is unplugged. One click uses another camera; Vopicast never changes to another one by itself |
| Your camera only sees black      | Its cover is closed, the room is dark, or it is a virtual camera whose program is not running   |
| Your camera stood still          | Vopicast started it again, once. If it stops again, unplug it and plug it in                    |
| Your camera sends few pictures   | Below 13 a second. Most often the room is dark and automatic exposure slows the camera down     |

While you are live or recording, a camera that was unplugged comes back by itself when it returns within a minute. With several cameras, choose one at the top of the Camera panel, also while live. Infrared cameras for signing in and virtual cameras come last in the list, so Default does not pick them.

Finding you in the picture happens on your PC with a small model that comes with the app. Nothing is downloaded or sent. Until it knows where you are, Blur softens everything and Remove shows nothing. Very fast moves can show a little of the room at your edges, so do not rely on it for real secrets.

If the window crashes while your room is hidden, viewers see your screen but **not your camera**, because the program that takes over cannot hide a room. With a look and no hidden room, the camera stays and keeps its colors; sharpness and smooth skin pause.

The drawing is in `app/media/look.mjs`, the values in `looks.mjs`, and the detector in `person.mjs` and `person-worker.mjs`.

## The right picture for each platform

| Platform | Picture                     | Most video data Vopicast sends                                                                      |
| -------- | --------------------------- | --------------------------------------------------------------------------------------------------- |
| Twitch   | Wide                        | 6,000 kbps                                                                                          |
| YouTube  | Wide, or upright for phones | What the chosen quality needs                                                                       |
| Kick     | Wide                        | 8,000 kbps, [Kick's own limit](https://help.kick.com/en/articles/7066931-how-to-stream-on-kick-com) |
| Facebook | Wide                        | What the chosen quality needs                                                                       |
| TikTok   | Upright, 30 fps             | 4,500 kbps                                                                                          |

Choosing a platform in Go live sets this. With two platforms of different shapes, each gets its own picture.

In a tall picture the camera is on top and the game fills the rest, down to the lower edge. Drag the line between them. **Camera › Frame › Over the game** lets the game fill everything, with your camera floating over it. **Show whole screen** puts the screen on top and you below it. **Phone view** shows roughly where phone apps put their buttons and comments; only you see it. TikTok publishes no exact sizes for this.

## Things on the screen

Drag the countdown, goal, supporter, links, logo, channel label and chat anywhere on the picture. Pull the corner dot to resize. Lines appear at the middle and the edges; hold Alt to ignore them. Arrow keys move the chosen one, and a double-click puts it back. The wide and the tall picture remember their own places. The code is in `app/media/spots.mjs` and `app/components/Handles.jsx`.

**On screen** in the Controls tab has a countdown, a goal, your latest supporter and your links. They show in every scene. With your Twitch channel connected in Chat, the goal counts new and gifted subs by itself, and the latest supporter changes with each sub, gift, cheer or raid. Renewals do not count towards the goal. On YouTube, Facebook, Kick and TikTok you change the numbers yourself. If the window crashes, the countdown disappears and the rest stays as it was until the window is back.

## Logo, music, chat and alerts

- **Logo**: press Logo under Extras and pick a picture. It appears on every scene. Choose a corner and drag the slider for its size.
- **Music**: press Music and pick up to 40 songs. They play one after another, or shuffled, on Starting soon, Be right back and Stream ending while you stream or record. "Also play softly in every scene" keeps them on under your game, and lowers them while you talk. Press play to listen first. Use music you have the right to stream; the panel links to two places to start. Vopicast includes no songs, because no licence we found allows passing them on inside an app.
- **Chat**: open the Chat tab and type a Twitch channel name. Vopicast reads public chat without signing in and can never post. Show chat on stream draws the latest messages over the picture. Messages removed by a moderator disappear from the stream too.
- **YouTube chat**: paste the link of your stream, or stream with Continue with YouTube and it opens by itself. This is YouTube's own chat page in a closed-off frame. Asking YouTube for the messages instead would use up the daily limit all users share within hours, so YouTube chat cannot be drawn on the stream. Reply in your browser opens it where you are signed in. Private streams have no chat to show.
- **Alerts**: new subs, gifts, cheers and raids appear at the top of the stream with a soft chime. Press Test to see one. Twitch does not publish followers this way, so there are no follower alerts.

The chosen logo, pictures and songs are copied into the app's own storage, so moving the originals does not break them. Twitch allows this kind of anonymous reading but does not document it, so it could change.

## Assistant

Open the Assistant tab and use the plan you already pay for:

- **Continue with ChatGPT** signs in with your browser. You chat inside Vopicast, and answers count towards your ChatGPT plan. This follows OpenAI's [ChatGPT plan usage](https://developers.openai.com/siwc/token-sharing-open-source) rules for open-source and locally hosted apps. A paid version of Vopicast would need OpenAI's approval first.
- **Connect my Claude app** installs a small extension in the [Claude app](https://claude.ai/download). You chat there, and Claude controls Vopicast. Anthropic [does not allow](https://code.claude.com/docs/en/legal-and-compliance) other apps to offer Claude sign-in, so the chat cannot be inside Vopicast.
- **Use an API key instead** takes a [Claude](https://platform.claude.com/settings/keys) or [OpenAI](https://platform.openai.com/api-keys) key and bills each question to that account.

- It can change scenes, sources, volumes and settings, start and stop recordings, and open the right window. It can only use the actions listed in `desktop/assistant/tools.cjs`.
- It can start a stream only after you press Yes. While you are live, it also asks before turning on a source, unmuting, showing the room behind you, deleting a scene, or ending the stream. For everything else it also asks while you are live, until you choose **Act without asking me** in its menu.
- It can remember what you tell it about you, such as your links and how you like to write. You can read and change that under About you in the stream details.
- The company you choose receives what you type and the studio settings, including your titles, your links, what is under About you, and the numbers of your last stream report. It never receives your picture, sound, chat, window names or stream key.
- Keys and sign-ins are encrypted for your Windows account and stay out of the window's code. Disconnect deletes them and ends the ChatGPT session.
- The Claude app reaches Vopicast through a private Windows pipe with a pass that changes on every start. It is closed unless you connect the Claude app, and nothing listens on the network.
- Vopicast uses `claude-opus-5-6` or `gpt-6.2-sol`; both names are in `desktop/assistant/providers.cjs`. Claude requests allow a second Claude model to answer if a safety check stops the first. Claude Opus 5.6 requires 30-day data retention, so it does not work for organizations with zero data retention. OpenAI is asked not to store responses.

## Output and credentials

The graphics card encodes the picture once through WebCodecs. The stream and the recording share that encode, and FFmpeg only packages it. If the card has no H.264 encoder, or it fails during a stream, Vopicast falls back to the browser recorder with FFmpeg and x264 on the processor. You can choose Processor in Settings.

When the upload falls behind, the bitrate drops in steps to a minimum of 1 Mbps and recovers after 20 clear seconds. If more than five seconds are waiting, the stream skips to the present. A recording made during a stream has the same quality as the stream.

On a Ryzen 7 7800X3D with a Radeon RX 7800 XT, a 1080p60 game test used about 108% of one core, compared with 224% before this change. Those figures include the shared graphics process that also draws the test game. Simultaneous recording added no measurable load.

Live video targets 3.5, 5.5 or 8 Mbps at 720p30, 1080p30 or 1080p60. The Twitch preset is limited to 6 Mbps. Audio targets 192 kbps stereo AAC at 48 kHz. Actual quality depends on source, available compute and upload capacity.

On a detected output failure, Vopicast can retry after 2, 4 and 8 seconds with fresh capture headers. Thirty stable seconds restore all three retries. It changes to software encoding after an encoder fault or on the last retry. A retry creates a new connection. Platforms can end events during gaps. Stop output cancels a pending retry. Recording can run at the same time as a stream and continues through an outage. Automatic recordings go to Videos › Vopicast.

Choose Other for a custom RTMP or RTMPS destination. Remember stores the key of each platform, encrypted for the Windows account. Other programs under the account may access it. Avoid sharing process listings as FFmpeg includes the key in its command line.

Continue with Twitch uses the [device authorization flow](https://dev.twitch.tv/docs/authentication/getting-tokens-oauth/) and asks only for channel:read:stream_key. The sign-in is stored encrypted, and each renewal replaces the last one. The key is fetched for every stream, stays out of the window's code and only goes to Twitch's fixed [ingest endpoint](https://ingest.twitch.tv/ingests). Sign out deletes the sign-in and asks Twitch to end it.

## Development

Use Node.js 22 LTS on Windows. Run npm ci and npm start or use Start Vopicast.cmd. The first launch needs internet access.

| Directory         | Responsibility                                                                                                                   |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| app/studio        | How the studio behaves. `Studio.jsx` connects one hook per job: options, sources, outputs, extras, chat, assistant and shortcuts |
| app/components    | What you see. Components show state and pass on clicks                                                                           |
| app/media         | Picture and sound: scenes, sample drawings, overlay, slates, mixer, encoder, outputs and stored files                            |
| app/chat          | Twitch chat reader and the address of YouTube's chat page                                                                        |
| app/styles        | One stylesheet per part of the window                                                                                            |
| desktop           | App start and `bridge.cjs`, the only door between the window and the PC                                                          |
| desktop/window    | Window frame, screen picker, shortcuts and status file                                                                           |
| desktop/broadcast | The C++ program that takes over a stream when the window fails                                                                   |
| desktop/capture   | HDR pictures, sound from one program, and noticing when a game opens or closes                                                   |
| desktop/output    | FFmpeg, encoder choice, recording, streaming and clips                                                                           |
| desktop/accounts  | Encrypted storage, saved stream keys, and signing in to YouTube and Twitch                                                       |
| desktop/assistant | ChatGPT sign-in, Claude and OpenAI connections, the link to the Claude app, and the list of allowed actions                      |
| integrations      | The extension for the Claude app                                                                                                 |
| scripts           | Standalone preview and Windows package builder                                                                                   |
| tests             | Unit, device, capture, recovery and protocol checks                                                                              |

To add or rename a built-in scene, edit `app/studio/scenes.mjs`. The format of people's own scenes is in `app/media/layouts.mjs`. To add a setting, put its default in `app/studio/options.mjs`. To let the assistant change it, add it to `settings` in `app/studio/actions.mjs` and to the list in `desktop/assistant/tools.cjs`. A test fails if the two lists differ.

Run npm run preview for Vopicast.html, build/assistant.cjs and build/Vopicast.mcpb, npm run dev for Next.js on port 5310, npm run build for static export and npm run format for Prettier. npm run package makes the installer and the zip. It needs a C++ compiler, see [broadcasting](broadcasting/README.md). The archive excludes profiles, tokens, recordings and test files.

### Verification

[Testing](testing.md) has every test with its last result. In short:

- npm test runs the unit tests. Stand-in servers replace Claude and OpenAI, so no key or money is needed.
- npm run takeover crashes the window during a stream and checks that viewers keep the picture and the sound. tests/handover.cjs does the same with a frozen window.
- npm run readiness runs Check my setup, and npm run tracks checks each separate audio track.
- npm run extras checks the logo, music, chat, alerts and assistant in the window and in a finished recording, that the assistant asks before ending a live stream, and both the ChatGPT and Claude app connections.
- npm run headset drops a Bluetooth microphone mid-recording and checks it returns in sync, and that no other microphone is ever opened.
- npm run hdr shows a picture up to five times brighter than normal white and checks that every step stays visible to viewers. It needs a screen with Windows HDR on.
- npm run colour compares known colours with the recording. Run it with Windows HDR on and off. COLOUR_SOURCE=screen tests whole-screen capture.
- npm run soak streams and records for an hour at 1080p60, with a game window shared and 100 chat messages a second, and checks interruptions, memory and sound sync. SOAK_MINUTES shortens it, and SOAK_TWO=1 adds a second platform. NO_SCREEN=1 lets it and npm run usage work where no screen is attached.
- npm run first-stream follows a newcomer on YouTube: get a key, go live, check the page, and come back later with the key still saved. The stream goes to this PC.
- npm run youtube follows the whole Continue with YouTube trip against a stand-in for Google: sign in, details, thumbnail, going live, changing the title, ending, and coming back.
- npm run together streams wide to one place and upright to another at once, with a picture in the scene and a clip saved on the way, and checks every file. It needs a graphics card.
- npm run one-drops breaks one of two streams and checks that the other never pauses.
- npm run twitch follows Continue with Twitch against a stand-in: the code, the key, going live and signing out.
- npm run music checks quiet music under a scene, that it drops while someone talks, and that the next song starts.
- npm run game-sound runs two programs that both make a very soft sound, and checks that viewers hear only the shared one.
- npm run echo goes live with a mic that hears its own stream, and checks that the mic is muted.
- npm run usage prints memory, processor use and frame timing at each stage of a session, and fails if a limit is broken.
- npm run fullscreen records a game that takes the whole screen for itself, and checks the offer to share the whole screen when a window looks black. It takes over the main screen for a few seconds. EXCLUSIVE_SOURCE=screen and EXCLUSIVE_FIRST=1 try the other ways round.
- npm run smoke checks recording, protected storage, status sharing and local RTMP. Set VOPICAST_TEST_SECONDS=3600 for a long synthetic run with a moving timecode.
- npm run switch uses two generated windows to check switching, cancellation and reconnection.
- npm run recovery checks reconnection after a forced local receiver outage.
- npm run independent checks one-click setup, shortcuts, a recording that spans an outage, and closing while live. `npm run sync` measures sound against picture, `npm run congestion` throttles the upload, and `npm run fallback` breaks the graphics encoder during a stream. All use loopback and temporary profiles.
- Settings contains the manual physical device check. Use a private platform rehearsal before relying on live output.

### Other MCP clients

`build/claude-app.cjs` is a standard stdio MCP server, so other local clients can use it with your own plan too. Press Connect my Claude app once to open the connection, then for example:

```
claude mcp add vopicast -- node C:\path\to\vopicast\build\claude-app.cjs
```

Run the client on Windows. WSL cannot reach the connection.

## Gameplay validation

Use Settings → Live output → Can this PC handle… on each computer. It encodes generated pictures as fast as possible and compares the speed with the chosen quality. It does not include a running game.

For the windowed game fixture run `npm run game` from Windows. This opens a 1920 × 1080 WebGL lane game, sends the window plus an animated camera overlay and test tones to a local RTMP receiver on port 19477 and prints its temporary folder. No camera, microphone or system sound is used in this fixture. Set GAME_TEST_MS=60000 for a minute of steady motion. Once it finishes, run `python scripts/analyze-game.py PATH_TO_GAME.flv` with FFmpeg and ffprobe on PATH. The analyzer reads the frame identifier strip from decoded video and measures attenuation of the 330 Hz game tone while the 660 Hz voice tone is present. It requires a 1080p60 capture and checks for at least 45 distinct frame changes per second, 900 frames total and 3 dB of game attenuation.

`npm run devices` briefly opens the physical camera and mic, and only with REAL_DEVICES=yes. It returns dimensions, frame count, sample rate and peak signal level without saving or transmitting media. The live mic meter shows the channel peak before master compression. Voice cleanup requests device processing, adds an 80 Hz high-pass filter and compresses louder speech. Turn off automatic gain when using an external preamp that already controls gain.

Vopicast asks Windows for the picture (Windows Graphics Capture). It never loads code into a game, which is what anti-cheat systems look for, so there is nothing for them to block and no add-on to install. A Direct3D 11 test game in exclusive fullscreen records correctly, shared as a window or as a screen, started before or after sharing. Individual games have not all been tried.

If a shared window stays black for about six seconds, Vopicast says so and offers **Share whole screen**. If that is black too, set the game to borderless window mode. Windows that ask Windows to hide them, such as protected video, stay black on purpose.

On Windows 11 24H2 or later, captured pictures stay on the graphics card (desktop/performance.cjs). Older versions use the normal path. While the window is minimized, scene previews and sound meters rest and the stream carries on.

A monitor's refresh rate limits how many different pictures Windows hands over. At 175 Hz that is about 57 a second for a 60 fps stream. Streams and recordings should be rehearsed on the intended PC and network.

## Building and releasing

`npm run package` puts `Vopicast-Setup.exe` and the portable zip in `dist`. Its settings are in `electron-builder.yml`, and `npm run packaged` checks that the result opens.

`.github/workflows/build.yml` does the same on GitHub after every push, together with the code style check, the unit tests and tests in the real window. The installer of each run can be downloaded from its page for 7 days.

`npm run package:store` makes the package for the Microsoft Store. First put the three values from Partner Center into `electron-builder.yml`.

To prepare a release, run `npm version minor`, then `git push --follow-tags`. GitHub makes a draft release with the installer, the zip and their checksums. Nobody sees it until you press Publish.

The logo is `assets/logo.svg`. `icon.ico` holds the same drawing in the sizes Windows uses, a little larger in its tile at the small sizes.

## Switching on Continue with Twitch

`twitch-app.json` holds Vopicast's own Client ID, so this works out of the box. If you publish a changed version under another name, register your own app. Without the file, Vopicast offers the stream key.

1. Open dev.twitch.tv/console/apps, sign in and press Register Your Application. Twitch asks for two-factor sign-in first.
2. Choose a name, put `http://localhost` as the redirect address, and pick the category Application Integration.
3. Under Client Type choose **Public**, then create it.
4. Copy the Client ID into `twitch-app.json` in this folder: `{ "client_id": "…" }`. It is not a secret, so it may be committed. A public app has no client secret.

## Switching on Continue with YouTube

Google gives each app its own file. Without it, Vopicast offers the stream key as before.

1. Open console.cloud.google.com, sign in, and create a project.
2. Search for "YouTube Data API v3" and press Enable.
3. Open "Google Auth Platform", press Get started, choose External, and fill in the app name and your email.
4. Under Audience, add your own Google account as a test user.
5. Under Clients, create a client of the type "Desktop app" and download its JSON file.
6. Rename the file to `youtube-app.json` and put it in this folder. Git ignores it. The installer and the zip include it. GitHub's builds only have it if you add its text as a repository secret named `YOUTUBE_APP_JSON`.

While the app is in Testing, only listed test users can sign in (100 at most), and each sign-in lasts 7 days. Everyone else can use it after Google has approved the app. All users share a limit of 10,000 units a day; one stream with a thumbnail uses about 60.
