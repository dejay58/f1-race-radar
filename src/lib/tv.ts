/**
 * TV-Programm (ORF 1 / ServusTV).
 *
 * Das Fernsehprogramm ist die einzige Information, die nicht direkt im Gerät
 * bestimmt werden kann: Es gibt keine öffentliche API mit ORF-1/ServusTV-Daten.
 * Deshalb liegt ein kleines PHP-Skript auf dem vorhandenen Webspace, das das
 * Programm von tvheute.at einsammelt und als JSON bereitstellt.
 *
 * Wichtig: Dieses Modul ist OPTIONAL. Wenn der Webspace nicht erreichbar ist,
 * greift die fest eingebaute Sender-Aufteilung (broadcasters.ts) – die App
 * bleibt vollständig benutzbar.
 */

import { COUNTRY_DE } from './broadcasters';
import type { CalendarPayload, } from './calendar';
import { utcDateKey, toVienna } from './time';
import type { TvListing } from './types';

export interface TvFeed {
  generatedAtUtc: string;
  listings: TvListing[];
  totalScanned: number;
  days: number;
}

/** Land -> Suchbegriffe, wie sie im ORF/ServusTV-Programmtext vorkommen */
export const COUNTRY_KEYWORDS: Record<string, string[]> = {
  Australia: ['australien', 'melbourne', 'albert park'],
  China: ['china', 'shanghai', 'schanghai'],
  Japan: ['japan', 'suzuka'],
  Bahrain: ['bahrain', 'sachir', 'sakhir'],
  'Saudi Arabia': ['saudi', 'dschidda', 'jeddah', 'jedda'],
  USA: ['usa', 'miami', 'austin', 'las vegas', 'amerika'],
  Canada: ['kanada', 'canada', 'montreal', 'villeneuve'],
  Monaco: ['monaco', 'monte carlo', 'monako'],
  Spain: ['spanien', 'barcelona', 'madrid', 'katalonien', 'jerez'],
  Austria: ['österreich', 'oesterreich', 'spielberg', 'red bull ring', 'steiermark'],
  UK: ['großbritannien', 'grossbritannien', 'silverstone', 'england'],
  Belgium: ['belgien', 'spa', 'francorchamps'],
  Hungary: ['ungarn', 'budapest', 'hungaroring'],
  Netherlands: ['niederlande', 'holland', 'zandvoort'],
  Italy: ['italien', 'monza', 'imola'],
  Azerbaijan: ['aserbaidschan', 'baku'],
  Singapore: ['singapur', 'singapore', 'marina bay'],
  Mexico: ['mexiko', 'mexico', 'hermanos'],
  Brazil: ['brasilien', 'sao paulo', 'são paulo', 'interlagos'],
  Qatar: ['katar', 'qatar', 'lusail'],
  UAE: ['abu dhabi', 'yas marina', 'vae', 'emirate'],
};

export function countryKeywords(country: string): string[] {
  return COUNTRY_KEYWORDS[country] ?? [];
}

/** Session-Art aus dem Programmtext erkennen */
export type TvKind = 'practice' | 'sprint_qualifying' | 'qualifying' | 'sprint' | 'race' | null;

export function classifyKind(text: string): TvKind {
  const t = text.toLowerCase();
  if (t.includes('sprint-qualifying') || t.includes('sprint shootout') || t.includes('sprint-shootout'))
    return 'sprint_qualifying';
  if (t.includes('sprint')) return 'sprint';
  if (t.includes('qualifying') || t.includes('zeittraining')) return 'qualifying';
  if (t.includes('training') || t.includes('practice')) return 'practice';
  if (t.includes('rennen') || t.includes('großer preis') || t.includes('grosser preis') || t.includes('grand prix') || t.includes(' gp'))
    return 'race';
  return null;
}

/**
 * Formel 1 erkennen. „Grand Prix" allein reicht NICHT: ServusTV überträgt auch
 * MotoGP/Moto2/Moto3 mit genau diesem Wort im Titel.
 */
