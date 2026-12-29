# Setup and removal

Keep the extracted folder somewhere stable. Chrome loads its files in place. Use a current Node.js LTS release, preferably 24. No administrator privileges or API keys are required.

## Instructions for a setup assistant

1. Check the OS, Node version and installed Chrome or Firefox. Detect available executables with the platform’s normal command lookup. Do not inspect or copy provider credentials. Ask which browser to use if ambiguous. Ask one question at a time.
2. If this folder contains `SHA256SUMS.json`, `dist/Chrome`, `dist/Firefox` and `build/host.cjs`, use the release directly. Otherwise, from the root of the source checkout run `npm ci`, `npm run build`, `npm test` and `npm run package`. The source checkout uses the npm lockfile.
3. Run `node scripts/setup.mjs --dry-run` to list detected executables, installation location and browser paths. Run `node scripts/setup.mjs --browser=chrome` or `node scripts/setup.mjs --browser=firefox`. Omit the browser flag to install support for both. The same command repairs an installation. Release checksums detect changes after packaging. Obtain the archive from a trusted source.
4. The installer writes the helper and a copy of the current Node runtime to the user’s `.youtube-tldr` directory and registers the native messaging host for the selected browser IDs. Windows uses the current user’s registry. No login item or background daemon is needed. After upgrading Node or moving a CLI, rerun setup.
5. Run `node scripts/doctor.mjs --installed`. This checks the helper’s native message framing and lists local model names. If there are multiple providers, ask which one to use. Do not install a model or a new provider without permission. Guide the user through that provider’s normal sign-in if needed.
6. Run one of the sample checks below. A successful result contains a sentence and takeaways citing the fictional bike commute. Codex and Claude requests use the user’s provider allowance. The connection test in the popup runs the same sample from inside the browser.
7. Help the user complete the browser step below. Leave any required browser confirmation and account authorization to them. Do not change security policies or publish anything. Report separately which parts of setup were verified.

## Check one provider

```sh
node scripts/doctor.mjs codex --installed
node scripts/doctor.mjs claude --installed
node scripts/doctor.mjs ollama YOUR_LOCAL_MODEL_NAME --installed
```

Use a current official CLI with subscription sign-in. Older versions lacking restricted execution options may fail. On Windows use official executable installations or the npm Codex installation. The Ollama service must be running on its default loopback address. Only local downloaded models appear in the picker.

## Load the extension

**Chrome** — Visit `chrome://extensions`, enable Developer mode if you choose to use unpacked extensions, click **Load unpacked**, then select `dist/Chrome`. Pin YouTube TLDR from the extensions menu. Keep the folder in place. Reload the extension after replacing a build.

### Firefox

Use desktop Firefox 140 or newer. Both options require the local helper from step 3.

- **Signed installation** — If you have a Mozilla-signed YouTube TLDR `.xpi`, open `about:addons` and choose **Extensions**. Open the gear menu, choose **Install Add-on From File…**, select the `.xpi` and review the permissions. This installation survives restarts. Version 0.1.6 has no automatic update URL. To upgrade, install the newer signed file the same way and run the matching helper installer. See [Firefox’s file installation guide](https://support.mozilla.org/en-US/kb/find-and-install-add-ons-add-features-to-firefox).
- **Temporary development build** — Visit `about:debugging#/runtime/this-firefox`, choose **Load Temporary Add-on** and select `dist/Firefox/manifest.json`. Repeat this browser step after quitting Firefox. The helper stays installed. See [Mozilla’s guide to temporary add-ons](https://extensionworkshop.com/documentation/develop/temporary-installation-in-firefox/).

### Verify the connection

**In either browser** — Open the TLDR popup and select the provider. Review the data flow before choosing **Test and enable**. Refresh an existing YouTube Home tab once. Search results, watch pages, subscriptions and the Shorts viewer are outside scope.

## Troubleshooting

- **Missing Codex model selector** — Update both the helper and extension, then select Codex in the popup. Adaptive uses GPT-6 Luna for short videos with simple transcripts. Select Codex default if your account does not offer Luna.

- **Missing token counts** — Update both the extension and the helper. Rerun setup and reload the extension and any open Home tab. Choose **Test connection** in the popup and check **Usage**. The command-line doctor shows its own counts separately. If Codex limits are unavailable, check the signed-in CLI and use **Refresh**. The local totals work independently.

- **Helper unavailable** — Rerun setup for the browser in use. Verify the printed browser path and run the installed doctor. Sandboxed browser packages may need separate native messaging support.
- **No models** — Start Ollama and check the downloaded models. Reopen the popup. No cloud model is selected automatically.
- **Provider sign-in or version error** — Check the official CLI in a terminal. Sign in directly or update it. Rerun setup if its location changed. An API-key-only login is unsupported.
- **No captions** — Local WebVTT or SRT files may be placed in `~/.youtube-tldr/captions/` using the 11-character YouTube ID as the filename, for example `M7lc1UVf-VE.vtt`. Use only captions you are permitted to process. Choose Clear cache and refresh Home. Files remain local unless you select a cloud provider for summarization.
- **Caption requests limited** — Pause and wait. Respect access restrictions. Choose Save and resume after the limit clears. Never retry repeatedly.
- **Slow results** — The queue runs up to two videos at a time with Codex or Claude Code, and one with Ollama. Use Retry on a failed card to request it again. Lengthy transcripts may require several model calls. Background tabs suspend work.

## Uninstall

Remove the extension through the browser’s extension manager. Run `node scripts/setup.mjs --uninstall` to remove both helper registrations and helper files. Add `--browser=chrome` or `--browser=firefox` to unregister only one. The installer leaves your local subtitle files and provider installations alone.
