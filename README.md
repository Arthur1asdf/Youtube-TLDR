# YouTube TLDR

Read the answer under each video on desktop YouTube Home. For lists, see the picks by name. Expand a summary to see the reasons and jump to each moment. Use your own Codex or Claude Code account, or a downloaded model in Ollama.

**Developer preview · 0.1.6** — Chrome and Firefox builds, a local helper and an offline preview. This project is independent of YouTube and the AI providers.

## See it first

Open **Preview.html** in the release archive, or **dist/Preview.html** in a built checkout. Choose **Real example** to see the saved result of a real caption-to-Ollama test on [Google’s player demonstration](https://www.youtube.com/watch?v=M7lc1UVf-VE). Those timestamp links open YouTube. The rest of the feed is fictional, with illustrated sample interactions. Changing the preview does not change your browser or contact a provider.

## Set it up with one prompt

Paste this prompt into an AI assistant that can run commands on your computer.

```text
Set up YouTube TLDR from https://github.com/Arthur1asdf/Youtube-TLDR.git on my computer. Reuse the project folder if I already opened it, otherwise clone it into a permanent folder. Read SETUP.md, detect my OS, installed browsers and supported AI tools, and install the matching local helper. Use the prebuilt release if present. If there is more than one choice, ask me one question at a time. Guide me through any required browser confirmation and provider sign-in. Verify the installed helper with the included sample and report exactly what worked. Do not ask for API keys, change my existing AI configuration, or enable paid overages.
```

The assistant can prepare everything up to browser approval. See [setup and removal](SETUP.md) for the exact steps. There are no store listings yet. A [Mozilla-signed Firefox file](SETUP.md#firefox) stays installed across restarts. For development, use the unpacked Chrome build or a temporary Firefox add-on.

## Using it

1. Open the extension popup. Choose a provider and output language. Match YouTube uses the page’s language. Ollama requires a running local service and an already downloaded model.
2. **Test and enable** uses a short fictional transcript before activating Home summaries. Leave the popup open until it finishes. You can also run the connection test separately.
3. Open or refresh YouTube Home. Choose **Which videos** in the popup to control automatic work. Retry an individual failed card without resetting the feed. Hidden tabs and other YouTube pages do not schedule work. Home Shorts summaries start off.
4. Open **Show more** to read a short explanation and timestamped takeaways. Talks can include a **Bottom line** when several ideas lead to a practical conclusion. Simple clips stick to what happened. Opening a card uses the existing summary and costs no extra model call. Times come from actual caption offsets. Use the links to check what was said.
5. To pause, switch off Home summaries and save. The popup can also change language or provider, clear stored results and resume after an error.

## Choose which videos get a TLDR

| Mode | What happens on Home |
| --- | --- |
| **Smart · visible videos** (default) | Waits for scrolling to settle and summarizes visible cards. Likely trailers, music videos and movie clips get a small **Summarize** button. |
| **Only videos I click** | Shows a **Summarize** button on each eligible card. Click it to request a TLDR. |
| **All videos · include upcoming rows** | Restores automatic summaries for every eligible video, including roughly two rows ahead. |

Smart mode uses title and channel patterns on the page. It keeps reviews, reactions and breakdowns eligible. The patterns mainly recognize English labels and may miss a video or skip one you want. You can always request it with **Summarize**.

Clicks go ahead of queued automatic work. While two cloud summaries or one local summary run, the helper can prepare captions for one more visible video. If you scroll past it before a model slot opens, the helper discards those captions. Long transcripts use compact numbered rows to fit more of the video in a single call while keeping the original timestamp references.

## Choose a Codex model

**Codex default** uses the CLI’s default model for every video. **Adaptive** tries GPT-6 Luna for short, straightforward videos. It keeps the default model for numbered lists, videos with at least six chapter or item labels, and transcripts with more than 8,000 characters or captions starting past five minutes. This choice happens on the device and needs no extra AI call. Caption timing is an estimate of video length.

Choose **Codex model** in the popup and select **Test and enable**. The sample checks whether your account can use the selected mode. If Luna is unavailable, choose **Codex default**. Each mode keeps separate cached summaries. Both use short, temporary instructions and can process up to 128,000 bytes of encoded caption rows per call. The helper splits longer videos into excerpts and combines their key points.

## Check usage

Open the extension and choose **Usage**. Pick a provider to see its totals in this browser for today, the last seven calendar days including today, or all time. The filter leaves your active provider unchanged. Tracking starts with the updated extension and helper. There is no backfill from old summaries.

The total adds input and output tokens. Cached input is already included. Retries, long videos split into parts and popup connection tests can make the model call count higher than the summary count. Reusing a saved answer, opening Show more or refreshing the limits uses no extra model tokens. Clearing the summary cache keeps your totals. A call interrupted before the provider reports counts may be absent. Tests run in a terminal are separate from the extension.

For Codex, a separate section shows the [account limits](https://developers.openai.com/codex/app-server/) returned by the signed-in CLI, including other activity on that account. Each window has its own reset time when available. The time filters apply only to TLDR tokens. **Refresh** requests a fresh account reading. Token totals cannot tell you exactly how many percentage points TLDR used. Claude Code and Ollama show their reported token totals.

## What happens to each video

A content script finds cards and passes video IDs to a single queue in the browser background. A native messaging helper reads timed captions, first from a matching local subtitle file if present, otherwise through [youtube-transcript-plus](https://github.com/ericmmartin/youtube-transcript-plus). It sends timed text with segment indices and the requested language to your provider. With public captions it also includes the title to frame the question and short numbered or chapter labels to help spell names. Every answer needs caption evidence. Local code validates references and constructs links. The extension keeps a bounded local cache of results. See [privacy and usage](PRIVACY.md).

Captions can be missing, inaccurate, unavailable in a region or temporarily blocked. The library relies on unofficial YouTube interfaces. A successful sample does not establish coverage across an entire feed. Use automated retrieval only where permitted by [YouTube’s terms](https://www.youtube.com/static?template=terms) and your rights to the content. There is no account-cookie import, audio transcription, title-based guess or alternate provider fallback. If a transcript is missing or uninformative, the card says “Not enough information in the transcript to generate a summary.”

## Develop

Use a current Node.js 22 LTS or 24 LTS and npm. Run from the source checkout.

```sh
npm ci
npm run check
npm run build
npm test
npm run package
npm run preview
```

The last command serves the offline preview on loopback only. You can also open the generated HTML file directly. The browser archives under `dist/` need the companion installer, which is included in `dist/YouTube-TLDR.zip`. The separate `dist/Source.zip` contains the source checkout.

| Area | Files |
| --- | --- |
| YouTube Home detection, card UI and settings | entrypoints/home.content.ts, src/feed.ts, src/selection.ts, src/card.ts, src/panel.ts |
| Queue, cache and native messaging | entrypoints/background.ts |
| Caption acquisition and inference | native/captions.ts, native/summarize.ts, native/provider.ts, native/host.ts |
| Cross-platform setup, diagnostics and packaging | scripts/ |
| Standalone preview and sample fixture | preview/ |
| Offline unit and compiled-bundle integration tests | tests/ |

To contribute, include a small synthetic fixture for new behavior and run the checks above. Never commit raw user transcripts, browser profiles, credentials or personalized recommendation lists. Verify native messaging in the target browsers before publishing. The current installer targets macOS, Windows and Linux. The automated browser tests use simulated extension APIs, not installed browser profiles.

The code is MIT licensed. Fonts, photographs and dependencies have their own licenses in `notices/`. The sample name, visual branding and website trademarks belong to their respective owners.
