/**
 * Zeitrechnung für Europa/Wien – bewusst OHNE Intl.DateTimeFormat.
 *
 * Grund: Die JavaScript-Engine (Hermes) liefert auf iOS je nach Version
 * unvollständige Zeitzonen-Daten. Die Umstellung Sommer-/Winterzeit folgt in
 * Österreich einer festen Regel (letzter Sonntag im März bzw. Oktober, jeweils
 * 01:00 UTC), die sich exakt nachrechnen lässt. Damit ist die Anzeige auch
 * korrekt, wenn das iPhone selbst in einer anderen Zeitzone steht – die
 * Renntermine sollen immer in Wiener Zeit erscheinen.
 */

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

export const WEEKDAY_SHORT = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'] as const;
export const WEEKDAY_LONG = [
  'Sonntag',
  'Montag',
  'Dienstag',
  'Mittwoch',
  'Donnerstag',
  'Freitag',
  'Samstag',
] as const;

export interface ViennaParts {
  year: number;
  month: number; // 1-12
  day: number;
  hour: number;
  minute: number;
  second: number;
  weekday: number; // 0 = Sonntag
  offsetHours: 1 | 2;
  utcMs: number;
}

/** Letzter Sonntag eines Monats, 01:00 UTC (Zeitpunkt der EU-Umstellung). */
function lastSundayAt01Utc(year: number, monthIndex: number): number {
  const lastDayOfMonth = new Date(Date.UTC(year, monthIndex + 1, 0));
  const day = lastDayOfMonth.getUTCDate() - lastDayOfMonth.getUTCDay();
  return Date.UTC(year, monthIndex, day, 1, 0, 0);
}

/** true zwischen Ende März und Ende Oktober (MESZ, UTC+2). */
export function isSummerTime(utcMs: number): boolean {
  const year = new Date(utcMs).getUTCFullYear();
  const start = lastSundayAt01Utc(year, 2); // März
  const end = lastSundayAt01Utc(year, 9); // Oktober
  return utcMs >= start && utcMs < end;
}

export function viennaOffsetMs(utcMs: number): number {
  return isSummerTime(utcMs) ? 2 * HOUR : HOUR;
}

export function toVienna(utcMs: number): ViennaParts {
  const offset = viennaOffsetMs(utcMs);
  const local = new Date(utcMs + offset);
  return {
    year: local.getUTCFullYear(),
    month: local.getUTCMonth() + 1,
    day: local.getUTCDate(),
    hour: local.getUTCHours(),
    minute: local.getUTCMinutes(),
    second: local.getUTCSeconds(),
    weekday: local.getUTCDay(),
    offsetHours: offset === 2 * HOUR ? 2 : 1,
    utcMs,
  };
}

const pad = (n: number): string => (n < 10 ? `0${n}` : String(n));

/** "05:00" */
export function fmtTime(utcMs: number): string {
  const t = toVienna(utcMs);
  return `${pad(t.hour)}:${pad(t.minute)}`;
}

/** "So, 22.11.2026 05:00" */
export function fmtFull(utcMs: number): string {
  const t = toVienna(utcMs);
  return `${WEEKDAY_SHORT[t.weekday]}, ${pad(t.day)}.${pad(t.month)}.${t.year} ${pad(t.hour)}:${pad(t.minute)}`;
}

/** "So, 22.11." */
export function fmtDayShort(utcMs: number): string {
  const t = toVienna(utcMs);
  return `${WEEKDAY_SHORT[t.weekday]}, ${pad(t.day)}.${pad(t.month)}.`;
}

/** "Sonntag" */
export function fmtWeekdayLong(utcMs: number): string {
  return WEEKDAY_LONG[toVienna(utcMs).weekday];
}

/** Datumsteil in UTC, wie ihn das Kalender-API liefert: "2026-11-22" */
export function utcDateKey(utcMs: number): string {
  const d = new Date(utcMs);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

/** "2026-11-22T04:00:00Z" + optionale Uhrzeit -> UTC ms (null bei Müll) */
export function parseErgastDateTime(date?: string, time?: string): number | null {
  if (!date) return null;
  if (time) {
    const ms = Date.parse(`${date}T${time.replace('Z', '')}Z`);
    if (!Number.isNaN(ms)) return ms;
  }
  const ms = Date.parse(`${date}T00:00:00Z`);
  return Number.isNaN(ms) ? null : ms;
}

export interface Countdown {
  text: string;
  past: boolean;
  totalMinutes: number;
}

/** "in 2 Std 15 min" / "in 45 min" / "vor 3 min" / "jetzt" */
export function countdown(targetUtcMs: number, nowUtcMs: number = Date.now()): Countdown {
  const diff = targetUtcMs - nowUtcMs;
  const past = diff < 0;
  const abs = Math.abs(diff);
  const totalMinutes = Math.round(diff / MINUTE);
  const minutes = Math.floor(abs / MINUTE) % 60;
  const hours = Math.floor(abs / HOUR) % 24;
  const days = Math.floor(abs / (24 * HOUR));

  let body: string;
  if (abs < MINUTE) body = 'wenigen Sekunden';
  else if (days > 0) body = `${days} T${days === 1 ? 'ag' : 'agen'} ${hours} Std`;
  else if (hours > 0) body = `${hours} Std ${minutes} min`;
  else body = `${minutes} min`;

  if (abs < MINUTE) return { text: 'jetzt', past, totalMinutes };
  return { text: past ? `vor ${body}` : `in ${body}`, past, totalMinutes };
}

/** Minuten bis zum Ziel, auf ganze Minuten gerundet (negativ = vorbei). */
export function minutesUntil(targetUtcMs: number, nowUtcMs: number = Date.now()): number {
  return Math.round((targetUtcMs - nowUtcMs) / MINUTE);
}

/**
 * Dauer einer Session in Minuten – das Kalender-API liefert kein Ende.
 * Gleiche Werte wie in der Web-Version (Live-Fenster).
 */
export const SESSION_DURATION_MIN: Record<string, number> = {
  race: 165,
  sprint: 80,
  qualifying: 100,
  sprint_qualifying: 80,
  practice: 70,
};
