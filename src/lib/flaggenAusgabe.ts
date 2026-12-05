/**
 * Flaggen-Ausgabe: Ton + Mitteilung bei JEDEM Wechsel des Streckenzustands.
 *
 * U30 (05.12.2026). Dieser Baustein ist neu, weil die Ausgabe bis dahin an
 * drei Stellen gleichzeitig scheitern konnte und jede für sich unsichtbar war:
 *
 *  1. Die Signale wurden nur im DIREKT-Weg gesammelt (`engine.sync()`); der
 *     Backup-Weg `ingestSnapshot()` erkannte keinen Wechsel (behoben in U29).
 *  2. `flaggenMeldung()` fragte die Berechtigung nur AB, statt sie zu holen –
 *     wer nie eine Erinnerung angelegt hat, wurde nie gefragt.
 *  3. Ton und Mitteilung hingen AUSSCHLIESSLICH in `Live.tsx`, und dieser
 *     Bildschirm wird nur eingehängt, wenn der Live-Tab offen ist. Auf jedem
 *     anderen Tab blieb die App stumm.
 *
 * Deshalb: die Ausgabe lebt hier, wird von `App.tsx` sekündlich aufgerufen und
 * ist unabhängig vom offenen Tab. Alle Abhängigkeiten sind als Haken
 * übergeben, damit die Logik unter Node prüfbar bleibt (test/logik-test.js).
 *
 * Zweitens: Ton und Mitteilung sind GETRENNT geschaltet. Der Schalter
 * „Flaggen-Töne“ steuert nur den Ton. Die Mitteilung ins Mitteilungszentrum
 * kommt weiterhin, denn stumm heißt nicht unwissend.
 */

import { liveClient } from './liveTiming';
import { flaggenMeldung, letzterBerechtigungsstand } from './notifications';
import { pitwallEngine } from './pitwall/engine';
import { playFlagSound } from './pitwall/flagSound';

export type FlaggenAusgabeErgebnis = {
  /** Wechsel in der Reihenfolge ihres Eintreffens; leer = nichts anstehend */
  wechsel: string[];
  /** Klasse, die getönt werden sollte (null = nichts) */
  ton: string | null;
  /** true, wenn das System die Mitteilung angenommen hat */
  push: boolean;
};

export type FlaggenHaken = {
  consume: () => string | null;
  spielen: (cls: string) => Promise<void>;
  melden: (cls: string) => Promise<boolean>;
  log: (text: string) => void;
  tonAn: () => boolean;
  tab: () => string;
};

/** Die echten Abhängigkeiten der App. */
export function standardHaken(tonAn: () => boolean, tab: () => string): FlaggenHaken {
  return {
    consume: () => pitwallEngine.consumeFlagSound(),
    spielen: (cls) => playFlagSound(cls),
    melden: (cls) => flaggenMeldung(cls),
    log: (text) => liveClient.diag(text, true),
    tonAn,
    tab,
  };
}

/**
 * Leert die Flaggen-Schlange und gibt das Letzte aus.
 *
 * Ganz geleert wird bewusst: In einem Datenpaket können mehrere Wechsel
 * stecken (z. B. Gelb und gleich darauf Rot). Gespielt wird nur der LETZTE,
 * denn überlappende Signale würden einander abbrechen – und der letzte Stand
 * ist der gültige. Der volle Verlauf bleibt im Diagnose-Beacon erhalten.
 */
export async function flaggenAusgabePruefen(h: FlaggenHaken): Promise<FlaggenAusgabeErgebnis> {
  const wechsel: string[] = [];
  let cls = h.consume();
  while (cls) {
    wechsel.push(cls);
    cls = h.consume();
  }
  if (wechsel.length === 0) return { wechsel, ton: null, push: false };

  const letzter = wechsel[wechsel.length - 1];
  const tonAn = h.tonAn();

  // GERÄTENACHWEIS: Ohne diesen Beacon war am Gerät nicht unterscheidbar, ob
  // die App keinen Wechsel gesehen hat oder ihn nur nicht ausgab. `tab=` steht
  // dabei, weil genau das am 05.12.2026 die dritte Fehlerquelle war.
  h.log(
    `flagge: wechsel=${wechsel.join('>')} ton=${tonAn ? letzter : 'stumm (Schalter aus)'} tab=${h.tab()}`,
  );

  let push = false;
  if (tonAn) {
    await h
      .spielen(letzter)
      .then(
        () => h.log(`ton-gespielt: ${letzter}`),
        (e: any) => h.log(`ton-ko: ${letzter} ${String(e?.message ?? e).slice(0, 60)}`),
      );
  }

  // Mitteilung: unabhängig vom Ton-Schalter, aber ebenfalls mit Nachweis.
  push = await h.melden(letzter).catch(() => false);
  h.log(`meldung: ${letzter} ${push ? 'zugestellt' : `nicht zugestellt (${letzterBerechtigungsstand})`}`);

  return { wechsel, ton: letzter, push };
}
