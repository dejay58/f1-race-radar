/**
 * Format-Helfer der Pitwall – bewusst identisch zur Web-Version (app.js),
 * damit Zeiten, Pfeile und Farben 1:1 gleich aussehen.
 */

import { toVienna } from '../time';

/** Status-Codes des F1-Feeds -> Bedeutungsklasse (wie Web: purple/green/yellow). */
export function statusCls(code: any): string {
  const n = Number(code);
  if (n === 1) return 'purple';
  if (n === 2) return 'green';
  if (n === 3) return 'yellow';
  return '';
}

/** Mini-Sektor-Code -> CSS-Klassen-Suffix m1..m4 (wie Web). */
export function miniCls(code: any): string {
  const n = Number(code);
  if (n >= 1 && n <= 4) return `m${n}`;
  return '';
}

export const CLS_COLOR: Record<string, string> = {
  purple: '#b35cff',
  green: '#00d26a',
  yellow: '#ffd500',
  blue: '#3b82f6',
  stopped: '#ff3344',
};

export const MINI_COLOR: Record<string, string> = {
  m1: '#00d26a',
  m2: '#b35cff',
  m3: '#ffd500',
  m4: '#3b82f6',
};

export const TYRE_COLOR: Record<string, string> = {
  SOFT: '#ff3f5e',
  MEDIUM: '#ffd500',
  HARD: '#ececec',
  INTERMEDIATE: '#3ee06f',
  WET: '#3aa0ff',
};

export const TYRE_LETTER: Record<string, string> = {
  SOFT: 'S',
  MEDIUM: 'M',
  HARD: 'H',
  INTERMEDIATE: 'I',
  WET: 'W',
};

export function tyreColor(compound: string | null | undefined): string {
  const c = String(compound ?? '').toUpperCase();
  return TYRE_COLOR[c] || '#8b92ad';
}

export function tyreLetter(compound: string | null | undefined): string {
  const c = String(compound ?? '').toUpperCase();
  return TYRE_LETTER[c] || (c ? c.charAt(0) : '?');
}

/** Flaggen-Banner-Farben (Hintergrund / Text) wie style.css der Web-Version. */
export function flagColors(cls: string): { bg: string; fg: string } {
  switch (cls) {
    case 'green':
      return { bg: '#00a33f', fg: '#ffffff' };
    case 'yellow':
      return { bg: '#ffd500', fg: '#141414' };
    case 'sc':
      return { bg: '#ff8c00', fg: '#141414' };
    case 'vsc':
      return { bg: '#ff6a00', fg: '#141414' };
    case 'red':
      return { bg: '#e10600', fg: '#ffffff' };
    case 'chequered':
      return { bg: '#101010', fg: '#ffffff' };
    default:
      return { bg: '#1b2033', fg: '#8b92ad' };
  }
}

/** Status-Badges der Fahrerzeile (PIT, DNF, STOP, …) – Farben wie Web. */
export function badgeColors(status: string): { bg: string; fg: string } | null {
  switch (status) {
    case 'PIT':
      return { bg: '#7a4b00', fg: '#ffc864' };
    case 'PIT-OUT':
      return { bg: '#4a3a10', fg: '#e8cf8f' };
    case 'DNF':
      return { bg: '#4a1016', fg: '#ff8a93' };
    case 'STOP':
      return { bg: '#551010', fg: '#ff9b9b' };
    case 'OUT':
      return { bg: '#333a55', fg: '#aab1c9' };
    case 'Finished':
      return { bg: '#0c3b2a', fg: '#57e389' };
    default:
      return null;
  }
}

/**
 * F1-Gap-Werte: „+0.859" bleibt, „1 Lap"/„2 LAPS" wird wie im Web zu „1L".
 */
export function lapGap(value: any): string {
  if (value == null || value === '') return '';
  const s = String(value).trim();
  const laps = /^(\d+)\s*lap/i.exec(s);
  if (laps) return `${laps[1]}L`;
  return s;
}

