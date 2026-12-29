# Release checklist

## Local coverage

- Takeover by the broadcaster after a crash and after a freeze, on both graphics cards of one AMD PC.
- Separate audio tracks, the readiness check with generated devices, automatic choice of graphics card.
- AMD live encoding, receiver interruption, scene changes and window switching.
- Camera and microphone signal checks, digital zoom, mixer metering, game attenuation.
- Synthetic WebGL motion, frame identifiers, 1080p60 local RTMP and decoded audio.
- Windows ZIP launch, two themes, stream-key vault, simulated Twitch OAuth and ChatGPT sign-in, and the Claude app extension.

## Remaining release gates

- Run the same fixture on physical NVIDIA and Intel hardware and on lower-spec PCs.
- Test each intended game and voice-chat setup, including long GPU-heavy scenes.
- Listen for speech quality and lip sync using actual devices on the target network.
- Sign in with a real ChatGPT plan, and install the extension in the real Claude app. Add OpenAI's approved ChatGPT logo to the button.
- Ask real questions with a Claude key and an OpenAI key. Tests use stand-in servers.
- Watch a real sub, gift, cheer and raid arrive as alerts.
- Confirm OAuth with a registered app and test an approved destination.
- Repeat the one-hour soak on the current GPU-enabled release candidate.
- Run Check my setup and a one-hour stream on the T500 laptop, and note the graphics card it chose.
- Obtain a code-signing certificate (see [code signing](code-signing.md)) and verify the signed release on a clean Windows PC.
- Put the pages from website/vopicast on the site.
- Pass Google's app verification. Until then only listed test users can use Continue with YouTube.
- Add the Partner Center values and test the Microsoft Store package on a PC.
- Let a few people who are not developers install it and go live without help.
