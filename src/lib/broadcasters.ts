/**
 * Österreichische Free-TV-Aufteilung (ORF 1 / ServusTV) und deutsche Namen.
 *
 * Der Fahrplan wird von ORF und ServusTV vor jeder Saison veröffentlicht und
 * ändert sich unter der Saison nicht. Er liegt deshalb fest in der App – das
 * macht die App unabhängig von jedem Server. Sobald das echte TV-Programm
 * (über den Webspace-Baustein) einen Termin bestätigt, überschreibt dieser
 * Fund die statische Angabe.
 *
 * Quelle: der.ORF.at / presse.servustv.com, Saison 2026 (je 12 Rennwochenenden).
 */

import type { SessionKind, SessionType } from './types';

export const ORF1 = 'ORF 1';
export const SERVUSTV = 'ServusTV';

/** Renndatum (UTC-Datum des Rennens) -> Sender */
export const ALLOC_2026: Record<string, string> = {
  '2026-03-08': SERVUSTV, // Melbourne (Australien) – Saisonauftakt
  '2026-03-15': ORF1, // Shanghai (China)
  '2026-03-29': SERVUSTV, // Suzuka (Japan)
  '2026-04-12': ORF1, // Sachir (Bahrain)
  '2026-04-19': SERVUSTV, // Dschidda (Saudi-Arabien)
  '2026-05-03': ORF1, // Miami (USA)
  '2026-05-24': SERVUSTV, // Montreal (Kanada)
  '2026-06-07': ORF1, // Monte Carlo (Monaco)
  '2026-06-14': ORF1, // Barcelona (Spanien)
  '2026-06-28': SERVUSTV, // Spielberg (Österreich) – Heimrennen
  '2026-07-05': ORF1, // Silverstone (Großbritannien)
  '2026-07-19': SERVUSTV, // Spa-Francorchamps (Belgien)
  '2026-07-26': ORF1, // Budapest (Ungarn)
  '2026-08-23': SERVUSTV, // Zandvoort (Niederlande)
  '2026-09-06': SERVUSTV, // Monza (Italien)
  '2026-09-13': ORF1, // Madrid (Spanien)
  '2026-09-26': SERVUSTV, // Baku (Aserbaidschan)
  '2026-10-11': ORF1, // Singapur
  '2026-10-25': SERVUSTV, // Austin (USA)
  '2026-11-01': ORF1, // Mexico City (Mexiko)
  '2026-11-08': SERVUSTV, // São Paulo (Brasilien)
  '2026-11-22': ORF1, // Las Vegas (USA)
  '2026-11-29': SERVUSTV, // Lusail (Katar)
  '2026-12-06': ORF1, // Abu Dhabi – WM-Finale
};

/**
 * Ab 2027: ServusTV 13 / ORF 1 11 Rennwochenenden (Rechte bis 2029).
 * Die konkrete Aufteilung wird jeweils im Dezember veröffentlicht – bis dahin
 * liefert der TV-Programm-Abgleich die Sender, sobald das Rennen nahe rückt.
 */
export const ALLOC_2027: Record<string, string> = {};

export const ALLOCATIONS: Record<number, Record<string, string>> = {
  2026: ALLOC_2026,
  2027: ALLOC_2027,
};

export function broadcasterFor(season: number, raceDateIso: string): string | null {
  const table = ALLOCATIONS[season];
  if (!table) return null;
  return table[raceDateIso] ?? null;
}

/** Deutsche Session-Bezeichnungen (gleich wie in der Web-Version) */
export const SESSION_LABEL: Record<SessionType, string> = {
  practice_1: '1. Freies Training',
  practice_2: '2. Freies Training',
  practice_3: '3. Freies Training',
  sprint_qualifying: 'Sprint-Qualifying',
  qualifying: 'Qualifying',
  sprint: 'Sprintrennen',
  race: 'Rennen',
};

export const SESSION_KIND: Record<SessionType, SessionKind> = {
  practice_1: 'practice',
  practice_2: 'practice',
  practice_3: 'practice',
  sprint_qualifying: 'sprint_qualifying',
  qualifying: 'qualifying',
  sprint: 'sprint',
  race: 'race',
};

export const KIND_ICON: Record<SessionKind, string> = {
  race: '🏁',
  qualifying: '⏱️',
  sprint: '⚡',
  sprint_qualifying: '⚡',
  practice: '🛠️',
};

