/**
 * Datenmodell der App – bewusst schlank gehalten und 1:1 kompatibel zu den
 * Begriffen der Web-Version (F1 Race Radar), damit beide gleich ticken.
 */

export type SessionType =
  | 'practice_1'
  | 'practice_2'
  | 'practice_3'
  | 'sprint_qualifying'
  | 'qualifying'
  | 'sprint'
  | 'race';

export type SessionKind =
  | 'practice'
  | 'sprint_qualifying'
  | 'qualifying'
  | 'sprint'
  | 'race';

export interface Session {
  uid: string;
  season: number;
  round: number;
  sessionType: SessionType;
  kind: SessionKind;
  /** Deutsche Bezeichnung, z. B. "Rennen", "Qualifying", "1. Freies Training" */
  label: string;
  /** Startzeit als UTC-Epoch-Millisekunden */
  startUtc: number;
  raceName: string;
  raceNameDe: string;
  country: string;
  countryDe: string;
  locality: string;
  circuit: string;
  /** Streckenkoordinaten für den Wetter-Fallback (Open-Meteo) */
  lat: number | null;
  lon: number | null;
  /** ORF 1 oder ServusTV – null, wenn unbekannt */
  broadcaster: string | null;
  /** true, wenn der Sender im TV-Programm bestätigt wurde */
  broadcasterConfirmed: boolean;
  reminderEnabled: boolean;
  /** Zeitpunkt der Erinnerung (UTC ms) oder null */
  notifyAtUtc: number | null;
  leadMinutes: number | null;
}

export interface RaceWeekend {
  uid: string;
  season: number;
  round: number;
  raceName: string;
  raceNameDe: string;
  country: string;
  countryDe: string;
  locality: string;
  circuit: string;
  raceStartUtc: number;
  broadcaster: string | null;
  broadcasterConfirmed: boolean;
  hasSprint: boolean;
  sessions: Session[];
}

export interface TvListing {
  channel: string;
  channelName: string;
  startUtc: number;
  stopUtc: number;
  title: string;
  subtitle: string;
}

export interface Settings {
  /** Vorlauf in Minuten – wie in der Web-Version: Rennen 30, Quali 10, Sprint 15, Training 10 */
  leadRace: number;
  leadQualifying: number;
  leadSprint: number;
  /** Vorlauf für Trainings; gilt nur bei notifyPractice oder einzeln aktivierter Session */
  leadPractice: number;
  /** Auch an Trainings erinnern (Standard: nur Anzeige) */
  notifyPractice: boolean;
  remindersEnabled: boolean;
  liveAutoConnect: boolean;
  liveLeadMin: number;
  liveTrailMin: number;
  /** Nur Rennen dieser Sender erinnern; leer = alle */
  broadcasterFilter: string[];
  /** Einzelne Sessions stumm schalten: uid -> false */
  reminderOverrides: Record<string, boolean>;
  /** Live-Daten zur Not über den eigenen Server holen */
  useFallbackServer: boolean;
  /**
   * Stand der Backup-Vorgabe. Fehlt die Marke in gespeicherten Einstellungen,
   * wird `useFallbackServer` einmal auf AN angeglichen (Bau 18, 06.12.2026).
   */
  backupVorgabeStand: number;
  /** Signalton beim Wechsel auf Gelb / Safety Car / VSC / Rot */
  flagSounds: boolean;
  /** Ton der Erinnerungen: 'default' | 'ping' | 'beep' | 'chime' | 'horn' | 'engine' | 'flyby' (Standard) */
  reminderSound: string;
  /**
   * Dauerbetrieb („immer an"): Der Bildschirm bleibt wach, solange die App offen
   * ist. Nötig, weil iOS JavaScript einfriert, sobald das Gerät ausgeht – die
   * Live-Daten und der Diagnose-Beacon standen dann still (Befund 29.11.2026).
   */
  dauerbetrieb: boolean;
}

/** Stand der Backup-Vorgabe – siehe mischeEinstellungen() am Ende dieser Datei. */
export const BACKUP_VORGABE_STAND = 18;

export const DEFAULT_SETTINGS: Settings = {
  leadRace: 30,
  leadQualifying: 10,
  leadSprint: 15,
  leadPractice: 10,
  notifyPractice: false,
  remindersEnabled: true,
  liveAutoConnect: true,
  liveLeadMin: 20,
  liveTrailMin: 15,
  broadcasterFilter: [],
  reminderOverrides: {},
  useFallbackServer: true,
  backupVorgabeStand: BACKUP_VORGABE_STAND,
  flagSounds: true,
  reminderSound: 'flyby',
  // Standard EIN: Ohne ihn geht das Gerät mitten im Rennen aus und die
  // Verbindung steht still. Wer Strom sparen will, schaltet ihn in den
  // Einstellungen ab. storage.loadSettings() mischt DEFAULT_SETTINGS vor die
  // gespeicherten Werte, also bekommen auch bestehende Installationen das Feld.
  dauerbetrieb: true,
};

/**
 * Mischt gespeicherte Einstellungen ueber die Vorgaben und gleicht die
 * Backup-Vorgabe EINMALIG an. Rein, damit ohne Geraetespeicher pruefbar.
 *
 * Anlass (Anwender, 06.12.2026): Der Backup-Server soll standardmaessig AN
 * sein. Die Vorgabe war zwar schon `true`, aber loadSettings() legt die
 * gespeicherten Werte DARUEBER – eine aeltere Installation, die den Schalter
 * einmal als `false` gespeichert hat, behielt ihn deshalb fuer immer.
 * `angleichen` meldet, ob das Ergebnis zurueckgeschrieben werden muss;
 * danach gilt eine bewusste Wahl des Anwenders wieder.
 */
export function mischeEinstellungen(saved: Partial<Settings> | null | undefined): {
  settings: Settings;
  angleichen: boolean;
} {
  const settings: Settings = { ...DEFAULT_SETTINGS, ...(saved ?? {}) };
  const angleichen = Number(saved?.backupVorgabeStand ?? 0) < BACKUP_VORGABE_STAND;
  if (angleichen) {
    settings.useFallbackServer = true;
    settings.backupVorgabeStand = BACKUP_VORGABE_STAND;
  }
  return { settings, angleichen };
}

/** Rohdaten des Kalender-APIs (jolpica / Ergast-Format) */
export interface ErgastRace {
  season: string;
  round: string;
  raceName: string;
  date: string;
  time?: string;
  FirstPractice?: { date: string; time?: string };
  SecondPractice?: { date: string; time?: string };
  ThirdPractice?: { date: string; time?: string };
  Qualifying?: { date: string; time?: string };
  SprintQualifying?: { date: string; time?: string };
  Sprint?: { date: string; time?: string };
  Circuit?: {
    circuitId?: string;
    circuitName?: string;
    Location?: { lat?: string; long?: string; locality?: string; country?: string };
  };
}
