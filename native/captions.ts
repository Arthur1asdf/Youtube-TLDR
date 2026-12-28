import type { Cue } from '../src/shared';
import { validID } from '../src/shared';

function decode(t: string) {
  return t.replace(/&(#x[\da-f]+|#\d+|amp|quot|apos|lt|gt|nbsp);/gi, (_, s: string) => {
    if (s.startsWith('#')) {
      const n = s[1] === 'x' ? parseInt(s.slice(2), 16) : Number(s.slice(1));
      return n <= 0x10ffff ? String.fromCodePoint(n) : '';
    }
    return (
      ({ amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' } as Record<string, string>)[s] || ''
    );
  });
}
export function clean(cues: Cue[]): Cue[] {
  const out: Cue[] = [];
  for (const c of cues) {
    const text = decode(c.text.replace(/<[^>]*>/g, ''))
      .replace(/\s+/g, ' ')
      .trim();
    if (
      !text ||
      !Number.isFinite(c.start) ||
      c.start < 0 ||
      c.start > 1e6 ||
      /^([♪♫\s]|\[\w{0,28}\])+$/.test(text) ||
      text === out.at(-1)?.text
    )
      continue;
    out.push({ start: Math.floor(c.start), text });
  }
  return out.sort((a, b) => a.start - b.start);
}
export function parseTrack(data: string): Cue[] {
  if (!data.trim()) throw Error('captions');
  if (data.trimStart().startsWith('{')) {
    const json = JSON.parse(data);
    if (!Array.isArray(json.events)) throw Error('captions');
    return clean(
      json.events.map((e: any) => ({
        start: e.tStartMs / 1000,
        text: e.segs?.map((s: any) => s.utf8).join('') || '',
      })),
    );
  }
  if (/<transcript\b|<timedtext\b/.test(data)) {
    return clean(
      Array.from(
        data.matchAll(/<(text|p)\s+[^>]*?\b(start|t)="([.\d]+)"[^>]*>([\s\S]*?)<\/\1>/g),
        (m) => ({ start: Number(m[3]) / (m[2] === 't' ? 1000 : 1), text: m[4]! }),
      ),
    );
  }
  if (!data.includes('-->')) throw Error('captions');
  const cues: Cue[] = [];
  for (const b of data.replace(/\r/g, '').split(/\n\s*\n/)) {
    const [, ...lines] = b.split(/(?:^|\n)((?:\d+:)?\d{2}:\d{2}[.,]\d+)\s*-->[^\n]*\n/);
    if (lines.length >= 2)
      cues.push({
        start: lines[0]!
          .replace(',', '.')
          .split(':')
          .reduce((s, n) => 60 * s + Number(n), 0),
        text: lines[1]!,
      });
  }
  return clean(cues);
}

import {
  fetchTranscript,
  YoutubeTranscriptDisabledError,
  YoutubeTranscriptNotAvailableError,
  YoutubeTranscriptVideoUnavailableError,
  YoutubeTranscriptTooManyRequestError,
  type FetchParams,
} from 'youtube-transcript-plus';
export type Context = { title?: string; labels?: string[] };
// Creator-supplied spelling hints can disambiguate names in automatic captions.
// Discard links, free-form descriptions and time codes. Only cues can be cited.
export function videoContext(title = '', description = ''): Context {
  const labels = description
    .split(/\r?\n/)
    .flatMap((line) => {
      const m = line.trim().match(/^(?:#?\d{1,3}[.)-]|(?:\d{1,2}:)?\d{1,2}:\d\d)\s+(.+)/);
      const label = m?.[1]
        ?.split(/https?:\/\/|www\./i)[0]
        ?.replace(/[ |–—:-]+$/, '')
        .trim();
      return label && label.length <= 90 && !/[@<>]|\w\.\w{2,}\//.test(label) ? [label] : [];
    })
    .slice(0, 100);
  return { title: title.slice(0, 180), labels };
}
export async function readVideo(
  id: string,
  lang: string,
  signal: AbortSignal,
): Promise<{ cues: Cue[]; context: Context }> {
  if (!validID(id)) throw Error('captions');
  const request = async ({ url, method, body, headers, userAgent }: FetchParams) => {
    const u = new URL(url);
    if (
      u.origin !== 'https://www.youtube.com' ||
      !['/watch', '/youtubei/v1/player', '/api/timedtext'].includes(u.pathname) ||
      u.username ||
      u.password
    )
      throw Error('captions');
    if (u.pathname !== '/youtubei/v1/player' && u.searchParams.get('v') !== id) throw Error('captions');
    const response = await fetch(u, {
      headers: { ...headers, ...(userAgent ? { 'User-Agent': userAgent } : {}) },
      method,
      body,
      credentials: 'omit',
      redirect: 'error',
      signal: AbortSignal.any([signal, AbortSignal.timeout(16000)]),
    });
    if (response.status === 429) throw Error('throttle');
    if (response.status === 403 || response.status === 401) throw Error('captions');
    if (Number(response.headers.get('content-length')) > 8e6) throw Error('captions');
    if (u.pathname !== '/youtubei/v1/player' || !response.ok) return response;
    const player = (await response.json()) as any;
    if (player.videoDetails?.videoId && player.videoDetails.videoId !== id) throw Error('captions');
    const tracks = player.captions?.playerCaptionsTracklistRenderer?.captionTracks;
    const score = (t: any) =>
      Number(t.kind === 'asr') * 2 + Number(t.languageCode !== lang.split('-')[0]);
    if (Array.isArray(tracks)) tracks.sort((a, b) => score(a) - score(b));
    return Response.json(player);
  };
  try {
    const result = await fetchTranscript(id, {
      videoDetails: true,
      videoFetch: request,
      playerFetch: request,
      transcriptFetch: request,
      signal,
      retries: 0,
    });
    return {
      cues: clean(result.segments.map(({ offset, text }) => ({ start: offset, text }))),
      context: videoContext(result.videoDetails.title, result.videoDetails.description),
    };
  } catch (e) {
    if (
      e instanceof YoutubeTranscriptDisabledError ||
      e instanceof YoutubeTranscriptNotAvailableError ||
      e instanceof YoutubeTranscriptVideoUnavailableError
    )
      return { cues: [], context: {} };
    if (
      e instanceof YoutubeTranscriptTooManyRequestError ||
      (e instanceof Error && e.message === 'throttle')
    )
      throw Error('throttle');
    throw Error('captions');
  }
}
export async function captions(id: string, lang: string, signal: AbortSignal): Promise<Cue[]> {
  return (await readVideo(id, lang, signal)).cues;
}
