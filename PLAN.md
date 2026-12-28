# YouTube TLDR · V1 plan

Help people decide what to watch without opening every video on YouTube Home. Give the answer first and keep reasons in the expanded view. Let the viewer jump straight to the evidence.

**Status** — This is the plan for an open-source extension. This document records the original design. See [README.md](README.md) for what was built and verified. The first milestone tests whether we can reliably obtain timestamped captions for videos the viewer does not own.

## What the viewer sees

This example shows an invented video after the viewer clicks **Show more**. The timestamps are illustrative.

> **I Used Linux for 30 Days and Regret It**
>
> Back to Windows after 30 days on Linux.
>
> - **07:45** — Anti-cheat software blocked two multiplayer games on Linux.
> - **11:32** — The graphics driver crashed again after an update.
> - **15:20** — The creator returned to Windows to keep playing with friends.
>
> **Show less**

| Decision | V1 behavior |
| --- | --- |
| Where | Desktop YouTube Home only. Skip ads, playlists and non-video cards. Leave search, subscriptions, channels, watch pages and the Shorts viewer untouched. |
| Which videos | Try every individual Home video, including music. Summaries for Shorts on Home are off by default. The Shorts shelf itself stays visible. |
| When | Serve cached results immediately. Prioritize visible cards, then the next two rows. Move newly visible cards ahead of waiting work. Drop stale jobs on navigation. |
| Short summary | Answer the headline in about 6–12 words, or list all supported picks by name. |
| Expanded view | Explain the answer briefly, then give timestamped takeaways. Include a bottom line when the video supports a broader lesson. Preserve every supported pick on lists and keep short clips brief. Expanding or collapsing never triggers a second AI request. |
| Language | Follow YouTube’s interface language by default. A user override applies to both the sentence and takeaways. |
| Missing, inaccessible or uninformative transcript | Display “Not enough information in the transcript to generate a summary.” No guesses from titles, descriptions or thumbnails. No audio transcription in V1. |
| Provider unavailable | Preserve cached summaries. Show a single actionable status such as “Claude Code needs sign-in” or “Usage limit reached.” Pause the affected queue and offer retry. |

## One-prompt installation