export function isF1(text: string): boolean {
  const t = text.toLowerCase();
  const f1 =
    t.includes('formel 1') || t.includes('formel1') || t.includes('formel eins') ||
    t.includes('formula 1') || /\bf1\b/.test(t);
  if (!f1) return false;
  return !NON_F1_RE.test(t);
}

export const NON_F1_RE =
  /motogp|moto\s?2|moto\s?3|motoe|motorrad|formel\s*[234e]|dtm|indycar|rallye|rallycross|porsche|wec|langstrecke|superbike/i;

/**
 * Rolle eines Programmpunkts. Entscheidend: Nur die LIVE-Übertragung bestätigt
 * den Sender. Wiederholungen (ORF zeigt das Katar-Rennen z. B. erst um 23:20)
 * dürfen nicht als Live-Sender übernommen werden.
 */
export type TvRole = 'live' | 'preshow' | 'analyse' | 'replay';

const PRESHOW_RE = /countdown|vorbericht|vor\s*bericht|startaufstellung|vorschau|warm[\s-]?up|vor\s*dem\s*rennen/i;
const REPLAY_RE = /wiederholung|highlights|zusammenfassung|rückblick|rueckblick|re-?live|nachbericht|das ganze rennen/i;
const ANALYSE_RE = /analyse|stimmen|pressekonferenz|motorhome|behind the grid/i;

export function classifyRole(text: string): TvRole {
  if (REPLAY_RE.test(text)) return 'replay';
  if (PRESHOW_RE.test(text)) return 'preshow';
  if (ANALYSE_RE.test(text)) return 'analyse';
  return 'live';
}

export async function fetchTvFeed(url: string, timeoutMs = 12000): Promise<TvFeed> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        'Cache-Control': 'no-cache',
        'User-Agent': 'F1 Race Radar/1.0 (iOS; CFNetwork; Darwin)',
      },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json: any = await res.json();
    const listings: TvListing[] = Array.isArray(json?.listings)
      ? json.listings.map((l: any) => ({
          channel: String(l.channel ?? ''),
          channelName: String(l.channelName ?? l.channel ?? ''),
          startUtc: Date.parse(l.start) || 0,
          stopUtc: Date.parse(l.stop) || 0,
          title: String(l.title ?? ''),
          subtitle: String(l.subtitle ?? ''),
        }))
      : [];
    return {
      generatedAtUtc: String(json?.generatedAt ?? new Date().toISOString()),
      listings: listings.filter((l) => l.startUtc > 0),
      totalScanned: Number(json?.totalScanned ?? listings.length),
      days: Number(json?.days ?? 0),
    };
  } finally {
    clearTimeout(timer);
  }
}

export interface TvMatch {
  uid: string;
  listings: Array<TvListing & { role: TvRole }>;
  /** Sender der LIVE-Übertragung (null, wenn nur eine Wiederholung gefunden wurde) */
  broadcaster: string | null;
  /** Beginn der LIVE-Übertragung */
  liveStartUtc: number | null;
  /** Beginn des Vorberichts (falls vorhanden) – „Übertragung ab …" */
  broadcastStartUtc: number | null;
}

/**
 * Ordnet die Programmpunkte den Sessions zu: gleicher Tag (±1), gleiche
 * Session-Art, gleiches Land, möglichst gleiche Uhrzeit.
 *
 * Bewertet wird jede Kombination; übernommen wird der beste Treffer je
 * Programmpunkt. Nur Einträge mit Rolle „live" bestimmen den Sender.
 */