export const COUNTRY_DE: Record<string, string> = {
  Australia: 'Australien',
  China: 'China',
  Japan: 'Japan',
  Bahrain: 'Bahrain',
  'Saudi Arabia': 'Saudi-Arabien',
  USA: 'USA',
  Canada: 'Kanada',
  Monaco: 'Monaco',
  Spain: 'Spanien',
  Austria: 'Österreich',
  UK: 'Großbritannien',
  Belgium: 'Belgien',
  Hungary: 'Ungarn',
  Netherlands: 'Niederlande',
  Italy: 'Italien',
  Azerbaijan: 'Aserbaidschan',
  Singapore: 'Singapur',
  Mexico: 'Mexiko',
  Brazil: 'Brasilien',
  Qatar: 'Katar',
  UAE: 'Abu Dhabi',
  France: 'Frankreich',
  Germany: 'Deutschland',
  Portugal: 'Portugal',
  Turkey: 'Türkei',
  Thailand: 'Thailand',
  'South Korea': 'Südkorea',
  Malaysia: 'Malaysia',
  Switzerland: 'Schweiz',
  Poland: 'Polen',
};

/** Grammatik: "Großer Preis der X" statt "Großer Preis von X" */
const GP_ARTICLE: Record<string, string> = {
  USA: 'der',
  Niederlande: 'der',
  Türkei: 'der',
  Schweiz: 'der',
  Spanien: 'von',
};

export function countryDe(country: string): string {
  return COUNTRY_DE[country] ?? country;
}

export function gpNameFromCountry(country: string): string {
  const name = countryDe(country);
  const article = GP_ARTICLE[name] ?? 'von';
  return `Großer Preis ${article} ${name}`;
}

/**
 * Der deutsche GP-Name darf nicht nur aus dem Land kommen: In den USA fahren
 * Austin und Las Vegas, in Spanien Barcelona und Madrid. Deshalb wird
 * Renntitel + Ort + Land kombiniert geprüft (Reihenfolge = Priorität).
 */
const GP_NAME_KEYWORDS: Array<[string, string]> = [
  ['las vegas', 'Großer Preis von Las Vegas'],
  ['miami', 'Großer Preis von Miami'],
  ['madrid', 'Großer Preis von Madrid'],
  ['monaco', 'Großer Preis von Monaco'],
  ['monza', 'Großer Preis von Italien'],
  ['singapore', 'Großer Preis von Singapur'],
  ['baku', 'Großer Preis von Aserbaidschan'],
  ['azerbaijan', 'Großer Preis von Aserbaidschan'],
  ['jeddah', 'Großer Preis von Saudi-Arabien'],
  ['saudi', 'Großer Preis von Saudi-Arabien'],
  ['sakhir', 'Großer Preis von Bahrain'],
  ['bahrain', 'Großer Preis von Bahrain'],
  ['suzuka', 'Großer Preis von Japan'],
  ['japan', 'Großer Preis von Japan'],
  ['shanghai', 'Großer Preis von China'],
  ['china', 'Großer Preis von China'],
  ['melbourne', 'Großer Preis von Australien'],
  ['australia', 'Großer Preis von Australien'],
  ['montreal', 'Großer Preis von Kanada'],
  ['canada', 'Großer Preis von Kanada'],
  ['spielberg', 'Großer Preis von Österreich'],
  ['austria', 'Großer Preis von Österreich'],
  ['zandvoort', 'Großer Preis der Niederlande'],
  ['netherlands', 'Großer Preis der Niederlande'],
  ['dutch', 'Großer Preis der Niederlande'],
  ['silverstone', 'Großer Preis von Großbritannien'],
  ['great britain', 'Großer Preis von Großbritannien'],
  ['british', 'Großer Preis von Großbritannien'],
  ['francorchamps', 'Großer Preis von Belgien'],
  ['belgium', 'Großer Preis von Belgien'],
  ['belgian', 'Großer Preis von Belgien'],
  ['hungaroring', 'Großer Preis von Ungarn'],
  ['hungary', 'Großer Preis von Ungarn'],
  ['hungarian', 'Großer Preis von Ungarn'],
  ['barcelona', 'Großer Preis von Spanien'],
  ['catalunya', 'Großer Preis von Spanien'],
  ['spain', 'Großer Preis von Spanien'],
  ['spanish', 'Großer Preis von Spanien'],
  ['mexico', 'Großer Preis von Mexiko'],
  ['interlagos', 'Großer Preis von São Paulo'],
  ['são paulo', 'Großer Preis von São Paulo'],
  ['sao paulo', 'Großer Preis von São Paulo'],
  ['brazil', 'Großer Preis von São Paulo'],
  ['americas', 'Großer Preis der USA'],
  ['austin', 'Großer Preis der USA'],
  ['united states', 'Großer Preis der USA'],
  ['lusail', 'Großer Preis von Katar'],
  ['qatar', 'Großer Preis von Katar'],
  ['yas marina', 'Großer Preis von Abu Dhabi'],
  ['abu dhabi', 'Großer Preis von Abu Dhabi'],
];

export function raceNameGerman(
  raceName: string | null | undefined,
  country: string,
  locality?: string | null,
): string {
  const blob = [raceName ?? '', locality ?? '', country ?? ''].join(' ').toLowerCase();
  for (const [needle, german] of GP_NAME_KEYWORDS) {
    if (blob.includes(needle)) return german;
  }
  return gpNameFromCountry(country);
}
