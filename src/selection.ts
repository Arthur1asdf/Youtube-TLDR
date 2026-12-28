// Decisions use only visible Home metadata. Nothing here requests a transcript or model.
const discussion =
  /\b(?:explain(?:s|ed|er|ing)?|break[ -]?down|breaks? down|react(?:s|ing|ions?)?|reviews?|analys(?:is|ing)|analy[sz](?:e|es|ing|ed)|commentary|critiques?|deep dive|easter eggs?|details? you missed|things you missed|behind the scenes|interviews?|making of|tutorial|how (?:to|i|we|they)|why|what (?:went|happened|makes)|rank(?:ed|ing)|documentary|video essay)\b/i;
const trailerTitle =
  /\b(?:official|launch|reveal|cinematic|announcement|gameplay|story|movie|final|release(?: date)?|season \d+|new|red band|international) (?:trailers?|teasers?)\b|(?:^|[|:(\[–—-]\s*)(?:trailers?|teasers?)\b|\b(?:trailers?|teasers?)(?:\s*#?\d+)?(?:$|\s*[|()\[\]–—-])/i;
const music =
  /\b(?:official (?:music )?(?:video|audio|visuali[sz]er)|music video|lyrics? video|official lyrics?|visuali[sz]er|audio only|full album|dj (?:set|mix)|(?:lo[ -]?fi|house|techno|dnb|drum (?:and|&) bass|jazz|ambient|synthwave|chill|study|sleep) (?:music|mix|beats)|music for (?:study|sleep|relax)|(?:sleep|relaxing|meditation|background) music)\b|(?:^|[|(\[–—-]\s*)(?:m\/?v|audio|lyrics|instrumental|karaoke)(?:$|\s*[|)\]–—-])/i;
const film =
  /\b(?:(?:movie|film|official|exclusive|deleted|extended|opening|final|fight|chase) (?:clips?|scenes?)|movieclips|clips? from the (?:film|movie))\b|\bscene\s*(?:$|[|(\[–—-])|\(\d+\/\d+\)\s*(?:clip|movie)/i;

export function skipReason(title: string, channel = '') {
  const text = title.normalize('NFKC').replace(/\s+/g, ' ').trim();
  if (discussion.test(text)) return;
  if (
    trailerTitle.test(text) &&
    !/\b(?:truck|cargo|travel|utility|camper|rv|boat|semi|camping) trailers?\b|\btrailer (?:hitch|park|build|repair|wiring)\b/i.test(
      text,
    )
  )
    return 'Trailer';
  if (music.test(text) || /(?:vevo| - topic)$/i.test(channel.trim())) return 'Music';
  if (film.test(text) || /\b(?:movieclips|movie clips|clipzone|film clips)\b/i.test(channel))
    return 'Movie clip';
}

export function cardMetadata(el: HTMLElement) {
  const heading =
    el.querySelector<HTMLElement>('h3 a, #video-title, .yt-lockup-metadata-view-model__title') ??
    el.querySelector<HTMLElement>('h3, [role="heading"]');
  const fallback = el.querySelector<HTMLAnchorElement>(
    'a[href^="/watch?"], a[href^="/shorts/"], a[href^="https://www.youtube.com/watch?"]',
  );
  const title =
    heading?.getAttribute('title') ||
    heading?.querySelector('[title]')?.getAttribute('title') ||
    heading?.textContent?.trim() ||
    heading?.getAttribute('aria-label') ||
    fallback?.title ||
    fallback?.getAttribute('aria-label') ||
    fallback?.textContent?.trim() ||
    '';
  // An empty avatar link often precedes the visible channel name.
  const links = el.querySelectorAll(
    'ytd-channel-name a, #channel-name, a[href^="/@"], a[href^="/channel/"]',
  );
  const channel = Array.from(links, (link) => link.textContent?.trim()).find(Boolean) || '';
  return { title, channel };
}
