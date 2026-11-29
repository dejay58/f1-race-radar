/**
 * Dauerbetrieb – „immer an" für Bildschirm und Live-Daten.
 *
 * Warum es das gibt (Befund vom Gerät, 29.11.2026, Rennen Katar):
 * iOS friert JavaScript ein, sobald der Bildschirm ausgeht oder die App in den
 * Hintergrund wandert. Die Live-Verbindung stand dann still – und mit ihr der
 * Diagnose-Beacon: im Log fehlten ab 16:50 schlicht alle Pakete, obwohl die App
 * offen war. Ohne diesen Hebel hilft der beste Verbindungskern nichts, weil er
 * nicht weiterlaufen darf.
 *
 * Zwei Hebel, unterschiedlich weit reichend:
 *
 *   1. Bildschirm wach halten (expo-keep-awake)
 *      Wirkt SOFORT per Funk-Update: Das native Modul (KeepAwakeModule.swift)
 *      steckt als Abhängigkeit von `expo` bereits in Build 14. Blind aufrufen
 *      wäre trotzdem falsch – wäre das Modul nicht da, würde die App beim Start
 *      abstürzen. Deshalb wird VORHER mit isAvailableAsync() gefragt und das
 *      Ergebnis in den Einstellungen angezeigt („auf diesem Gerät verfügbar").
 *
 *   2. Audio-Sitzung auf Hintergrundbetrieb stellen (expo-audio)
 *      iOS lässt eine App im Hintergrund nur weiterarbeiten, wenn sie etwas
 *      abspielt UND `UIBackgroundModes: audio` in der Info.plist steht. Die
 *      Audio-Sitzung wird hier gesetzt; der Info.plist-Eintrag steht in
 *      app.json und greift ab dem nächsten Build – Funk-Updates dürfen die
 *      Info.plist nicht ändern (Apple-Vorgabe). Bis dahin gilt: Bildschirm
 *      bleibt an, die App läuft durch, solange sie offen ist.
 *
 * Der Dauerbetrieb kostet Strom. Deshalb ist er ein Schalter in den
 * Einstellungen und kein Zwang – und er wird beim Verlassen der App gestoppt.
 */

import { setAudioModeAsync } from 'expo-audio';
import {
  activateKeepAwakeAsync,
  deactivateKeepAwake,
  isAvailableAsync,
} from 'expo-keep-awake';

/** Kennung, damit mehrere Stellen einander nicht ins Gehege kommen. */
const TAG = 'f1-radar-dauerbetrieb';

export type DauerbetriebInfo = {
  /** Ist das Bauteil auf diesem Gerät überhaupt vorhanden? */
  verfuegbar: boolean;
  /** Hält die App den Bildschirm gerade wach? */
  aktiv: boolean;
  /** Warum wurde eingeschaltet (z. B. „app-offen") – für die Diagnose. */
  grund: string;
  /** Ist die Audio-Sitzung für Hintergrundbetrieb gesetzt? */
  hintergrund: boolean;
  /** Klartext, falls etwas nicht ging – ohne Fachchinesisch. */
  meldung: string;
};

type KeepAwakeZugriff = {
  isAvailableAsync: () => Promise<boolean>;
  activateKeepAwakeAsync: (tag?: string) => Promise<void>;
  deactivateKeepAwake: (tag?: string) => Promise<void>;
};

/**
 * Testhaken: Die Prüfungen laufen am Rechner ohne iOS, also ohne natives
 * Modul. `modul` ersetzt den Keep-Awake-Zugriff, `audio` die Audio-Sitzung,
 * `protokoll` sammelt die Aufrufe.
 */
export const dauerbetriebTest: {
  modul: KeepAwakeZugriff | null;
  audio: ((modus: Record<string, unknown>) => Promise<void>) | null;
  protokoll: string[];
} = { modul: null, audio: null, protokoll: [] };

let info: DauerbetriebInfo = {
  verfuegbar: false,
  aktiv: false,
  grund: '',
  hintergrund: false,
  meldung: '',
};

/** Aktueller Stand – unveränderliche Kopie, damit nichts von außen umfällt. */
export function dauerbetriebInfo(): DauerbetriebInfo {
  return { ...info };
}

function zugriff(): KeepAwakeZugriff {
  if (dauerbetriebTest.modul) return dauerbetriebTest.modul;
  return { isAvailableAsync, activateKeepAwakeAsync, deactivateKeepAwake };
}

/**
 * Fragt das Gerät, ob der Bildschirm wach gehalten werden kann. Gibt `false`
 * zurück statt zu werfen – die App muss auch ohne dieses Bauteil laufen.
 */
export async function dauerbetriebVerfuegbar(): Promise<boolean> {
  try {
    const da = await zugriff().isAvailableAsync();
    info = { ...info, verfuegbar: !!da };
    return !!da;
  } catch (e: any) {
    info = {
      ...info,
      verfuegbar: false,
      meldung: 'Prüfung fehlgeschlagen: ' + String(e?.message ?? e).slice(0, 80),
    };
    return false;
  }
}

/** Schaltet den Wachhalter ein. Gibt den neuen Stand zurück. */
export async function dauerbetriebStarten(grund: string): Promise<DauerbetriebInfo> {
  dauerbetriebTest.protokoll.push('starten:' + grund);
  const z = zugriff();
  try {
    const da = await z.isAvailableAsync();
    if (!da) {
      info = {
        ...info,
        verfuegbar: false,
        aktiv: false,
        grund,
        meldung: 'Auf diesem Gerät nicht vorhanden – Bildschirm muss von Hand an bleiben',
      };
      return dauerbetriebInfo();
    }
    await z.activateKeepAwakeAsync(TAG);
    info = { ...info, verfuegbar: true, aktiv: true, grund, meldung: '' };
  } catch (e: any) {
    info = {
      ...info,
      aktiv: false,
      grund,
      meldung: String(e?.message ?? e).slice(0, 120),
    };
  }
  return dauerbetriebInfo();
}

/** Schaltet den Wachhalter aus – wichtig für den Akku. */
export async function dauerbetriebStoppen(grund = 'ausgeschaltet'): Promise<DauerbetriebInfo> {
  dauerbetriebTest.protokoll.push('stoppen:' + grund);
  try {
    await zugriff().deactivateKeepAwake(TAG);
  } catch {
    /* Ausschalten darf nie scheitern */
  }
  info = { ...info, aktiv: false, grund };
  return dauerbetriebInfo();
}

/**
 * Stellt die Audio-Sitzung so ein, dass (a) Töne auch bei lautlosem Schalter
 * kommen und (b) die App im Hintergrund weiterlaufen DARF – Letzteres wirkt
 * erst mit `UIBackgroundModes: audio` in der Info.plist, also ab dem nächsten
 * Build. `mixWithOthers`, damit Navi oder Musik nicht abgewürgt werden.
 */
export async function dauerbetriebHintergrund(): Promise<boolean> {
  dauerbetriebTest.protokoll.push('hintergrund');
  const fn = dauerbetriebTest.audio ?? (setAudioModeAsync as any);
  try {
    await fn({
      playsInSilentMode: true,
      shouldPlayInBackground: true,
      interruptionMode: 'mixWithOthers',
    });
    info = { ...info, hintergrund: true };
    return true;
  } catch (e: any) {
    info = {
      ...info,
      hintergrund: false,
      meldung: 'Audio: ' + String(e?.message ?? e).slice(0, 90),
    };
    return false;
  }
}
