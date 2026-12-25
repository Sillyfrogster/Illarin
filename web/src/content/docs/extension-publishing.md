Illarin can follow your extension’s GitHub releases and publish each one as a new version. You can also upload a zip yourself and never connect a repository.

## What you need

- A public repository that you can add a file to.
- A release on GitHub. Its archive needs a `spindle.json` for Lumiverse or a `manifest.json` for SillyTavern, at the top or inside the one folder that holds everything.

Illarin hands out the archive exactly as it came from GitHub. It never changes or runs your code.

## Connect a repository

**For a new extension,** open [Upload](/upload), choose **From GitHub** and paste the repository’s address. Its latest release becomes a draft, and the draft becomes version 1 when you publish it.

**For an extension already on Illarin,** open its page, go into editing and find **GitHub releases**.

Either way, Illarin shows a code. Add a file named `.illarin-proof` to the repository’s default branch with that code inside, then press the button that says you added it. This shows that the repository is yours.

## Choose which file to import

- **Source archive** is the zip GitHub makes for every release.
- **Named file** is a file you attach yourself, such as `extension.zip`. It needs the same name on every release. If it’s missing, that release fails. Illarin never takes another file instead.

Prereleases are left out unless you turn on **Include prereleases**.

## When you make a release

Illarin checks every hour. **Check now** checks right away. Each new release becomes a new version, and people who follow the extension are told.

- **You have unpublished changes on Illarin.** The release waits until you publish or discard them.
- **The release couldn’t be read.** The page says why, and the current version stays up. Fix the release, then press **Try again**.
- **The extension was deleted or taken down.** Nothing is published.

**Disconnect** stops new releases from coming in. The versions already published stay.

## Installing is up to the app

Someone gets your extension by downloading it or by sending it to a linked app that can install extensions. A new extension arrives switched off, and the app asks its owner to approve what your manifest lists before it runs. After an update, the app asks only about what’s new.

If you make an app, the full list of rules is in [the app guide](/docs/app-integration#extension-install-checklist).