The [README](README.md#set-it-up-with-one-prompt) has a copyable prompt for an assistant that can run commands on the user’s computer. The installer handles the work so different assistants follow the same steps.

> Set up YouTube TLDR from https://github.com/Arthur1asdf/Youtube-TLDR.git for my account. Follow the setup guide, detect my OS and browser, and find Codex, Claude Code or Ollama. Let me choose if there’s more than one. Install the matching helper, guide me through browser approval and provider sign-in, then verify setup with a sample transcript. Tell me whether it worked and how to remove it. Don’t ask for API keys or change my existing AI settings.

1. **Detect** the OS, browsers and provider executables. If none is available, explain the choices before installing a provider or downloading a model. Keep sign-in in the provider’s own app.
2. **Install** the verified release into a user-owned directory. Register the local helper for the chosen browser and extension ID. Make reruns repair the same installation. Provide a matching uninstall command.
3. **Guide** the user through the browser’s install confirmation and any required sign-in. For regular users, target [Chrome Web Store distribution](https://developer.chrome.com/docs/extensions/how-to/distribute) and a [Mozilla-signed Firefox extension](https://extensionworkshop.com/documentation/publish/signing-and-distribution-overview/). Keep developer builds separate.
4. **Verify** the browser-to-helper connection and selected provider using a short synthetic transcript. Explain where text goes and that automated requests can use the user’s allowance before enabling real Home summaries.

## Proposed implementation

Use one WXT and TypeScript extension with browser-specific builds. A small TypeScript helper packaged with its runtime communicates through [Chrome](https://developer.chrome.com/docs/extensions/develop/concepts/native-messaging) and [Firefox](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/Native_messaging) native messaging. The browser starts it on demand. No public server, project database or listening network port for the helper.

1. **Find cards.** Observe Home route changes, new rows and recycled cards. Match by video ID. Remove old text immediately when a card changes. Reject late results whose ID no longer matches.
2. **Schedule work.** Share a queue across tabs in each browser profile. Run up to two cloud jobs or one local job. Prioritize visible cards. Keep per-video errors separate. Pause on rate limits.
3. **Read captions.** Prefer creator captions, then automatic captions. Keep segment IDs, start times and text together. Retry temporary failures sparingly. Never cache a temporary failure as permanent.
4. **Summarize.** Use transcript evidence, with title and label hints for framing and spelling. Request a direct answer and reasons together. For long transcripts, summarize successive time ranges and combine their evidence without dropping the ending.
5. **Check the result.** Require references to real segment IDs. Resolve times from those IDs in code. Build the YouTube links from the original video ID and validated seconds. Render plain text. Reject invented references and malformed output.
6. **Cache locally.** Store completed summaries and preferences in extension storage. Key results by video, language, provider, model and prompt version. Limit the cache size, expire old entries and offer a **Clear cache** button. Keep raw captions out of persistent extension storage and logs.

### Provider choices

| Provider | How it works | Where text goes |
| --- | --- | --- |
| [Codex](https://developers.openai.com/codex/noninteractive/) | Use the user’s signed-in CLI in an isolated, ephemeral session. Check account mode before the first request. | OpenAI under the user’s account |
| [Claude Code](https://code.claude.com/docs/en/legal-and-compliance) | Invoke the official unmodified CLI. Users sign in directly through Anthropic. Never collect account tokens or proxy subscription credentials. | Anthropic under the user’s account |
| [Ollama](https://docs.ollama.com/api/authentication) | Connect to the local service with a downloaded local model. Exclude cloud models. | Stays on the user’s computer |

The setup assistant and summarization provider can differ. Never silently switch providers, enable paid overages or use an API key found in the environment. Explain that provider accounts may have their own usage and billing settings.

Treat transcripts as untrusted input. Allow only fixed helper operations and validated IDs. Never interpolate text into shell commands. Disable tools, hooks, external integrations and access to personal files for summarization. Verify isolation for each supported CLI version before enabling it. Restrict the helper to the expected extension IDs.

## Build and release order

| Milestone | Work and acceptance test |
| --- | --- |
| 1. Validate caption access | Start with authorized examples covering creator captions, automatic captions, music, different languages and missing tracks. Verify a permitted retrieval route for ordinary third-party recommendations. Measure coverage, latency and timestamp accuracy separately. If no such route works, report the gap before committing to automatic coverage. |
| 2. Prove one complete path | Start on Chrome and macOS with Codex. Render a sentence and expandable evidence from a known transcript. Check that each link opens the correct video at the right moment. Repeat on Home with an authorized source. |
| 3. Test the feed | Simulate fast scrolling, duplicate cards, tab changes, leaving Home and returning. Confirm no duplicate inference for the same cached result, no stale summaries, no work on search pages and no Shorts requests until enabled. |
| 4. Add provider and language coverage | Run the same examples through Claude Code and Ollama. Test language overrides, long videos, missing reasons, instruction-like captions, offline providers and exhausted allowances. Verify that failures never cause an unapproved provider switch. |
| 5. Ship the one-prompt setup | Test clean install, repeat install, restart, repair and removal on Chrome and Firefox across macOS, Windows and Linux. Exercise each provider on each supported OS. Publish the prompt, troubleshooting, privacy notes, license and contributor guide alongside verified releases. |

## First decision before building the full extension

A viewer can [read available transcripts](https://support.google.com/youtube/answer/15930243), but [the official caption download endpoint](https://developers.google.com/youtube/v3/docs/captions/download) requires caption editing permission. The [community library discussed earlier](https://github.com/jdepoix/youtube-transcript-api) relies on an undocumented interface. [YouTube’s terms](https://www.youtube.com/static?template=terms) restrict automated access.

Test whether an authorized source can supply time-coded captions from a Home video ID without opening the video, starting playback or affecting watch history. Compare results with the transcript a viewer sees. Record missing tracks separately from blocked requests, processing delays and parsing errors. A widespread retrieval failure should produce one service warning and pause requests. It should never label a whole feed as having insufficient information.

Proceed with automatic Home summaries once a permitted source passes this test. If permission or coverage remains unresolved, report the limitation and keep testing the interface with sample transcripts. Do not bypass access controls or substitute metadata.
