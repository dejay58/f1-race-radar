/**
 * Erinnerungen als LOKALE iOS-Mitteilungen.
 *
 * Der ganze Zeitplan wird einmal berechnet und im Gerät hinterlegt. Danach
 * klingelt das iPhone auch dann pünktlich, wenn die App geschlossen ist, kein
 * Netz besteht oder der Flugmodus aktiv ist – es ist kein Server beteiligt.
 *
 * Vorlaufzeiten (wie in der Web-Version):
 *   Rennen              30 Minuten vorher
 *   Qualifying          10 Minuten vorher
 *   Sprint-Qualifying   10 Minuten vorher
 *   Sprintrennen        15 Minuten vorher
 *   Trainings            10 Minuten vorher (einstellbar; Standard: nur Anzeige)
 *
 * Vorlauf 0 bedeutet bei allen Sessionarten „keine Erinnerung".
 */

import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import { KIND_ICON, SESSION_LABEL } from './broadcasters';
import type { CalendarPayload } from './calendar';
import { soundValueFor } from './reminderSounds';
import { storage, type ScheduledEntry } from './storage';
import { fmtFull } from './time';
import type { Session, SessionKind, Settings } from './types';

export const CATEGORY_ID = 'f1-reminder';
export const ACTION_OPEN_LIVE = 'open-live';
export const CHANNEL_ID = 'f1-radar';

/** Muss ganz am Anfang der App laufen, sonst erscheinen Mitteilungen nicht,
 *  während die App offen ist. */
export function configureNotifications(): void {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });

  // Aktionstaste: direkt ins Live-Timing springen
  try {
    void Notifications.setNotificationCategoryAsync(CATEGORY_ID, [
      {
        identifier: ACTION_OPEN_LIVE,
        buttonTitle: 'Live-Timing öffnen',
        options: { opensAppToForeground: true },
      },
    ]);
  } catch {
    /* ältere SDKs – die Erinnerung funktioniert trotzdem */
  }

  if (Platform.OS === 'android') {
    void Notifications.setNotificationChannelAsync(CHANNEL_ID, {
      name: 'Rennerinnerungen',
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: '#e10600',
    });
  }
}

export async function ensurePermissions(): Promise<boolean> {
  try {
    const current = await Notifications.getPermissionsAsync();
    if (current.granted) return true;
    const asked = await Notifications.requestPermissionsAsync({
      ios: { allowAlert: true, allowSound: true, allowBadge: true },
    });
    return !!asked.granted || asked.ios?.status === Notifications.IosAuthorizationStatus.PROVISIONAL;
  } catch {
    return false;
  }
}

/** Vorlauf in Minuten je Session-Art */
export function leadMinutesFor(kind: SessionKind, settings: Settings): number {
  switch (kind) {
    case 'race':
      return settings.leadRace;
    case 'qualifying':
    case 'sprint_qualifying':
      return settings.leadQualifying;
    case 'sprint':
      return settings.leadSprint;
    case 'practice':
      // ?? 10 schützt Einstellungen, die vor diesem Feld gespeichert wurden
      return settings.leadPractice ?? 10;
    default:
      return settings.leadQualifying;
  }
}

/** Soll für diese Session überhaupt erinnert werden? */
export function shouldRemind(session: Session, settings: Settings): boolean {
  if (!settings.remindersEnabled) return false;
  // session.reminderEnabled enthält bereits die Einzel-Ausnahmen (decorate.ts)
  const override = settings.reminderOverrides?.[session.uid];
  if (override === false) return false;
  if (!session.reminderEnabled) return false;
  // Trainings: global abschaltbar, aber einzeln per Glocke (override === true) aktivierbar
  if (session.kind === 'practice' && !settings.notifyPractice && override !== true) return false;
  // Vorlauf 0 = „keine Erinnerung" (so steht es auch im Einstellungs-Stepper)
  if (leadMinutesFor(session.kind, settings) <= 0) return false;
  if (
    settings.broadcasterFilter.length > 0 &&
    session.broadcaster &&
    !settings.broadcasterFilter.includes(session.broadcaster)
  ) {
    return false;
  }
  return true;
}

/** "05:00 min" -> lesbare Restzeit */
function formatLead(minutes: number): string {
  if (minutes <= 0) return 'jetzt';
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m === 0 ? `${h} Std` : `${h} Std ${m} min`;
}

