# Code signing

Vopicast is **not signed yet**, so Windows SmartScreen may warn when someone installs it. The build is
ready for a certificate: once one of these is configured, releases are signed without further changes.

## Option 1: SignPath Foundation, free for open source

1. Apply at [signpath.org](https://signpath.org/apply) with the public GitHub repository.
2. Turn on multi-factor sign-in for GitHub and SignPath.
3. After approval, create a project with two artifact configurations, `app` (a folder with
   `Vopicast.exe` and our helpers) and `installer` (`Vopicast-Setup.exe`). Leave `ffmpeg.exe` and the
   files of Electron out, because the certificate may only sign our own programs.
4. In GitHub, add the secret `SIGNPATH_API_TOKEN` and the variables `SIGNPATH_ORGANIZATION`,
   `SIGNPATH_PROJECT` and `SIGNPATH_POLICY`.
5. Publish the policy below on the home and download pages, with real names in the roles.

Every tagged release then waits for a person to approve it in SignPath.

> Free code signing provided by [SignPath.io](https://about.signpath.io), certificate by
> [SignPath Foundation](https://signpath.org).
>
> Committers, reviewers and approvers: the maintainers of this repository.
>
> Vopicast sends information to other computers only when the person using it asks for it, such as
> going live, signing in, using an assistant or testing the upload speed.

## Option 2: a certificate of your own

- A certificate file: the secrets `CSC_LINK` (the file in Base64) and `CSC_KEY_PASSWORD`.
- Azure Artifact Signing: the secrets `AZURE_TENANT_ID`, `AZURE_CLIENT_ID` and `AZURE_CLIENT_SECRET`,
  and the variables `AZURE_SIGN_ENDPOINT`, `AZURE_SIGN_ACCOUNT`, `AZURE_SIGN_PROFILE` and
  `AZURE_SIGN_PUBLISHER`. Check first whether Microsoft offers it in your country.

## Microsoft Store

The Store signs the package itself: `npm run package:store`.