export function matchTvToCalendar(payload: CalendarPayload, feed: TvFeed): Record<string, TvMatch> {
  const matches: Record<string, TvMatch> = {};
  if (!feed.listings.length) return matches;

  for (const rawListing of feed.listings) {
    const text = `${rawListing.title} ${rawListing.subtitle}`;
    if (!isF1(text)) continue;
    const role = classifyRole(text);
    const kind = classifyKind(text);
    const lower = text.toLowerCase();
    const listing: TvListing & { role: TvRole } = { ...rawListing, role };

    let bestUid: string | null = null;
    let bestScore = -1;

    for (const weekend of payload.weekends) {
      const listingDay = utcDateKey(listing.startUtc);
      for (const session of weekend.sessions) {
        const sessionDay = utcDateKey(session.startUtc);
        const dayDiff = Math.abs(
          Math.round((Date.parse(`${listingDay}T12:00:00Z`) - Date.parse(`${sessionDay}T12:00:00Z`)) / 86400000),
        );
        if (dayDiff > 1) continue;
        if (kind && session.kind !== kind) continue;

        let score = 100 - dayDiff * 20;
        const keywords = countryKeywords(weekend.country);
        if (keywords.some((k) => lower.includes(k))) score += 40;

        // Zeitnähe ist das stärkste Kriterium: Die Live-Übertragung beginnt
        // höchstens 3 Stunden vorher (Vorbericht) und nie deutlich danach.
        const minutesApart = (listing.startUtc - session.startUtc) / 60000;
        const absApart = Math.abs(minutesApart);
        if (absApart <= 15) score += 60;
        else if (absApart <= 60) score += 30;
        else if (minutesApart < 0 && absApart <= 200) score += 15; // Vorbericht
        else if (minutesApart > 240) score -= 60;                   // Wiederholung
        if (lower.includes(session.countryDe.toLowerCase())) score += 5;
        if (role === 'replay') score -= 25;

        if (score > bestScore) {
          bestScore = score;
          bestUid = session.uid;
        }
      }
    }

    if (!bestUid || bestScore < 100) continue;

    const existing = matches[bestUid];
    if (existing) {
      existing.listings.push(listing);
    } else {
      matches[bestUid] = { uid: bestUid, listings: [listing], broadcaster: null, liveStartUtc: null, broadcastStartUtc: null };
    }
  }

  for (const uid of Object.keys(matches)) {
    const match = matches[uid];
    match.listings.sort((a, b) => a.startUtc - b.startUtc);
    const live = match.listings.filter((l) => l.role === 'live');
    const preshow = match.listings.filter((l) => l.role === 'preshow');
    if (live.length > 0) {
      match.broadcaster = live[0].channelName || live[0].channel;
      match.liveStartUtc = live[0].startUtc;
    }
    match.broadcastStartUtc = preshow.length > 0 ? preshow[0].startUtc : match.liveStartUtc;
  }
  return matches;
}

/**
 * Schreibt die TV-Funde in den Kalender: Sender bestätigt + Vorshow-Start.
 * Liefert die Anzahl der bestätigten Sessions.
 */
export function applyTvToCalendar(payload: CalendarPayload, feed: TvFeed): number {
  const matches = matchTvToCalendar(payload, feed);
  let confirmed = 0;
  for (const weekend of payload.weekends) {
    for (const session of weekend.sessions) {
      const match = matches[session.uid];
      // Ohne Live-Fund bleibt die eingebaute Sender-Aufteilung stehen.
      if (!match || !match.broadcaster) continue;
      session.broadcaster = match.broadcaster;
      session.broadcasterConfirmed = true;
      if (session.kind === 'race') {
        weekend.broadcaster = match.broadcaster;
        weekend.broadcasterConfirmed = true;
      }
      confirmed += 1;
    }
  }
  return confirmed;
}

/** Deutsche Kurzbeschreibung eines Programmpunkts, z. B. "ORF 1, 04:00" */
export function describeListing(listing: TvListing): string {
  const t = toVienna(listing.startUtc);
  const hh = t.hour < 10 ? `0${t.hour}` : String(t.hour);
  const mm = t.minute < 10 ? `0${t.minute}` : String(t.minute);
  return `${listing.channelName || listing.channel}, ${hh}:${mm}`;
}

export { COUNTRY_DE };