export interface ReminderMessage {
  title: string;
  body: string;
}

/** Gleicher Aufbau wie die Mitteilungen der Web-Version. */
export function buildMessage(session: Session, settings: Settings): ReminderMessage {
  const lead = leadMinutesFor(session.kind, settings);
  const icon = KIND_ICON[session.kind] ?? '🏁';
  const lines: string[] = [`${session.raceNameDe} – Lauf ${session.round}/${session.season}`];
  lines.push(`Start: ${fmtFull(session.startUtc)} Uhr`);
  if (lead > 0) lines.push(`⏳ Noch ${formatLead(lead)}`);
  if (session.broadcaster) {
    lines.push(
      session.broadcasterConfirmed
        ? `📺 ${session.broadcaster} (im TV-Programm bestätigt)`
        : `📺 ${session.broadcaster}`,
    );
  }
  return {
    title: `${icon} Formel 1 – ${SESSION_LABEL[session.sessionType] ?? session.label}`,
    body: lines.join('\n'),
  };
}

export interface SyncResult {
  added: number;
  kept: number;
  removed: number;
  total: number;
  /** Wegen des iOS-Limits (64) nicht eingeplant – rückt beim nächsten Sync nach */
  skipped: number;
  permissionsGranted: boolean;
  errors: string[];
}

/**
 * iOS nimmt pro App höchstens 64 ausstehende lokale Mitteilungen an; alles
 * darüber wird still verworfen – das wären ausgerechnet die letzten Rennen der
 * Saison. Deshalb wird nur ein rollierendes Fenster der nächsten Termine
 * eingeplant. Jeder Sync (App-Start, Vordergrund, Refresh, Einstellungsänderung)
 * schiebt das Fenster nach.
 */
export const MAX_SCHEDULED = 60;

/**
 * Gleicht den Zeitplan im Gerät mit dem Kalender ab: Neue Erinnerungen werden
 * eingeplant, überflüssige gestrichen, bestehende unverändert gelassen.
 */
export async function syncReminders(
  payload: CalendarPayload,
  settings: Settings,
  nowUtcMs: number = Date.now(),
): Promise<SyncResult> {
  const result: SyncResult = {
    added: 0,
    kept: 0,
    removed: 0,
    total: 0,
    skipped: 0,
    permissionsGranted: false,
    errors: [],
  };

  const granted = await ensurePermissions();
  result.permissionsGranted = granted;
  if (!granted) {
    result.errors.push('Mitteilungen sind ausgeschaltet (Systemeinstellungen)');
    return result;
  }

  const previous = await storage.loadScheduled();
  const previousByUid = new Map(previous.map((e) => [e.uid, e]));
  const next: ScheduledEntry[] = [];

  // Erster Durchlauf: welche Termine sind grundsätzlich fällig, und welche
  // davon passen ins iOS-Fenster der nächsten MAX_SCHEDULED Mitteilungen?
  const candidates: Array<{ uid: string; notifyAt: number }> = [];
  for (const weekend of payload.weekends) {
    for (const session of weekend.sessions) {
      const notifyAt = session.startUtc - leadMinutesFor(session.kind, settings) * 60_000;
      if (!shouldRemind(session, settings) || notifyAt <= nowUtcMs) continue;
      candidates.push({ uid: session.uid, notifyAt });
    }
  }
  candidates.sort((a, b) => a.notifyAt - b.notifyAt);
  const allowed = new Set(candidates.slice(0, MAX_SCHEDULED).map((c) => c.uid));
  result.skipped = Math.max(0, candidates.length - allowed.size);

  for (const weekend of payload.weekends) {
    for (const session of weekend.sessions) {
      const lead = leadMinutesFor(session.kind, settings);
      const notifyAt = session.startUtc - lead * 60_000;
      const existing = previousByUid.get(session.uid);

      // Vergangene/stumme Termine und alles außerhalb des iOS-Fensters nicht
      // einplanen; eine bestehende Planung dann wegnehmen.
      if (!shouldRemind(session, settings) || notifyAt <= nowUtcMs || !allowed.has(session.uid)) {
        if (existing && existing.notifyAtUtc > nowUtcMs) {
          await cancelIds(existing.ids);
          result.removed += 1;
        }
        continue;
      }

      if (
        existing &&
        existing.notifyAtUtc === notifyAt &&
        existing.startUtc === session.startUtc &&
        existing.ids.length > 0 &&
        (existing.sound ?? 'default') === soundValueFor(settings.reminderSound)
      ) {
        next.push(existing);
        result.kept += 1;
        continue;
      }

      if (existing) {
        await cancelIds(existing.ids);
        result.removed += 1;
      }

      const msg = buildMessage(session, settings);
      const ids: string[] = [];
      try {
        const id = await Notifications.scheduleNotificationAsync({
          content: {
            title: msg.title,
            body: msg.body,
            data: {
              uid: session.uid,
              kind: session.kind,
              startUtc: session.startUtc,
              goLive: true,
            },
            sound: soundValueFor(settings.reminderSound),
            categoryIdentifier: CATEGORY_ID,
          },
          trigger: {
            type: Notifications.SchedulableTriggerInputTypes.DATE,
            date: new Date(notifyAt),
            ...(Platform.OS === 'android' ? { channelId: CHANNEL_ID } : {}),
          },
        });
        ids.push(String(id));
        result.added += 1;
      } catch (e: any) {
        result.errors.push(`${session.uid}: ${String(e?.message ?? e).slice(0, 60)}`);
      }

      if (ids.length > 0) {
        next.push({
          uid: session.uid,
          startUtc: session.startUtc,
          notifyAtUtc: notifyAt,
          ids,
          scheduledAtUtc: nowUtcMs,
          sound: soundValueFor(settings.reminderSound),
        });
      }
    }
  }

  // Alles, was nicht mehr vorkommt, stornieren (z. B. verschobene Termine)
  const keepUids = new Set(next.map((e) => e.uid));
  for (const entry of previous) {
    if (!keepUids.has(entry.uid)) {
      await cancelIds(entry.ids);
      result.removed += 1;
    }
  }

  await storage.saveScheduled(next);
  result.total = next.length;
  return result;
}

