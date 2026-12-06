/**
 * Persistenz auf dem Gerät (AsyncStorage).
 *
 * Gespeichert werden: Rennkalender, Einstellungen, welche Erinnerungen bereits
 * als iOS-Mitteilung eingeplant sind und wann der Kalender zuletzt geholt wurde.
 * Nichts davon verlässt das iPhone.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';

import type { CalendarPayload } from './calendar';
import type { Settings } from './types';
import { mischeEinstellungen } from './types';

export const KEYS = {
  calendar: '@f1radar/calendar',
  settings: '@f1radar/settings',
  scheduled: '@f1radar/scheduled',
  lastReminderSync: '@f1radar/lastReminderSync',
  tvListings: '@f1radar/tvListings',
} as const;

/** Welche Session-UIDs als Mitteilung eingeplant sind (mit Startzeit zum Abgleich) */
export interface ScheduledEntry {
  uid: string;
  startUtc: number;
  notifyAtUtc: number;
  ids: string[];
  scheduledAtUtc: number;
  /** Sound zum Zeitpunkt der Planung – ändert er sich, wird neu geplant */
  sound?: string;
}

async function readJson<T>(key: string): Promise<T | null> {
  try {
    const raw = await AsyncStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

async function writeJson(key: string, value: unknown): Promise<void> {
  try {
    await AsyncStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Speicher voll o. Ä. – die App bleibt benutzbar, nur ohne Cache.
  }
}

export const storage = {
  loadCalendar: () => readJson<CalendarPayload>(KEYS.calendar),
  saveCalendar: (payload: CalendarPayload) => writeJson(KEYS.calendar, payload),

  async loadSettings(): Promise<Settings> {
    const saved = await readJson<Partial<Settings>>(KEYS.settings);
    const { settings, angleichen } = mischeEinstellungen(saved);
    // Einmalig zurueckschreiben, damit die Marke sitzt und eine spaetere
    // bewusste Entscheidung des Anwenders nicht mehr ueberschrieben wird.
    if (angleichen) await writeJson(KEYS.settings, settings);
    return settings;
  },
  saveSettings: (settings: Settings) => writeJson(KEYS.settings, settings),

  loadScheduled: async (): Promise<ScheduledEntry[]> =>
    (await readJson<ScheduledEntry[]>(KEYS.scheduled)) ?? [],
  saveScheduled: (entries: ScheduledEntry[]) => writeJson(KEYS.scheduled, entries),
};