/** Sessions-Uhr „01:23:45" -> Sekunden (für den lokalen Mitlauf-Takt). */
export function parseClock(text: any): number | null {
  if (text == null) return null;
  if (typeof text === 'number') return text;
  const m = /^(\d+):(\d{1,2}):(\d{1,2})(?:\.(\d+))?$/.exec(String(text).trim());
  if (m) return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]);
  const m2 = /^(\d{1,2}):(\d{1,2})(?:\.(\d+))?$/.exec(String(text).trim());
  if (m2) return Number(m2[1]) * 60 + Number(m2[2]);
  const f = parseFloat(String(text));
  return Number.isFinite(f) ? f : null;
}

/** Rundenzeit „1:36.450" -> Sekunden (für Vergleiche/Bestlisten). */
export function lapSec(s: any): number | null {
  if (s == null) return null;
  const m = /^(\d+):(\d+\.\d+)$/.exec(String(s));
  if (m) return Number(m[1]) * 60 + Number(m[2]);
  const f = parseFloat(String(s));
  return Number.isFinite(f) ? f : null;
}

/** Restzeit-Anzeige wie Web: --:-- / M:SS / H:MM:SS. */
export function fmtClock(sec: number | null): string {
  if (sec == null) return '--:--';
  const s = Math.max(0, Math.ceil(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (h > 0) return `${h}:${pad(m)}:${pad(r)}`;
  return `${pad(m)}:${pad(r)}`;
}

/** Countdown wie Web: „2 T 04:31" / „1:04:31" / „04:31". */
export function fmtDur(totalSec: number): string {
  const s = Math.max(0, Math.floor(totalSec));
  const pad = (n: number) => String(n).padStart(2, '0');
  if (s >= 86400) {
    const d = Math.floor(s / 86400);
    const h = Math.floor((s % 86400) / 3600);
    const m = Math.floor((s % 3600) / 60);
    return `${d} T ${pad(h)}:${pad(m)}`;
  }
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (h > 0) return `${h}:${pad(m)}:${pad(sec)}`;
  return `${pad(m)}:${pad(sec)}`;
}

/** Windrichtungs-Pfeil wie Web. */
export function windArrow(deg: number): string {
  const dirs = ['↑', '↗', '→', '↘', '↓', '↙', '←', '↖'];
  const d = ((deg % 360) + 360) % 360;
  return `${dirs[Math.round(d / 45) % 8]} ${Math.round(d)}°`;
}

/** „vor 12 s / vor 3 Min / vor 2 h" wie Web. */
export function ageStr(iso: string | number | null | undefined): string {
  if (iso == null || iso === '') return '–';
  const t = typeof iso === 'number' ? iso : Date.parse(iso);
  if (!Number.isFinite(t)) return '–';
  const d = (Date.now() - t) / 1000;
  if (d < 5) return 'gerade eben';
  if (d < 90) return `vor ${Math.round(d)} s`;
  if (d < 5400) return `vor ${Math.round(d / 60)} Min.`;
  return `vor ${Math.round(d / 3600)} h`;
}

/** Uhrzeit HH:MM aus ISO-Zeitstempel in Wiener Zeit (nie Gerätezeit). */
export function fmtTimeVienna(iso: string | null | undefined): string {
  if (!iso) return '';
  const t = Date.parse(/Z|[+-]\d{2}:?\d{2}$/.test(iso) ? iso : `${iso}Z`);
  if (!Number.isFinite(t)) return '';
  const v = toVienna(t);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(v.hour)}:${pad(v.minute)}`;
}

/** Lesbarer Text für den weißen/hellen Kontrast (Karten-Farben). */
export function contrastText(hex: string): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
  if (!m) return '#fff';
  const n = parseInt(m[1], 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return 0.299 * r + 0.587 * g + 0.114 * b > 150 ? '#111' : '#fff';
}