async function cancelIds(ids: string[]): Promise<void> {
  for (const id of ids) {
    try {
      await Notifications.cancelScheduledNotificationAsync(String(id));
    } catch {
      /* bereits ausgelöst oder unbekannt */
    }
  }
}

export async function cancelEverything(): Promise<void> {
  try {
    await Notifications.cancelAllScheduledNotificationsAsync();
  } catch {
    /* ignorieren */
  }
  await storage.saveScheduled([]);
}

/** Testmitteilung sofort – für die Einstellung „Ausprobieren" */
export async function sendTestNow(soundId?: string): Promise<boolean> {
  const granted = await ensurePermissions();
  if (!granted) return false;
  try {
    await Notifications.scheduleNotificationAsync({
      content: {
        title: '🏁 Formel 1 – Testmitteilung',
        body: 'So klingt deine Erinnerung.\nTon und Vorlaufzeiten kannst du hier einstellen.',
        sound: soundValueFor(soundId),
        categoryIdentifier: CATEGORY_ID,
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: new Date(Date.now() + 4000),
        ...(Platform.OS === 'android' ? { channelId: CHANNEL_ID } : {}),
      },
    });
    return true;
  } catch {
    return false;
  }
}

/** Wie viele Mitteilungen tatsächlich im Gerät liegen */
export async function countScheduled(): Promise<number> {
  try {
    const all = await Notifications.getAllScheduledNotificationsAsync();
    return all.length;
  } catch {
    return -1;
  }
}


/* =====================================================================
 * Flaggen-Meldung – Push bei jedem Wechsel des Streckenzustands
 * =====================================================================
 * Anwenderbefund 04.12.2026: „keine Pushnachricht bekommen oder auch keinen
 * Sound, wo auf rote Flagge gewechselt wurde am Ende". Zwei Ursachen, eine
 * davon ist die eigentliche:
 *
 *   1. Die App hatte während FP1 ÜBERHAUPT KEINE DATEN. Der Direktweg
 *      scheitert am WebSocket-Upgrade (W1/W2), und die Ausweichroute
 *      verbindet sich nur zu Qualifying/Sprint/Rennen – Trainings sind dort
 *      ausgespart. Ohne Daten kein Streckenzustand, ohne Zustand kein Ton.
 *      Das ist der Punkt, den der SSE-Transport (Kern 19) lösen soll.
 *   2. Es gab bisher nur einen Ton IN der App, keine Meldung ins
 *      Mitteilungszentrum. Die kommt hier dazu.
 *
 * Ehrliche Grenze: iOS friert JavaScript ein, sobald die App nicht mehr im
 * Vordergrund läuft. Diese Meldung kann also nur ausgelöst werden, solange
 * die App läuft und Daten empfängt. Eine Benachrichtigung bei gesperrtem
 * Gerät braucht einen Server, der sie schickt – das ist die Heimserver-Route,
 * die ausdrücklich nicht gewollt ist (R3).
 */

const FLAGGEN_TEXT: Record<string, { titel: string; text: string }> = {
  red:      { titel: '🔴 Rote Flagge',              text: 'Session unterbrochen – die Strecke ist gesperrt.' },
  sc:       { titel: '🚗 Safety Car',               text: 'Safety Car auf der Strecke.' },
  vsc:      { titel: '⚠️ Virtuelles Safety Car',    text: 'VSC aktiv – Tempo begrenzt.' },
  yellow:   { titel: '🟡 Gelbe Flagge',             text: 'Gelb auf der Strecke.' },
  ending:   { titel: '✅ VSC wird aufgehoben',      text: 'Die Strecke wird gleich wieder freigegeben.' },
  green:    { titel: '🟢 Strecke frei',             text: 'Alle Flaggen aufgehoben.' },
  chequered:{ titel: '🏁 Zielankunft',              text: 'Die Session ist beendet.' },
};

/**
 * Sofort-Meldung ins Mitteilungszentrum bei einem Flaggenwechsel.
 * Liefert false, wenn die Berechtigung fehlt oder das System ablehnt –
 * der Ton in der App ist davon unabhängig.
 */
/**
 * Sofort-Meldung ins Mitteilungszentrum bei einem Flaggenwechsel.
 * Liefert false, wenn die Berechtigung fehlt oder das System ablehnt -
 * der Ton in der App ist davon unabhaengig.
 *
 * U30 (05.12.2026) - ZWEITER FEHLER DER PUSH-KETTE: Hier stand vorher
 * `getPermissionsAsync()`, also eine reine ABFRAGE. Ohne Berechtigung
 * lieferte die Funktion still `false`. Geholt wurde die Berechtigung aber
 * nur von den Erinnerungen (`syncReminders`, `sendTestNow`): Wer nie eine
 * Erinnerung angelegt hat, wurde NIE gefragt, und die Flaggen-Mitteilung
 * konnte nie kommen. `ensurePermissions()` ist idempotent - bei bereits
 * erteilter Berechtigung wird nicht erneut gefragt.
 */
export async function flaggenMeldung(cls: string): Promise<boolean> {
  const inhalt = FLAGGEN_TEXT[cls];
  if (!inhalt) {
    letzterBerechtigungsstand = 'unbekannte Klasse ' + cls;
    return false;
  }
  try {
    const granted = await ensurePermissions();
    if (!granted) {
      const p = await Notifications.getPermissionsAsync();
      letzterBerechtigungsstand = `abgelehnt (${p.status})`;
      return false;
    }
    await Notifications.scheduleNotificationAsync({
      content: {
        title: inhalt.titel,
        body: inhalt.text,
        data: { flagge: cls, goLive: true },
        sound: 'default',
        categoryIdentifier: CATEGORY_ID,
      },
      // trigger: null = sofort, ohne Zeitplan
      trigger: null,
    });
    letzterBerechtigungsstand = 'erteilt';
    return true;
  } catch (e: any) {
    letzterBerechtigungsstand = `Fehler ${String(e?.message ?? e).slice(0, 40)}`;
    return false;
  }
}

/**
 * Warum die letzte Flaggen-Mitteilung nicht kam - fuer die Diagnose am Geraet.
 * Ohne diesen Wert war ein „nicht zugestellt“ eine Vermutung: Berechtigung fehlt,
 * das System lehnt ab, oder die Klasse ist unbekannt? (U30, 05.12.2026)
 */
export let letzterBerechtigungsstand = 'noch nicht geprueft';
