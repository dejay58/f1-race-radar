/**
 * Live-Timing – direkte Verbindung vom iPhone zum öffentlichen F1-Feed.
 *
 * Portierung der getesteten Server-Version (Python) nach TypeScript. Der
 * entscheidende Punkt ist, dass das iPhone – anders als ein Rechenzentrum –
 * eine private/mobile IP-Adresse hat und vom Feed nicht als Cloud-Traffic
 * abgewiesen wird.
 *
 * Protokoll (SignalR Core, mit echten F1-Mitschnitten geprüft):
 *   1. OPTIONS  /signalrcore/negotiate   -> Sticky-Cookie des Load Balancers
 *   2. POST     /signalrcore/negotiate   -> connectionToken
 *   3. WebSocket ?hub=Streaming&id=<token>, Header Cookie + User-Agent
 *   4. Handshake {"protocol":"json","version":1}
 *   5. Subscribe mit invocationId  -> Snapshot als type 3
 *   6. laufend type 1 / target "feed" / arguments [topic, payload, ts]
 *   7. eigener Ping {"type":6} alle 15 s (sonst trennt der Server nach ~30 s)
 *
 * Frames sind mit 0x1E (Record Separator) getrennt.
 */

import { inflate, inflateRaw } from 'pako';

const NEGOTIATE_URL = 'https://livetiming.formula1.com/signalrcore/negotiate?negotiateVersion=1';
const WS_URL = 'wss://livetiming.formula1.com/signalrcore';
/**
 * Reihenfolge WIE IM REFERENZ-KLIENTEN (f1-reminder/app/livetiming.py), der
 * nachweislich Daten bekommt: zuerst '?id=', dann '?hub=Streaming&id='.
 * Am Geraet scheiterte '?hub=Streaming&id=' sofort (ws-ko: type=error), waehrend
 * '?id=' nicht sofort abgewiesen wurde – Befund 29.11.2026, Update 18.
 */
const WS_URL_VARIANTS = ['?id=', '?hub=Streaming&id='] as const;
/**
 * Rueckfallpfad fuer das Polling, wenn negotiate kein `url`-Feld liefert.
 * OHNE Schraegstrich am Ende: '/signalrcore/' ist fuer SignalR ein anderer
 * Pfad als '/signalrcore' (den das WebSocket nutzt) und antwortet mit
 * HTTP 404 'No Connection with that ID' – Befund vom Geraet, 29.11.2026.
 */
const HUB_RUECKFALL = '/signalrcore';
/**
 * Kopfzeilen-Stufen fuer den WebSocket-Upgrade, der Reihe nach probiert.
 * Befund Update 21 am Geraet: MIT allen drei Kopfzeilen brach der Upgrade
 * in unter einer Sekunde ab (ws-ko: type=error), OHNE den dritten Parameter
 * kam gar kein Fehler – die Verbindung hing bis zum Waechter. Viermal in
 * Folge dasselbe Bild. iOS verwaltet 'Origin' und 'Cookie' selbst und
 * ueberschreibt 'User-Agent'; ein manuell gesetzter Wert kann den Upgrade
 * damit ungueltig machen. Welche Stufe traegt, entscheidet das Geraet.
 */
const WS_KOPF_STUFEN = [
  { name: 'keine', felder: [] as string[] },
  { name: 'agent', felder: ['User-Agent'] },
  { name: 'origin', felder: ['Origin'] },
  // Referenz-Klient minus Cookie: so macht es der PC, nur ohne den Keks, den
  // iOS selbst verwaltet und der als manueller Header den Upgrade bricht.
  { name: 'agentorigin', felder: ['User-Agent', 'Origin'] },
] as const;
/* ERGEBNIS DER MESSUNG vom 29.11.2026, 18:12–18:23 Uhr, 300 Pakete:
     kopf=cookie -> ws-ko, sofort        kopf=alle -> ws-ko, sofort
     kopf=keine  -> Wächter nach 10 s    kopf=agent -> Wächter
     kopf=origin -> Wächter
   Ein manuell gesetzter Cookie-Header lässt den Aufbau SOFORT scheitern; ohne
   ihn antwortet der Server gar nicht. Beide Stufen mit Cookie sind deshalb aus
   der Rotation gefallen – sie erzeugen nur Fehler und kosten Zeit.            */
/**
 * Hoechstzahl erfolgloser Polling-Runden, bevor dieser Weg nicht mehr
 * angerufen wird. Am Geraet antwortete Polling in 129 Versuchen mit HTTP 404
 * (29.11.2026) - der Handschlag ging damals allerdings an die falsche Adresse
 * (POST auf /connect statt /send). Nach der Korrektur vom 06.12.2026 ist
 * Polling ein echter Kandidat: POST und GET lieferten am Geraet 2xx, nur die
 * Handschlag-Antwort fehlte, weil sie am falschen Ort gesucht wurde. Vier
 * Runden geben dem Weg jetzt Raum, bevor das WebSocket wieder Vorrang hat.
 */
const POLL_MAX_RUNDEN = 4;
const USER_AGENT = 'BestHTTP';
const ORIGIN = 'https://livetiming.formula1.com';

/**
 * Echo-Dienst fuer die Kopfzeilen-Selbstauskunft (U28, 05.12.2026).
 *
 * Hintergrund: `setRequestHeader()` wirft auf iOS NICHT, wenn eine Kopfzeile
 * verworfen wird – `abgelehnt=[]` beweist also gar nichts. Die native Schicht
 * (NSURLSession) ersetzt insbesondere `User-Agent` durch ihre eigene Kennung
 * und laesst `Origin` je nach Bauart ganz weg. Ob eine Kopfzeile wirklich ueber
 * die Leitung geht, laesst sich nur messen, indem man sie einem Dienst schickt,
 * der sie zurueckspiegelt. Von der Sandbox aus geprueft erreichbar (HTTP 200).
 */
const ECHO_URL = 'https://httpbingo.org/headers';

/** Welche Antwortkopfzeilen-Werte gelesen werden duerfen (keine Kekse!). */
const ANTWORTKOPF_WERTE = ['www-authenticate', 'access-control-allow-origin'];
/** Sticky-Cookies des AWS Load Balancers – ohne sie: HTTP 404 beim Upgrade. */
const STICKY_COOKIES = ['AWSALBCORS', 'AWSALB', 'AWSALBTG', 'AWSALBTGAMS'];
/** Wie lange ein einzelner Long-Poll-GET höchstens hängen darf, bevor neu gefragt wird. */
const POLL_GET_TIMEOUT_MS = 45000;
/* F1 lehnt einen Teil frisch ausgehandelter Tokens beim Upgrade mit 404 ab
   (Referenz-Doku). Deshalb pro Runde mehrere Versuche mit JE FRISCHEM Token,
   bevor die reguläre Pause greift. */
const WS_QUICK_TRIES = 8;
/**
 * Zweite Ausweichadresse: das Relay zum Windows-PC liefert `/api/live` im
 * EIGENEN Format der App (connection/session/rows) – also ohne Übersetzer.
 * Springt ein, wenn der Pitwall-Spiegel steht (toter Cloudflare-Tunnel);
 * Befund vom 29.11.2026: `api/state` lieferte dort die HTML-Statusseite.
 */
export const FALLBACK_RELAY_URL = 'https://radarf1.dronepix.at/api/live';
/** Empfangsstation für den Diagnose-Beacon (Webspace, Log per .htaccess web-dicht). */
const DIAG_URL = 'https://radarf1.dronepix.at/f1diag.php';
/** Zweiter, unabhängiger Empfänger (Pub/Sub, Hosting-Quirks egal). */
/**
 * Zweiter Empfaenger war ein offener Pub/Sub-Kanal (ntfy.sh). Seit das Repo
 * oeffentlich ist, bleibt er ABGESCHALTET: Wer den Kanalnamen kennt, kann ihn
 * mitlesen und beliebig fluten – und beides laesst sich dort nicht begrenzen.
 * Der Ring auf dem eigenen Webspace ist mit Schluessel geschuetzt und seit
 * dem 04.12.2026 mit einer Ratenbegrenzung versehen.
 */
const DIAG_NTFY = '';
/**
 * Schluessel fuer den Diagnose-Ring. Am 04.12.2026 erneuert, weil der alte
 * Wert in der oeffentlich einsehbaren Git-Historie lag. Die Empfangsstation
 * nimmt eine Uebergangszeit beide an, damit bereits installierte Fassungen
 * nicht stumm werden.
 */
const DIAG_KEY = 'f1diag-4044f88e3022ba3a';
const RECORD_SEPARATOR = '\u001e';
/** Fassung des Verbindungskerns – steht in jedem Diagnosepaket. */
const KERN_VERSION = 19;
/** Hoechstzahl Diagnosepakete pro Minute (Schutz vor einem Beacon-Sturm). */
const DIAG_BUDGET = 40;
/** Laengste Note im Diagnosepaket – vorher 120, das kappte genau die
 *  entscheidende Auskunft (availableTransports) aus negotiate. */
const DIAG_NOTE_MAX = 300;

/** Kanäle, die ohne F1-TV-Abo geliefert werden */
const TOPICS = [
  'Heartbeat',
  'ExtrapolatedClock',
  'TopThree',
  'TimingStats',
  'TimingAppData',
  'WeatherData',
  'TrackStatus',
  'DriverList',
  'RaceControlMessages',
  'SessionInfo',
  'SessionData',
  'LapCount',
  'TimingData',
  'TeamRadio',
];

/**
 * zlib-komprimierte Ströme: Streckenkarte (GPS) und Telemetrie am Auto.
 * Die Referenz (livetiming.py, F1_LIVE_ENTITLED) abonniert sie NUR mit
 * F1-TV-Login – anonym kann ein Subscribe darauf den ganzen Snapshot
 * kosten. Deshalb standardmäßig draußen; `entitled` schaltet sie zu.
 */
const ENTITLED_TOPICS = ['PositionZ', 'CarDataZ'];

export type LiveStatus = 'aus' | 'verbinde' | 'live' | 'fehler' | 'blockiert' | 'fallback';

export interface SectorInfo {
  index: number;
  value: string | null;
  previousValue: string | null;
  personalBest: boolean;
  segments: Record<string, any>;
}

export interface StintInfo {
  compound: string | null;
  new: boolean | null;
  tyresAge: number | null;
  startLaps: number | null;
  totalLaps: number | null;
  pitOut: boolean;
  lapFlags: string | null;
}

export interface LiveRow {
  position: string | number | null;
  number: string;
  code: string;
  name: string;
  team: string;
  teamColour: string;
  country: string;
  gapToLeader: string | number | null;
  interval: { Value?: string | number | null; Catching?: boolean } | Record<string, never>;
  laps: number | string | null;
  lastLap: string | null;
  bestLap: string | null;
  sectors: SectorInfo[];
  speeds: { i1: string | number | null; i2: string | number | null; st: string | number | null };
  inPit: boolean;
  pitOut: boolean;
  retired: boolean;
  stopped: boolean;
  knockedOut: boolean;
  bestLapValid: boolean | null;
  tyre: StintInfo | null;
}

export interface RaceControlMessage {
  time: string | null;
  category: string | null;
  flag: string | null;
  scope: string | null;
  message: string | null;
  driverNumber: string;
  status: string | null;
}

export interface TeamRadioMessage {
  time: string | null;
  driverNumber: string | null;
  recordingUrl: string | null;
}

export interface LiveConnectionInfo {
  connected: boolean;
  connecting: boolean;
  status: LiveStatus;
  detail: string;
  blocked: boolean;
  lastMessageAt: number | null;
  messages: number;
  frames: number;
  connects: number;
  startedAt: number | null;
  topics: string[];
  mode: 'direct' | 'fallback';
}

export interface LiveSnapshot {
  connection: LiveConnectionInfo;
  session: {
    type: string;
    name: string;
    country: string;
    circuit: string;
    status: string;
    startDate: string | null;
    endDate: string | null;
  };
  lap: { current: string | number | null; total: string | number | null };
  clock: { utc: string | null; remaining: string | null; extrapolating: boolean };
  trackStatus: string | null;
  weather: {
    airTemp: string | number | null;
    trackTemp: string | number | null;
    humidity: string | number | null;
    pressure: string | number | null;
    windSpeed: string | number | null;
    windDirection: string | number | null;
    rainfall: string | boolean | null;
  };
  rows: LiveRow[];
  raceControl: RaceControlMessage[];
  teamRadio: TeamRadioMessage[];
}

type Listener = (snap: LiveSnapshot) => void;

function isPlainObject(v: any): v is Record<string, any> {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

/** F1 liefert Deltas – Objektinhalte werden rekursiv zusammengeführt. */
function deepMerge(target: any, patch: any): any {
  if (isPlainObject(patch)) {
    const base = isPlainObject(target) ? { ...target } : {};
    for (const key of Object.keys(patch)) {
      // F1 kennzeichnet Löschungen mit `_deleted: [Schlüssel, …]` – und zwar
      // AUF JEDER EBENE (z. B. TimingData.Lines._deleted). Ohne diese Auswertung
      // blieben aufgegebene Autos in der Tabelle stehen und die Marke selbst
      // tauchte als Datenfeld auf.
      if (key === '_deleted') {
        if (Array.isArray(patch[key])) {
          for (const schluessel of patch[key] as any[]) delete base[String(schluessel)];
        }
        delete base._deleted;
        continue;
      }
      base[key] = key in base ? deepMerge(base[key], patch[key]) : patch[key];
    }
    return base;
  }
  if (Array.isArray(patch)) return patch;
  return patch === undefined ? target : patch;
}

/** base64-Text in Bytes verwandeln (ohne Atlas-abhaengige Funktionen). */
function base64NachBytes(text: string): Uint8Array {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const sauber = String(text).replace(/[^A-Za-z0-9+/]/g, '');
  const bytes: number[] = [];
  let puffer = 0;
  let bits = 0;
  for (const zeichen of sauber) {
    const wert = alphabet.indexOf(zeichen);
    if (wert < 0) continue;
    puffer = (puffer << 6) | wert;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      bytes.push((puffer >> bits) & 0xff);
    }
  }
  return new Uint8Array(bytes);
}

/** Bytes als UTF-8-Text – mit Rueckfall, falls TextDecoder fehlt. */
function bytesNachText(bytes: Uint8Array): string {
  try {
    return new TextDecoder('utf-8').decode(bytes);
  } catch {
    let bausteine = '';
    for (let i = 0; i < bytes.length; i += 8192) {
      bausteine += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + 8192)) as any);
    }
    return bausteine;
  }
}

/**
 * F1 liefert die GPS- und Telemetriethemen als `Position.z` / `CarData.z`:
 * ein JSON-Text, dessen Feld `Payload` base64 ueber RAW DEFLATE ist – ohne
 * gzip- und ohne zlib-Header. Deshalb werden beide Entpacker versucht.
 */
function entpackeZ(text: string): any {
  const bytes = base64NachBytes(text);
  if (bytes.length < 2) return null;
  for (const werkzeug of [inflateRaw, inflate]) {
    try {
      const offen = werkzeug(bytes);
      const alsText = bytesNachText(offen).trim();
      if (!alsText) continue;
      try {
        return JSON.parse(alsText);
      } catch {
        return null;
      }
    } catch {
      /* naechste Variante */
    }
  }
  return null;
}

/** Holt den base64-Text aus einem .z-Payload (Feld `Payload`). */
function payloadText(payload: any): string {
  if (typeof payload === 'string') return payload;
  if (isPlainObject(payload)) {
    for (const schluessel of ['Payload', 'payload', 'Data', 'data']) {
      const wert = payload[schluessel];
      if (typeof wert === 'string' && wert.length > 8) return wert;
    }
  }
  return '';
}

/** F1 liefert Payloads teils als JSON-Text statt als Objekt. */
function jsonMaybe(value: any): any {
  if (typeof value === 'string') {
    const text = value.trim();
    if (text[0] === '{' || text[0] === '[') {
      try {
        return JSON.parse(text);
      } catch {
        try {
          return JSON.parse(
            text.replace(/'/g, '"').replace(/True/g, 'true').replace(/False/g, 'false'),
          );
        } catch {
          return value;
        }
      }
    }
  }
  return value;
}

function mergeCookies(...parts: Array<string | null | undefined>): string {
  const merged: Record<string, string> = {};
  for (const part of parts) {
    if (!part) continue;
    for (const segment of String(part).split(';')) {
      const trimmed = segment.trim();
      if (trimmed.includes('=')) {
        const idx = trimmed.indexOf('=');
        merged[trimmed.slice(0, idx)] = trimmed.slice(idx + 1);
      }
    }
  }
  return Object.keys(merged)
    .map((k) => `${k}=${merged[k]}`)
    .join('; ');
}

/**
 * Fischt die Load-Balancer-Cookies aus den Antwort-Headern.
 * React Native liefert Set-Cookie je nach Plattform unterschiedlich – deshalb
 * werden alle Varianten durchprobiert und per Regex gesucht.
 */
/** Namen der Set-Cookie-Eintraege einer Antwort - fuer die Diagnose ohne Werte. */
function cookieNamen(headers: any): string[] {
  const roh: string[] = [];
  try {
    if (typeof headers?.getSetCookie === 'function') {
      const alle = headers.getSetCookie();
      if (Array.isArray(alle)) roh.push(...alle.map(String));
    }
  } catch {
    /* aeltere Engines kennen getSetCookie nicht */
  }
  for (const name of ['set-cookie', 'Set-Cookie']) {
    try {
      const wert = headers?.get?.(name);
      if (wert) roh.push(String(wert));
    } catch {
      /* ignorieren */
    }
  }
  const namen: string[] = [];
  for (const zeile of roh.join(' ').split(/[,;]/)) {
    const teil = zeile.trim();
    if (!teil.includes('=')) continue;
    const name = teil.slice(0, teil.indexOf('=')).trim();
    // Attributwerte wie Path/Secure sind keine Cookie-Namen
    if (/^(path|domain|expires|max-age|secure|httponly|samesite)$/i.test(name)) continue;
    if (name && !namen.includes(name)) namen.push(name);
  }
  return namen;
}

function stickyFromHeaders(headers: any): string {
  const raw: string[] = [];
  try {
    if (typeof headers?.getSetCookie === 'function') {
      const all = headers.getSetCookie();
      if (Array.isArray(all)) raw.push(...all.map(String));
    }
  } catch {
    /* ältere Engines kennen getSetCookie nicht */
  }
  for (const name of ['set-cookie', 'Set-Cookie']) {
    try {
      const value = headers?.get?.(name);
      if (value) raw.push(String(value));
    } catch {
      /* ignorieren */
    }
  }
  const found: Record<string, string> = {};
  const haystack = raw.join('\n');
  for (const name of STICKY_COOKIES) {
    const match = new RegExp(`${name}=([^;]+)`).exec(haystack);
    if (match) found[name] = match[1];
  }
  return Object.keys(found)
    .map((k) => `${k}=${found[k]}`)
    .join('; ');
}

async function requestWithTimeout(
  url: string,
  init: any,
  timeoutMs: number,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Wie alt ein Backup-Stand höchstens sein darf, um noch als „live" zu gelten.
 * Während einer Session liefert der F1-Feed sekündlich Daten – ein Stand, der
 * Stunden alt ist, gehört zu einem früheren Rennwochenende.
 */
export const BACKUP_MAX_AGE_MS = 2 * 3600 * 1000;

/** Abstand der Backup-Abfragen (Web-Spiegel), solange er gesund ist. */
export const BACKUP_POLL_MS = 3000;
/** Spiegel tot (Statusseite statt Daten, Timeout, HTTP-Fehler): seltener klopfen. */
export const BACKUP_POLL_SLOW_MS = 30000;

/**
 * Mindestabstand zwischen zwei UI-Benachrichtigungen. Der Feed liefert während
 * einer Session leicht 10–30 Meldungen pro Sekunde. Jede einzeln durch
 * Zustandsaufbau und React zu jagen blockierte den JS-Thread – die Tabelle
 * wirkte träge, obwohl die Daten längst angekommen waren.
 */
export const EMIT_MIN_INTERVAL_MS = 200;

/**
 * Schnelle Phase des Verbindungsaufbaus: 4 Versuche mit 600/1200/1800/2400 ms
 * (≈ 6 s). Danach wird **nicht aufgegeben**, sondern dauerhaft alle 15 s weiter
 * probiert – der Feed weist einzelne Netze/CGNAT-Adressen gelegentlich ab und
 * kommt wenig später doch durch. Früher war nach der Leiter Schluss: die App
 * stand dann für den Rest der Session auf „Fehler", obwohl ein Versuch gereicht
 * hätte.
 */
export const MAX_CONNECT_ATTEMPTS = 4;
/** Takt der dauerhaften Neuversuche nach der schnellen Phase. */
export const SLOW_RETRY_MS = 15_000;

/**
 * Harte Grenze für EINEN Verbindungsaufbau (negotiate + WebSocket-Handshake).
 * Ohne sie hing ein einziger stecken gebliebener Handshake die ganze Schleife
 * auf: keine weiteren Versuche, keine Daten, keine Meldung – genau das
 * „ich warte und es kommt nichts" auf dem iPhone.
 */
export /**
 * Zeitgrenze fuer einen einzelnen Upgrade. Von 15 s auf 10 s gesenkt, weil
 * fuenf Kopfzeilen-Stufen der Reihe nach probiert werden – haengende Stufen
 * duerfen die Runde nicht eine Viertelminute kosten.
 */
const WS_CONNECT_TIMEOUT_MS = 10_000;

/** Wartezeit zwischen zwei Verbindungsversuchen (attempt zählt ab 1). */
export function retryDelayMs(attempt: number): number {
  return Math.min(600 * Math.max(1, attempt), 2400);
}

/** Pause nach Versuch Nr. `attempt`: erst schnell, dann dauerhaft 15 s. */
export function connectDelayMs(attempt: number): number {
  return attempt <= MAX_CONNECT_ATTEMPTS ? retryDelayMs(attempt) : SLOW_RETRY_MS;
}

/** Ab zwei Fehlversuchen gilt der Spiegel als tot ⇒ nur noch alle 30 s fragen. */
export function backupPollMs(failures: number): number {
  return failures >= 2 ? BACKUP_POLL_SLOW_MS : BACKUP_POLL_MS;
}

/**
 * Zwei Ursachen in EINER Zeile melden, statt sich gegenseitig zu überschreiben.
 * Sonst stand da nur „Fallback: Unexpected token '<' …" und die eigentliche
 * Ursache (Feed weist ab) verschwand.
 */
export function composeDetail(direct: string, backup: string): string {
  return [direct, backup].filter(Boolean).join(' · ');
}

/** Darf jetzt gezeichnet werden, oder wird der Stand gebündelt? */
export function shouldFlush(
  lastAt: number | null,
  nowMs: number,
  minInterval: number = EMIT_MIN_INTERVAL_MS,
): boolean {
  return lastAt == null || nowMs - lastAt >= minInterval;
}

export type BackupMode = 'aus' | 'warm' | 'primary';

/** Woerter, die in jeder Session-Bezeichnung vorkommen und deshalb nichts unterscheiden. */
const SESSION_ALLGEMEIN = new Set([
  'FORMULA','GRAND','PRIX','RACE','SESSION','QUALIFYING','PRACTICE','SPRINT','TRAINING',
  'RENNEN','GROSSER','PREIS','VON','DER','DIE','DAS','THE','OF','AND','GP',
]);

/**
 * Zerlegt eine Session-Bezeichnung in die Woerter, die sie unterscheiden: gross,
 * ohne Satzzeichen, ohne Jahreszahlen und ohne die immer gleichen Bestandteile.
 * Rein, damit ohne Netz pruefbar.
 */
export function sessionToken(text: string): string[] {
  return String(text ?? '')
    .toUpperCase()
    .replace(/[^A-Z0-9 ]+/g, ' ')
    .replace(/\b(?:19|20)\d{2}\b/g, ' ')
    .split(/\s+/)
    .map((w) => w.trim())
    .filter((w) => w.length > 2 && !SESSION_ALLGEMEIN.has(w));
}

/**
 * Gehoert ein gefundener Stand zur erwarteten Session? Rein und ausdruecklich
 * NACHSICHTIG: Ein unbekannter Name gilt nicht als fremd, und ein zu vager Name
 * ebenfalls nicht – sonst wuerde die App mitten im Rennen einen lebenden
 * Spiegel wegwerfen.
 *
 * Anlass (Geraetemessung 06.12.2026 15:19, Bau 17 waehrend Abu Dhabi, Runde 51):
 * Der Webspace-Spiegel nennt die Veranstaltung `session.circuit`
 * („FORMULA 1 ETIHAD AIRWAYS ABU DHABI GRAND PRIX 2026"), `session.meeting` und
 * `session.name` sind leer. Erwartet wurde der Kalendername „Abu Dhabi Grand
 * Prix". Der harte Vergleich `!==` haette den Stand als fremd verworfen, sobald
 * die App den Namen ueberhaupt findet – deshalb gibt es jetzt diesen Abgleich.
 */
export function sessionPasst(gefunden: string | null | undefined, erwartet: string | null | undefined): boolean {
  const a = String(gefunden ?? '').trim();
  const b = String(erwartet ?? '').trim();
  if (!a || !b) return true; // unbekannt ist nicht fremd
  const ta = sessionToken(a);
  const tb = sessionToken(b);
  if (!ta.length || !tb.length) return true; // zu vage zum Urteilen
  return tb.some((w) => ta.includes(w));
}

/**
 * Welche Folge hat ein Fehler des Direktwegs? Rein, damit ohne Netz pruefbar.
 *   primary - die Ausweichroute wird zur Hauptquelle (Daten werden sichtbar).
 *   blocked - zusaetzlich: dieses Netz wird von F1 abgewiesen (403/Forbidden).
 * Geraetebefund 06.12.2026 waehrend Abu Dhabi: Der Direktweg starb mit HTTP 401,
 * galt damit aber nicht als Ausfall, und die Ausweichroute blieb unsichtbar im
 * Hintergrund. Der Anwender meldete: keine Live-Daten ohne Backup-Server.
 */
export function direktwegAusfall(msg: string): { primary: boolean; blocked: boolean } {
  const text = String(msg ?? '');
  const blocked = /403|Forbidden|blocked/i.test(text);
  return { primary: blocked || /\b401\b|Unauthorized/i.test(text), blocked };
}

/**
 * Frische und Herkunft eines Backup-Stands (rein, damit ohne Netz testbar).
 * Maßgeblich ist `stats.dataAgeSec` vom Spiegel; fehlt sie, wird das Alter aus
 * `feed.lastData` gerechnet.
 */
export function backupFreshness(
  snap: any,
  nowMs: number = Date.now(),
): { meeting: string; ageMs: number | null; lastDataMs: number; reason: string; quelle: string } {
  // Der Webspace-Spiegel nennt die Veranstaltung `session.circuit` und laesst
  // `meeting`/`name` leer; der Heimserver liefert `meeting`. Beide zaehlen.
  const meeting =
    String(snap?.session?.meeting ?? '').trim() ||
    String(snap?.session?.name ?? '').trim() ||
    String(snap?.session?.circuit ?? '').trim();
  // Alle Alter-Signale, die die Antwort selbst hergibt. Massgeblich ist das
  // AELTESTE, nicht das bequemste. Grund (Geraetemessung 06.12.2026 waehrend
  // Abu Dhabi, Bau 16): Der Pitwall-Heimserver meldete `stats.dataAgeSec: 0`,
  // waehrend `feed.snapshotAt` 78 Minuten zuruecklag und `authenticated:false`,
  // `hasPosition:false` galten. Die App hielt den eingefrorenen Stand fuer frisch,
  // und weil der erste JSON-Fund gewann, wurde das Relay mit echten Live-Daten
  // (`connection.last_message_at` Sekunden alt, Runde zaehlte hoch) nie gefragt.
  const signale: { name: string; ms: number }[] = [];
  const dataAgeSec = Number(snap?.stats?.dataAgeSec);
  if (Number.isFinite(dataAgeSec) && dataAgeSec >= 0) {
    signale.push({ name: 'dataAgeSec', ms: dataAgeSec * 1000 });
  }
  const lastDataMs = Date.parse(String(snap?.feed?.lastData ?? ''));
  if (Number.isFinite(lastDataMs)) signale.push({ name: 'feed.lastData', ms: nowMs - lastDataMs });
  // Spiegelinterne Uhr: `now` und `feed.snapshotAt` stammen aus derselben Antwort,
  // die Differenz ist deshalb frei von Uhrabweichungen zwischen Geraet und Server.
  const serverNowMs = Date.parse(String(snap?.now ?? ''));
  const snapshotMs = Date.parse(String(snap?.feed?.snapshotAt ?? ''));
  if (Number.isFinite(serverNowMs) && Number.isFinite(snapshotMs)) {
    signale.push({ name: 'feed.snapshotAt', ms: serverNowMs - snapshotMs });
  }
  // Relay zum Windows-PC: Zeitpunkt der letzten empfangenen Feed-Meldung.
  const relayMs = Date.parse(String(snap?.connection?.last_message_at ?? ''));
  if (Number.isFinite(relayMs)) {
    signale.push({ name: 'connection.last_message_at', ms: nowMs - relayMs });
  }
  let ageMs: number | null = null;
  let quelle = '';
  for (const signal of signale) {
    if (ageMs === null || signal.ms > ageMs) {
      ageMs = signal.ms;
      quelle = signal.name;
    }
  }
  if (ageMs !== null && ageMs < 0) ageMs = 0;
  const age = ageMs != null ? `, ${Math.round(ageMs / 60000)} min alt (${quelle})` : '';
  return { meeting, ageMs, lastDataMs, reason: `${meeting || 'unbekannte Session'}${age}`, quelle };
}

/**
 * Was mit einer Backup-Antwort passiert.
 * 'warm' heißt: die Direktverbindung wird gerade erst aufgebaut, das Backup soll
 * nur die Wartezeit überbrücken. Ein alter oder fremder Stand darf dann NICHT
 * als Fehler erscheinen – sonst meldet die App „Backup unbrauchbar", während
 * der offizielle Feed noch ganz normal verhandelt.
 */
export function backupDecision(input: {
  mode: BackupMode;
  directHasData: boolean;
  httpOk: boolean;
  ageMs: number | null;
  wrongSession: boolean;
  maxAgeMs?: number;
}): 'uebernehmen' | 'ignorieren' | 'unbrauchbar' {
  const maxAge = input.maxAgeMs ?? BACKUP_MAX_AGE_MS;
  if (input.mode === 'aus') return 'ignorieren';
  if (input.directHasData) return 'ignorieren';
  if (!input.httpOk || input.wrongSession) return input.mode === 'warm' ? 'ignorieren' : 'unbrauchbar';
  if (input.ageMs != null && input.ageMs > maxAge) return input.mode === 'warm' ? 'ignorieren' : 'unbrauchbar';
  return 'uebernehmen';
}

/** Topics, die beweisen, dass der Direktfeed wirklich inhaltlich liefert. */
const DIRECT_SWITCH_TOPICS = ['DriverList', 'TimingData', 'SessionInfo', 'SessionData'];

/* =====================================================================
 * ServerSentEvents – dritter Transportweg (seit 04.12.2026, Kern 19)
 * =====================================================================
 * Warum dieser Weg: iOS verbietet es, am WebSocket-Upgrade eigene
 * Kopfzeilen zu setzen. Setzt man den Lastverteiler-Keks manuell, bricht
 * der Upgrade sofort ab (ws-ko); laesst man ihn weg, landet die Anfrage auf
 * einem fremden Rechner, der die ausgehandelte Verbindung nicht kennt
 * (Wachter nach 10 s, 0 offene Verbindungen – Geraetemessung 29.11.2026).
 *
 * Bei einem gewoehnlichen HTTP-Strom holt iOS die Kekse SELBST aus dem
 * gemeinsamen Keks-Glas (withCredentials), genau wie beim Verhandeln. Die
 * Zuordnung zum richtigen Rechner bleibt also erhalten, ohne dass die App
 * eine Kopfzeile setzen muesste. Der Server bietet den Weg ausdruecklich an:
 * negotiate nennt transports=[WebSockets|ServerSentEvents|LongPolling].
 *
 * SignalR ueber SSE:
 *   GET  {hub}/connect?transport=ServerSentEvents&connectionToken=<token>
 *        → Strom aus "data: <json>\n\n"-Bloecken; der erste Block ist {}
 *   POST {hub}/send?transport=ServerSentEvents&connectionToken=<token>
 *        → Handshake, Subscribe, Ping (je mit 0x1E am Ende)
 *
 * Wichtig: LongPolling und SSE brauchen BEIDE den transport-Parameter und
 * connectionToken. Die alten Polling-Versuche fragten "?id=<token>" ab – das
 * ist die WebSocket-Schreibweise. Die Antwort "No Connection with that ID"
 * war deshalb moeglicherweise eine falsche Adresse und nicht der
 * Lastverteiler (Befund 29.11.2026, neu bewertet am 04.12.2026).
 */

/** Transportname, wie ihn negotiate in availableTransports nennt. */
const SSE_TRANSPORT = 'ServerSentEvents';
/** So lange darf die Handshake-Antwort auf sich warten lassen. */
const SSE_HANDSHAKE_MS = 15_000;
/** Eigener Ping ueber den Sendepfad – sonst trennt der Server nach ~30 s. */
const SSE_PING_MS = 15_000;

/** Empfangs- und Sendeadresse fuer einen HTTP-Transport des SignalR-Hubs. */
export function sseUrls(
  hub: string,
  token: string,
  transport = SSE_TRANSPORT,
  zugang = '',
): { connect: string; send: string } {
  const pfad = hub.startsWith('/') ? hub : `/${hub}`;
  const basis = `${ORIGIN}${pfad}`;
  // U26: Liefert negotiate einen `accessToken`, haengt SignalR ihn als
  // `access_token` an die Verbindungs-URL. Fehlt er dort, antwortet die
  // Zugangskontrolle mit 401 – genau der Befund vom 04.12.2026 auf allen
  // sechs Kopfzeilen-Stufen.
  const q =
    `transport=${transport}&connectionToken=${encodeURIComponent(token)}` +
    (zugang ? `&access_token=${encodeURIComponent(zugang)}` : '');
  return { connect: `${basis}/connect?${q}`, send: `${basis}/send?${q}` };
}

/**
 * Zerlegt den bisher empfangenen Stromtext in fertige SSE-Bloecke.
 *
 * `ab` ist die Stelle, bis zu der schon gelesen wurde – der Strom liefert
 * naemlich immer den GESAMTEN Text seit dem Oeffnen, nicht nur das neue
 * Stueck. Unvollstaendige Bloecke am Ende bleiben stehen und werden beim
 * naechsten Aufruf geholt. Reine Funktion, damit sie ohne Geraet pruefbar ist.
 */
export function sseEreignisse(text: string, ab: number): { nachrichten: string[]; neu: number } {
  const nachrichten: string[] = [];
  let i = ab < 0 ? 0 : ab;
  while (i < text.length) {
    const nn = text.indexOf('\n\n', i);
    const rr = text.indexOf('\r\n\r\n', i);
    let ende = -1;
    let laenge = 0;
    if (nn >= 0 && (rr < 0 || nn <= rr)) { ende = nn; laenge = 2; }
    else if (rr >= 0) { ende = rr; laenge = 4; }
    if (ende < 0) break; // angefangener Block – warten auf den Rest
    const block = text.slice(i, ende);
    i = ende + laenge;
    const daten = block
      .split(/\r?\n/)
      .filter((z) => z.startsWith('data:'))
      .map((z) => z.slice(5).replace(/^ /, ''));
    if (daten.length) nachrichten.push(daten.join('\n'));
  }
  return { nachrichten, neu: i };
}

export type SseHandlers = {
  /** `info` trägt den HTTP-Status und welche Kopfzeilen iOS angenommen hat. */
  onOffen: (info?: string) => void;
  onDaten: (gesamterText: string) => void;
  onFehler: (info: string) => void;
  onEnde: (info: string) => void;
};
export type SseOeffner = (
  url: string,
  headers: Record<string, string>,
  h: SseHandlers,
) => { schliessen(): void };

/**
 * Strom oeffnen mit XMLHttpRequest. React Native liefert bei einem
 * Stromantwort-GET ueber `onprogress` den wachsenden `responseText` – genau
 * das braucht SSE. `fetch` puffert in React Native dagegen die ganze Antwort
 * und liefert keinen Zwischenstand.
 *
 * `withCredentials = true` laesst iOS die Kekse aus dem gemeinsamen Glas
 * mitschicken – ohne manuellen Cookie-Wert, der die Anfrage ungueltig machen
 * wuerde.
 */
export const xhrStream: SseOeffner = (url, headers, h) => {
    const xhr = new XMLHttpRequest();
  // U27: Bei einer Ablehnung ist der ANTWORTTEXT der einzige Hinweis darauf,
  // WER ablehnt (Lastverteiler, SignalR-Hub, Zugangskontrolle) und WARUM.
  // Kopfzeilen werden nur als NAMEN gemeldet, nie als Werte.
  const antwortKopf = () => {
    try {
      return String(xhr.getAllResponseHeaders() ?? '')
        .split('\n')
        .map((z) => z.split(':')[0].trim().toLowerCase())
        .filter(Boolean)
        .slice(0, 10)
        .join(',');
    } catch {
      return '?';
    }
  };
  // U28: Von zwei Kopfzeilen wird auch der WERT gelesen – `www-authenticate`
  // nennt das erwartete Zugangsverfahren, `access-control-allow-origin` sagt,
  // ob die Randstufe unseren Ursprung ueberhaupt anerkennt. Beides sind keine
  // persoenlichen Daten. Kekse bleiben grundsaetzlich beim Namen.
  const antwortWerte = () =>
    ANTWORTKOPF_WERTE.map((n) => {
      try {
        const w = String(xhr.getResponseHeader(n) ?? '').replace(/\s+/g, ' ').trim();
        return w ? n + '=' + w.slice(0, 60) : '';
      } catch {
        return '';
      }
    })
      .filter(Boolean)
      .join(';');
  const antwortText = () => {
    try {
      return String(xhr.responseText ?? '').replace(/\s+/g, ' ').trim().slice(0, 150);
    } catch {
      return '';
    }
  };
  // beendet die Nachschau bei einer Ablehnung genau einmal
  let erledigt = false;
  // Welche Kopfzeilen iOS annimmt, ist Teil des Befunds: `Cookie` und
  // `User-Agent` verwaltet das System selbst. Gemeldet werden nur NAMEN.
  const angenommen: string[] = [];
  const abgelehnt: string[] = [];
  try {
    xhr.open('GET', url, true);
    (xhr as any).withCredentials = true;
    // `keineaccept` ist keine echte Kopfzeile, sondern eine Messstufe (U26):
    // dann bleibt `Accept` ganz weg.
    const ohneAccept = Object.prototype.hasOwnProperty.call(headers, 'keineaccept');
    if (!ohneAccept) {
      try { xhr.setRequestHeader('Accept', 'text/event-stream'); angenommen.push('Accept'); }
      catch { abgelehnt.push('Accept'); }
    }
    try { xhr.setRequestHeader('Cache-Control', 'no-cache'); angenommen.push('Cache-Control'); }
    catch { abgelehnt.push('Cache-Control'); }
    for (const k of Object.keys(headers)) {
      try { xhr.setRequestHeader(k, headers[k]); angenommen.push(k); }
      catch { abgelehnt.push(k); }
    }
    xhr.onreadystatechange = () => {
      // 2 = HEADERS_RECEIVED: die Antwort kommt – inklusive Fehlerstatus.
      // Ohne den Status bliebe ein 401 bis zum Wächter unerkannt (15 s).
      if (xhr.readyState === 2) {
        h.onOffen(
          `status=${xhr.status} kopf=[${angenommen.join(',')}] abgelehnt=[${abgelehnt.join(',')}]`,
        );
        // Eigener Fehler U26 (04.12.2026): Bei einer Ablehnung wurde der Strom
        // HIER sofort abgebrochen – `onload` lief nie, und der Antworttext der
        // 401 blieb unsichtbar. Dabei ist genau er der Hinweis darauf, WER
        // ablehnt. Also: kurz warten, dann EINMAL alles melden und abbrechen.
        if (xhr.status >= 400 && !erledigt) {
          erledigt = true;
          setTimeout(() => {
            h.onEnde(
              `load status=${xhr.status} antwort=[${antwortText()}] akopf=[${antwortKopf()}] aw=[${antwortWerte()}]`,
            );
            try { xhr.abort(); } catch { /* ignorieren */ }
          }, 400);
        }
      }
    };
    xhr.onprogress = () => h.onDaten(String(xhr.responseText ?? ''));
      xhr.onload = () => {
        if (erledigt) return;
        erledigt = true;
        h.onDaten(String(xhr.responseText ?? ''));
        h.onEnde(`load status=${xhr.status} antwort=[${antwortText()}] akopf=[${antwortKopf()}] aw=[${antwortWerte()}]`);
      };
      xhr.onerror = () => {
        // U27: Nach dem absichtlichen Abbruch einer Ablehnung feuert `onerror`.
        // Ohne diese Sperre überschreibt 'netzfehler status=401' den echten
        // Befund – und der Antworttext wäre wieder verloren.
        if (erledigt) return;
        erledigt = true;
        h.onFehler(`netzfehler status=${xhr.status} akopf=[${antwortKopf()}]`);
      };
      xhr.ontimeout = () => {
        if (erledigt) return;
        erledigt = true;
        h.onFehler('zeitueberschreitung');
      };
    xhr.send();
  } catch (e: any) {
    h.onFehler(`open-ko: ${String(e?.message ?? e).slice(0, 60)}`);
  }
  return { schliessen: () => { try { xhr.abort(); } catch { /* ignorieren */ } } };
};

/**
 * Welcher Transportweg ist an der Reihe? SSE bekommt den ersten Versuch und
 * danach jeden dritten – der WebSocket-Weg ist auf iOS gemessen chancenlos
 * (W1/W2), soll aber als Vergleich weiterhin meldbar bleiben.
 */
/**
 * Kopfzeilen-Matrix für den SSE-Strom (04.12.2026, U25).
 *
 * Gerätebefund U24, FP2 Abu Dhabi 14:19 Wiener Zeit:
 *   sse-auf: hub=/signalrcore tok=22 pfad=/connect?transport=ServerSentEvents
 *   sse-offen: Antwort kommt, Handshake wird gesendet
 *   sse-zu: load status=401        ← GET /connect
 *   sse-handshake-ko: HTTP 401     ← POST /send
 * 401 kommt SOFORT, nicht als Zeitüberschreitung – die Anfrage erreicht also
 * eine entscheidende Stelle, die sie ablehnt. Zum Vergleich: Das alte Polling
 * MIT manuell gesetztem Keks bekam 404 „No Connection with that ID" (Anfrage
 * kam bis zum Hub), das WebSocket MIT Keks einen sofortigen Abbruch und OHNE
 * Keks gar keine Antwort. Verdacht: ohne Keks lehnt die Randstufe ab (401),
 * mit Keks kennt der Hub die Verbindung nicht (404) – also wird hier geprüft,
 * ob XMLHttpRequest den Keks überhaupt mitschicken darf.
 *
 * `cookie` steht zuerst, weil es die wahrscheinlichste Ursache trifft.
 */
type SseKopfStufe = {
  readonly name: string;
  readonly felder: readonly string[];
  /** 'browser' = browserartige Kennung statt `USER_AGENT` (BestHTTP). */
  readonly agent?: 'browser';
};

/** Browserartige Kennung fuer die Messstufe 'browser' (U28). */
const BROWSER_AGENT =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

const SSE_KOPF_STUFEN: readonly SseKopfStufe[] = [
  { name: 'cookie', felder: ['Cookie'] },
  { name: 'agentcookie', felder: ['User-Agent', 'Cookie'] },
  { name: 'alle', felder: ['User-Agent', 'Origin', 'Cookie'] },
  { name: 'agentorigin', felder: ['User-Agent', 'Origin'] },
  { name: 'origin', felder: ['Origin'] },
  { name: 'keine', felder: [] },
  // U28: ersetzt die Stufe 'keineaccept'. Die hat am 05.12.2026 geliefert
  // (401 mit `www-authenticate` und `x-amz-cf-*` in der Antwort) und braucht
  // keinen Platz mehr. Dafuer kommt die Kennungs-Messung: Die App schickt sonst
  // `User-Agent: BestHTTP` – die Kennung einer Unity-Bibliothek, kein Browser.
  // Solche Kennungen filtern WAFs gern, und `www-authenticate` in der 401 deutet
  // auf eine Zugangskontrolle an der Randstufe. Die Matrix bleibt bei SIEBEN
  // Stufen: Eine achte liess die Zeitgrenzen der Pruefungen fallen (eigener
  // Fehler am 05.12.2026, 6 Fehlschlaege).
  { name: 'browser', felder: ['User-Agent', 'Origin', 'Cookie'], agent: 'browser' },
] as const;

/**
 * So viele SSE-Fehlschläge in Folge, bis der Weg zurücktritt. Entspricht der
 * Länge der Matrix: erst soll jede Stufe einmal gemessen sein, bevor SSE
 * hinter das WebSocket zurücktritt (sonst blieben die Stufen ungetestet).
 */
const SSE_MAX_RUNDEN = SSE_KOPF_STUFEN.length;

export function transportPlan(attempt: number, sseFailStreak = 0): 'sse' | 'ws' {
  const n = attempt > 0 ? attempt : 1;
  // MITTEN in der Matrix: hintereinander messen, nicht im Wechsel mit dem
  // WebSocket. Sonst kostet jede Stufe einen vollen WebSocket-Zyklus inklusive
  // 10-s-Wächter, und das Live-Fenster ist vorbei, bevor alle sechs Stufen
  // dran waren (eigener Fehler am 04.12.2026: 1 von 6 Stufen in 9 s).
  if (sseFailStreak > 0 && sseFailStreak < SSE_MAX_RUNDEN) return 'sse';
  // Matrix durchgemessen: SSE tritt zurück, damit die Polling-Auslösung
  // (8 WebSocket-Fehlschläge) nicht verpasst wird. Alle 20 Versuche wird SSE
  // einmal nachgeprüft, falls der Weg später doch trägt.
  if (sseFailStreak >= SSE_MAX_RUNDEN) return n % 20 === 1 ? 'sse' : 'ws';
  // Frischer Start: SSE bekommt Versuch 1 und danach jeden dritten.
  return n % 3 === 1 ? 'sse' : 'ws';
}

export class LiveTimingClient {
  topics: Record<string, any> = {};
  status: LiveStatus = 'aus';
  detail = '';
  blocked = false;
  connected = false;
  connecting = false;
  frames = 0;
  messages = 0;
  connects = 0;
  lastMessageAt: number | null = null;
  startedAt: number | null = null;
  mode: 'direct' | 'fallback' = 'direct';
  /** 'warm' = Backup überbrückt nur den Aufbau, 'primary' = Notbetrieb. */
  backupMode: BackupMode = 'aus';
  /** Lage der Ausweichroute, ohne den Status der Direktverbindung zu ändern. */
  backupDetail = '';
  /** Meldung der Direktverbindung (getrennt gehalten, dann zusammen angezeigt). */
  directDetail = '';
  /** Zahl der Verbindungsversuche seit dem Start – für die Diagnoseanzeige. */
  attempts = 0;
  /** Letzter Fehler des Direktfeeds im Wortlaut. */
  lastError = '';
  /** Spiegel liefert keine Daten (Statusseite/offline) ⇒ langsamerer Takt. */
  mirrorDown = false;
  /** Aufeinanderfolgende Fehlversuche des Spiegels. */
  backupFailures = 0;
  /**
   * Vom Live-Tab gesetzt: solange er offen ist, darf die automatische
   * Fenster-Verwaltung die Verbindung nicht beenden (sonst würde sie genau dann
   * getrennt, wenn der Nutzer zuschaut, aber kein Session-Fenster läuft).
   */
  keepAlive = false;

  private listeners = new Set<Listener>();
  private lastEmitAt: number | null = null;
  private emitTimer: ReturnType<typeof setTimeout> | null = null;
  private ws: WebSocket | null = null;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private watchdogTimer: ReturnType<typeof setInterval> | null = null;
  private fallbackTimer: ReturnType<typeof setInterval> | null = null;
  private backupPollMs = BACKUP_POLL_MS;
  /**
   * Zeitgrenze für einen Verbindungsaufbau. Als Feld (nicht als Konstante),
   * damit der Wächter testbar ist, ohne 15 s pro Testlauf zu warten.
   */
  wsConnectTimeoutMs = WS_CONNECT_TIMEOUT_MS;
  private stopRequested = true;
  /**
   * Zählt jede Verbindungsrunde hoch. Eine laufende Schleife beendet sich,
   * sobald ihre Generation nicht mehr die aktuelle ist – so kann
   * `reconnectNow()` sofort neu anfangen, ohne dass zwei Schleifen laufen.
   */
  private generation = 0;
  /** Löst die Wartezeit zwischen zwei Versuchen vorzeitig auf. */
  private wakeUp: (() => void) | null = null;
  /** Transport, der die Daten bringt: '' = noch keiner, 'ws', 'poll' (HTTP). */
  transport: '' | 'ws' | 'poll' | 'sse' = '';
  /** Nur für Tests: alternativer WebSocket-Konstruktor (sonst der globale). */
  wsCtor: any = null;
  /**
   * iOS: React Native nutzt fuer fetch `same-origin` als Vorlage fuer
   * credentials – der F1-Host ist fuer die App aber cross-origin. Damit wird
   * das Sticky-Cookie des Load Balancers weder gespeichert noch gesendet, und
   * jede Anfrage landet auf einem anderen Backend, das die Verbindungs-ID
   * nicht kennt ("No Connection with that ID"). `include` schaltet den
   * Cookie-Jar ein. Weil sich das nur am Geraet messen laesst, wechselt der
   * Wert von Versuch zu Versuch.
   */
  private credsVersuch = false;
  /** Hat der Feed die komprimierten GPS-/Telemetriethemen geliefert? */
  private zGesehen = false;
  /** A/B-Versuch: dieser Durchlauf bestellt die GPS-Themen mit. */
  private zVersuch = false;
  /** Zweite Ausweichadresse (Relay zum Windows-PC). Leer = deaktiviert. */
  fallbackUrl2: string | null = FALLBACK_RELAY_URL;
  /** Nur für Tests: alternatives fetch für die Ausweichroute. */
  backupFetch: ((url: string, init: any, ms: number) => Promise<any>) | null = null;
  /** Nur für Tests: alternatives fetch für das Polling (sonst requestWithTimeout). */
  pollFetch: ((url: string, init: any, ms: number) => Promise<any>) | null = null;
  /**
   * Haken fuer die Kopfzeilen-Selbstauskunft (U28). Bewusst GETRENNT von
   * `pollFetch`: Die Sonde darf die aufgezeichneten Polling-Abrufe nicht
   * verunreinigen. `null` = es steht kein Abrufweg bereit, die Sonde bleibt still.
   */
  echoFetch: ((url: string, init: any, ms: number) => Promise<any>) | null = null;
  /** SSE: offener Strom, eigener Ping-Timer und Test-Hook fuer den Oeffner. */
  sseStrom: { schliessen(): void } | null = null;
  ssePingTimer: any = null;
  sseOeffner: SseOeffner | null = null;
  /** SSE-Fehlschläge in Folge – ab SSE_MAX_RUNDEN tritt der Weg zurück. */
  sseFailStreak = 0;
  /** Laufende Nummer der Kopfzeilen-Stufe (Matrix) und ihr Name für die Diagnose. */
  sseVersuch = 0;
  
  /**
   * Wurde die Kopfzeilen-Selbstauskunft schon geholt? Genau einmal je App-Start:
   * Sie ist ein Messwert, kein Verbindungsweg, und soll den Echo-Dienst nicht
   * belasten (U28, 05.12.2026).
   */
  private echoGetestet = false;
  sseKopfName = '';
  /**
   * Schnelldurchlauf der Matrix: eine Stufe pro Versuch ohne Wartezeit, bis
   * jede Stufe einmal gemessen ist. Ohne ihn kostete jede Stufe die volle
   * Verbindungsverzögerung (bis 15 s) – sechs Stufen würden ein ganzes
   * Live-Fenster verschenken, bevor der Befund vollständig ist.
   */
  sseQuickTries = 0;
  /**
   * Schalter für den SSE-Weg. Aus heißt: die Abfolge bleibt beim WebSocket
   * (Versuch 1, 2, 3 …). Gedacht als Not-Aus, falls der Strom auf einem Gerät
   * unerwartet Ärger macht, und für Prüfungen gegen einen Feed-Nachbau, der
   * nur WebSocket und LongPolling spricht (test/mock, Stand 04.12.2026).
   */
  sseErlaubt = true;
  /** Sendepfad-Hook (wie pollFetch): hält Prüfungen hermetisch, keine globalen Patches. */
  sseSend: ((url: string, init: any, ms: number) => Promise<any>) | null = null;
  /** Wartezeit auf die Handshake-Antwort – als Feld, damit sie prüfbar ist. */
  sseHandshakeMs = SSE_HANDSHAKE_MS;
  /** Kennung des laufenden Builds (`bau<Nummer>`, von der Oberfläche gesetzt), für den Beacon. */
  diagUpdateId = 'embedded';
  /** Beacon erst scharf, wenn die Oberfläche ihn freigibt (Tests bleiben stumm). */
  diagEnabled = false;
  /** F1-TV-Login vorhanden? Dann zusätzlich PositionZ/CarDataZ abonnieren. */
  entitled = false;
  /** Schnellversuche mit frischen Tokens, bevor die Pause greift (Referenz: 8). */
  private quickTries = 0;

  /**
   * Themen dieses Abonnements. Die GPS-/Telemetriethemen (`Position.z`,
   * `CarData.z`) werden ABWECHSELND mitbestellt: So misst die Diagnose am
   * Geraet selbst, ob F1 sie ohne Abo schickt. Kommen sie an, wird
   * `entitled` dauerhaft gesetzt und jeder Versuch bestellt sie mit.
   * Antwortet der Server auf ein Abo mit einem Fehler, wird `entitled`
   * zurueckgesetzt und der naechste Versuch ist wieder anonym – die App
   * faengt sich also selbst.
   */
  private subTopics(): string[] {
    if (this.entitled) return [...TOPICS, ...ENTITLED_TOPICS];
    this.zVersuch = !this.zVersuch;
    return this.zVersuch ? [...TOPICS, ...ENTITLED_TOPICS] : [...TOPICS];
  }
  /** Nur für Tests: alternativer Fetch für den Diagnose-Beacon. */
  diagFetch: ((url: string, init: any) => Promise<any>) | null = null;
  private diagLast = 0;
  /** Laufende Nummer der Diagnosepakete – macht die Reihenfolge lesbar. */
  private diagSeq = 0;
  private diagBudget = DIAG_BUDGET;
  private diagFenster = 0;
  /** Was der Server laut negotiate anbietet (z. B. ['WebSockets']). */
  private serverTransports: string[] = [];
  /** Zusatzfelder aus negotiate: Weiterleitung und Zutrittszeichen. */
  private sslRedirect = false;
  private accessToken = '';
  /** Kopfzeilen-Stufe, die der Reihe nach probiert wird. */
  private wsHeaderVersuch = 0;
  /**
   * Welche Generation gerade eine laufende Verbindungsschleife hat.
   * AMOKLAUF-SCHUTZ: Ohne diese Sperre startete jeder Wächter-Timeout eine
   * zusätzliche Schleife (126.487 Versuche in einer halben Stunde).
   */
  private connectLoopGen = -1;
  /** WebSocket-Fehlversuche im aktuellen Zyklus; ab 1 spricht der Klient HTTP. */
  private wsFailStreak = 0;
  /** Stoppsignal für die laufende Polling-Schleife. */
  private pollStop: { stop: boolean } | null = null;
  /** Zeitgeber fuer das SignalR-Ping beim Long-Polling (type 6, alle 15 s). */
  private pollPing: ReturnType<typeof setInterval> | null = null;
  /** Ping-Abstand - als Feld, damit die Pruefung ihn verkuerzen kann. */
  pollPingMs = 15000;
  private cookie = '';
  /** Optionale Ausweichroute über den eigenen Server (falls direkt blockiert) */
  fallbackUrl: string | null = null;
  /**
   * Name der Session, die laut Kalender gerade laufen sollte (z. B. „Qatar
   * Grand Prix"). Wird von useAppState gesetzt und dient dazu, einen veralteten
   * Backup-Stand (z. B. Las Vegas während Katar) nicht als „live" anzuzeigen.
   */
  expectedSessionName: string | null = null;

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    listener(this.snapshot());
    return () => this.listeners.delete(listener);
  }

  /**
   * Benachrichtigt die Oberfläche – gebündelt auf höchstens fünf Bilder pro
   * Sekunde, mit garantierter Nachlieferung des letzten Stands.
   */
  private emit(): void {
    const now = Date.now();
    if (shouldFlush(this.lastEmitAt, now)) {
      this.lastEmitAt = now;
      this.emitNow();
      return;
    }
    if (this.emitTimer) return;
    this.emitTimer = setTimeout(() => {
      this.emitTimer = null;
      this.lastEmitAt = Date.now();
      this.emitNow();
    }, EMIT_MIN_INTERVAL_MS);
  }

  private emitNow(): void {
    const snap = this.snapshot();
    for (const l of Array.from(this.listeners)) {
      try {
        l(snap);
      } catch {
        /* UI-Fehler dürfen die Verbindung nicht killen */
      }
    }
  }

  private setPartial(patch: Partial<LiveTimingClient>): void {
    Object.assign(this, patch);
    this.emit();
  }

  /** Öffnet die Verbindung. reason erscheint in der Anzeige. */
  async start(reason = 'manuell'): Promise<void> {
    if (this.connected || this.connecting) return;
    await this.beginConnect(reason);
  }

  /**
   * Sofortiger Neuversuch von Hand – der Knopf „Jetzt neu verbinden" im
   * Live-Tab. Sinnvoll nach einem Wechsel zwischen WLAN und Mobilfunk: Die
   * 403-Abweisung des F1-Feeds hängt am **Netz**, nicht am Gerät, und die
   * automatische Schleife würde bis zu 15 s auf den nächsten Versuch warten.
   */
  async reconnectNow(reason = 'Neuverbindung von Hand'): Promise<void> {
    this.generation += 1; // laufende Schleife für ungültig erklären
    const wake = this.wakeUp;
    this.wakeUp = null;
    if (wake) wake();
    try {
      this.ws?.close();
    } catch {
      /* ignorieren */
    }
    this.ws = null;
    this.connected = false;
    this.connecting = false;
    this.blocked = false;
    this.mirrorDown = false;
    this.backupFailures = 0;
    this.stopPoll();
    this.diag('reconnectNow von Hand', true);
    await this.beginConnect(reason);
  }

  private async beginConnect(reason: string): Promise<void> {
    // Hygiene: eine noch wartende alte Schleife wird sofort geweckt und endet,
    // weil ihre Generation jetzt ungültig ist – früher schlief sie bis zu 15 s
    // weiter und zählte parallel mit (doppelte „Versuche" in der Diagnose).
    const wake = this.wakeUp;
    this.wakeUp = null;
    if (wake) wake();
    this.stopPoll();
    this.wsFailStreak = 0;
    this.transport = '';
    this.quickTries = 0;
    this.stopRequested = false;
    this.attempts = 0;
    // Startpaket IMMER mit force: es beweist, welche Fassung auf dem Geraet
    // laeuft und ob die Diagnose ueberhaupt sendet.
    this.diag(
      `kern: v${KERN_VERSION} grund=${reason} wsVarianten=${WS_URL_VARIANTS.length} `
        + `wsFehlstreak=${this.wsFailStreak} pollStreak=${this.pollFailStreak}`,
      true,
    );
    this.diag(`beginConnect: ${reason}`);
    this.directDetail = '';
    this.lastError = '';
    const gen = (this.generation += 1);
    this.setPartial({ connecting: true, status: 'verbinde', detail: reason, blocked: false });
    // Nicht erst warten, bis die Direktverbindung steht: der Spiegel liefert
    // innerhalb von ~1 s einen kompletten Stand und verschwindet wieder, sobald
    // der offizielle Feed selbst Daten schickt.
    this.startBackup('warm');
    await this.connectLoop(gen);
  }

  /** Wartet `ms`, kehrt aber sofort zurück, wenn `reconnectNow()` weckt. */
  private sleepOrWake(ms: number): Promise<void> {
    return new Promise<void>((resolve) => {
      let erledigt = false;
      const beenden = () => {
        if (erledigt) return;
        erledigt = true;
        clearTimeout(timer);
        if (this.wakeUp === beenden) this.wakeUp = null;
        resolve();
      };
      const timer = setTimeout(beenden, ms);
      this.wakeUp = beenden;
    });
  }

  stop(_reason = 'manuell'): void {
    this.stopRequested = true;
    this.clearTimers();
    this.stopBackup();
    this.stopPoll();
    this.wsFailStreak = 0;
    this.transport = '';
    if (this.emitTimer) {
      clearTimeout(this.emitTimer);
      this.emitTimer = null;
    }
    try {
      this.ws?.close();
    } catch {
      /* ignorieren */
    }
    this.ws = null;
    if (this.ssePingTimer) {
      clearInterval(this.ssePingTimer);
      this.ssePingTimer = null;
    }
    try {
      this.sseStrom?.schliessen();
    } catch {
      /* ignorieren */
    }
    this.sseStrom = null;
    this.sseFailStreak = 0;
    this.sseVersuch = 0;
    this.sseKopfName = '';
    this.sseQuickTries = 0;
    this.attempts = 0;
    this.directDetail = '';
    this.lastError = '';
    this.blocked = false;
    this.setPartial({
      connected: false,
      connecting: false,
      status: 'aus',
      detail: '',
      mode: 'direct',
    });
  }

  private clearTimers(): void {
    if (this.pingTimer) clearInterval(this.pingTimer);
    if (this.watchdogTimer) clearInterval(this.watchdogTimer);
    if (this.fallbackTimer) clearInterval(this.fallbackTimer);
    this.pingTimer = null;
    this.watchdogTimer = null;
    this.fallbackTimer = null;
  }

  /**
   * Kopfzeilen-Selbstauskunft (U28, 05.12.2026).
   *
   * `setRequestHeader()` wirft auf iOS NICHT, wenn eine Kopfzeile verworfen wird –
   * `abgelehnt=[]` in der Diagnose beweist also gar nichts. Die native Schicht
   * ersetzt insbesondere `User-Agent` durch ihre eigene Kennung und laesst `Origin`
   * je nach Bauart ganz weg. Darum wurden am 04./05.12. sechs Kopfzeilen-Stufen
   * gemessen, ohne dass klar war, ob ueberhaupt eine davon angekommen ist.
   *
   * Ein Echo-Dienst spiegelt die empfangenen Kopfzeilen zurueck. Verglichen wird
   * mit demselben `fetch`, das auch `negotiate()` benutzt – die Probe sagt also
   * aus, was DIESES Geraet in DIESER App wirklich sendet.
   *
   * Laeuft genau einmal je App-Start und darf die Verbindung nie stoeren.
   */
  private async echoProbe(gen: number): Promise<void> {
    if (this.echoGetestet || this.stopRequested || gen !== this.generation) return;
    this.echoGetestet = true;
    // EIGENER Haken, nicht `pollFetch`: Die Polling-Pruefungen zeichnen jeden
    // Abruf ueber `pollFetch` auf, und die Sonde haette ihnen zwei Eintraege auf
    // einen Echo-Dienst untergemischt (6 Fehlschlaege am 05.12.2026). Ohne Haken
    // und ohne globales `fetch` (Pruefungen laufen unter Node) bleibt die Sonde
    // still – am Geraet ist `fetch` vorhanden, dort laeuft sie.
    const req = this.echoFetch ?? (typeof fetch === 'function' ? requestWithTimeout : null);
    if (!req) {
      this.diag('echo-uebersprungen: kein Abrufweg verfuegbar', true);
      return;
    }
    for (const [name, kopf] of [
      ['BestHTTP', { 'User-Agent': USER_AGENT, Origin: ORIGIN }],
      ['browser', { 'User-Agent': BROWSER_AGENT, Origin: ORIGIN }],
    ] as const) {
      if (this.stopRequested || gen !== this.generation) return;
      try {
        const r = await req(ECHO_URL, { method: 'GET', headers: { ...kopf } }, 8000);
        const roh = String(await r.text());
        const hole = (feld: string) => {
          const m = new RegExp('"' + feld + '":\\s*\\[\\s*"([^"]*)"', 'i').exec(roh);
          return m ? m[1] : 'fehlt';
        };
        this.diag(
          `echo: gesendet=${name} http=${r.status} erhalten-agent=[${hole('user-agent').slice(0, 60)}] ` +
            `erhalten-origin=[${hole('origin')}] erhalten-sonder=[${hole('x-probe')}]`,
          true,
        );
      } catch (err: any) {
        this.diag(`echo-ko: ${name} ${String(err?.message ?? err).slice(0, 70)}`, true);
      }
    }
  }
  
  private async connectLoop(gen: number): Promise<void> {
    // Genau EINE Schleife pro Generation. Der Wächter lehnt einen hängenden
    // Upgrade ab und ruft danach ws.close() auf; das feuert onclose, dessen
    // Zweig „Verbindung verloren" eine zweite Schleife für dieselbe Generation
    // anstieß. Jede Runde erzeugte also eine weitere – Befund 29.11.2026:
    // attempts=126487, messages=0, Akku warm, keine einzige brauchbare Meldung.
    if (this.connectLoopGen === gen) {
      this.diag(`schleife-uebersprungen: gen=${gen} laeuft bereits`, true);
      return;
    }
    this.connectLoopGen = gen;
    // Kopfzeilen-Selbstauskunft einmal je App-Start, ohne die Verbindung zu
    // blockieren: Sie laeuft parallel zum ersten Verbindungsversuch.
    void this.echoProbe(gen);
    try {
    while (!this.stopRequested && gen === this.generation) {
      this.attempts += 1;
      const attempt = this.attempts;
      try {
        // Kern 19: SSE bekommt den ersten Versuch und jeden dritten. Der
        // WebSocket-Weg bleibt im Plan, damit die Diagnose vergleichbar bleibt.
        const weg = this.sseErlaubt ? transportPlan(attempt, this.sseFailStreak) : 'ws';
        let ok = false;
        if (weg === 'sse') {
          ok = await this.sseTransport(gen);
          if (ok) {
            this.sseFailStreak = 0;
            this.sseQuickTries = 0;
          } else {
            this.sseFailStreak += 1;
            // Matrix zügig durchmessen: nächste Stufe ohne Pause. Erst wenn jede
            // Stufe einmal dran war, gilt die reguläre Wartezeit.
            if (this.sseQuickTries < SSE_KOPF_STUFEN.length) {
              this.sseQuickTries += 1;
              continue;
            }
          }
        } else {
          ok = await this.connectOnce(WS_URL_VARIANTS[(attempt - 1) % WS_URL_VARIANTS.length], gen);
        }
        if (ok) {
          this.directDetail = '';
          this.lastError = '';
          return; // läuft – die Watchdog übernimmt
        }
      } catch (e: any) {
        const msg = String(e?.message ?? e);
        this.lastError = msg.slice(0, 140);
        // MIT force: ohne sie schluckte die Drossel genau diese Zeile, und
        // der WebSocket-Fehlversuch war im Log unsichtbar.
        this.diag(`feed-fehler: ${msg.slice(0, 120)} streak=${this.wsFailStreak}`, true);
        // Bau 18 (06.12.2026): Auch HTTP 401 hebt die Ausweichroute zur
        // Hauptquelle. Geraetebefund waehrend Abu Dhabi: Der Direktweg starb
        // durchgehend mit 'SSE: HTTP 401', die Ausweichroute blieb aber im
        // Hintergrundmodus ('warm') und der Anwender sah keine Live-Daten,
        // obwohl der Spiegel lebte. `blocked` bleibt fuer 403/Forbidden
        // reserviert - 401 ist keine IP-Sperre, der Hinweis auf ein anderes
        // Netz waere sonst irrefuehrend.
        const ausfall = direktwegAusfall(msg);
        const abgewiesen = ausfall.blocked;
        if (ausfall.primary) {
          if (abgewiesen) this.blocked = true;
          // Aufgegeben wird der Direktweg NICHT: CloudFront-403er kommen und
          // gehen (CGNAT, Netzwechsel, WLAN), und ein 401er kann nach einem
          // frischen negotiate ebenfalls verschwinden.
          this.startBackup('primary');
        }
        this.directDetail =
          attempt <= MAX_CONNECT_ATTEMPTS
            ? `Verbinde mit dem F1-Feed (${attempt}. Versuch)`
            : `F1-Feed antwortet nicht${
                abgewiesen
                  ? ' (403 – dieses Netz wird abgewiesen; anderes Netz versuchen: WLAN ↔ Mobilfunk)'
                  : ''
              } · Versuch ${attempt}, alle ${Math.round(SLOW_RETRY_MS / 1000)} s neu`;
        // die Versuche laufen im Hintergrund weiter, die Meldung ändert sich
        // nur noch alle 15 s (vorher flackerte sie im 3-s-Takt der Abfrage).
        this.setPartial({
          connected: false,
          connecting: true,
          status: attempt <= MAX_CONNECT_ATTEMPTS ? 'verbinde' : 'fehler',
        });
        this.composeAndUpdate();
      // Referenzbefund: F1 lehnt einen TEIL frischer Tokens beim Upgrade mit
      // 404 ab -> sofort mit frischem Token nachlegen (ohne Pause), erst nach
      // WS_QUICK_TRIES Fehlversuchen greift die reguläre Wartezeit.
      // SSE-Fehlschläge zählen mit: Auch hier lehnt F1 einen Teil frisch
      // ausgehandelter Tokens ab, und Warten hilft dagegen nicht (Kern 19).
      if (/WebSocket-Fehler|Geschlossen|^SSE:/.test(msg) && this.quickTries < WS_QUICK_TRIES) {
        this.quickTries += 1;
        continue;
      }
      }
      if (this.stopRequested || gen !== this.generation) return;
      await this.sleepOrWake(connectDelayMs(attempt));
    }
    } finally {
      // Freigeben, damit ein späterer Abbruch derselben Generation neu starten
      // kann – die Sperre gilt nur, solange diese Schleife wirklich läuft.
      if (this.connectLoopGen === gen) this.connectLoopGen = -1;
    }
  }

  /** Direkt- und Backup-Meldung zu EINER Zeile zusammenfassen (nur bei Änderung). */
  private composeAndUpdate(): void {
    const text = composeDetail(this.directDetail, this.backupDetail);
    if (this.detail === text) return;
    this.setPartial({ detail: text });
  }

  /** Liegen schon echte Daten vor – aus welcher Quelle auch immer? */
  private hasData(): boolean {
    return this.messages > 0 || !!this.pitwallSnapshot || !!this.serverSnapshot;
  }

  private async negotiate(): Promise<{ token: string; cookie: string; hubUrl: string; connectionId: string }> {
    // Pro Versuch abwechselnd mit und ohne Cookie-Jar, damit die Diagnose
    // vom Geraet zeigt, welcher Weg das Sticky-Cookie wirklich mitnimmt.
    this.credsVersuch = !this.credsVersuch;
    const creds = this.credsVersuch ? 'include' : 'same-origin';
    // 1) Preflight: genau so macht es der Referenz-Client – ohne dieses Cookie
    //    kennt das Backend, das den WebSocket-Upgrade beantwortet, das Token
    //    nicht und antwortet mit HTTP 404.
    let cookie = '';
    try {
      const pre = await requestWithTimeout(
        NEGOTIATE_URL,
        {
          method: 'OPTIONS',
          credentials: creds,
          headers: {
            'User-Agent': USER_AGENT,
            Origin: ORIGIN,
            'Access-Control-Request-Method': 'POST',
            'Access-Control-Request-Headers': 'content-type',
          },
        },
        4000,
      );
      cookie = stickyFromHeaders(pre.headers);
      this.diag(
        `neg-headers: creds=${creds} set-cookie=[${cookieNamen(pre.headers).join(",")}]`,
        true,
      );
    } catch {
      cookie = '';
    }

    // 2) Token holen
    const res = await requestWithTimeout(
      NEGOTIATE_URL,
      {
        method: 'POST',
        credentials: creds,
        headers: {
          'User-Agent': USER_AGENT,
          Accept: 'application/json',
          Origin: ORIGIN,
          'Content-Type': 'application/json',
          ...(cookie ? { Cookie: cookie } : {}),
        },
        body: '',
      },
      6000,
    );
    if (!res.ok) {
      if (res.status === 403) throw new Error('HTTP 403 blocked');
      throw new Error(`negotiate HTTP ${res.status}`);
    }
    const extra = stickyFromHeaders(res.headers);
    cookie = mergeCookies(cookie, extra);
    const data: any = await res.json();
    const token: string = data?.connectionToken || data?.connectionId || '';
    if (!token) throw new Error('Kein connectionToken in der Antwort');
    this.cookie = cookie;
    const hubUrl = String(data?.url ?? '').trim();
    // NEU (Kern 18): Die volle Auskunft aus negotiate. Vorher wurde die Note
    // bei 120 Zeichen gekappt und 'availableTransports' – also ob F1 ueberhaupt
    // Long-Polling anbietet – war nie lesbar. Nur Namen und Laengen, keine Werte.
    const liste: any[] = Array.isArray(data?.availableTransports) ? data.availableTransports : [];
    this.serverTransports = liste
      .map((t: any) => String(t?.transport ?? t ?? '').trim())
      .filter(Boolean);
    this.sslRedirect = !!data?.useSslRedirect;
    this.accessToken = String(data?.accessToken ?? '');
    const cookieNamenListe = cookie
      .split(';')
      .map((t) => t.split('=')[0].trim())
      .filter(Boolean)
      .join(',');
    this.diag(
      // U26 – Reihenfolge geaendert, eigener Fehler: `acc=` stand an dritter
      // Stelle und fiel der 120-Zeichen-Kappung zum Opfer. Ob negotiate einen
      // Zugangstoken liefert, war dadurch am Geraet nie lesbar. Jetzt zuerst.
      `neg: acc=${this.accessToken.length} tok=${token.length} ssl=${
        this.sslRedirect ? 1 : 0
      } transports=[${this.serverTransports.join('|') || 'keine'}] id=${String(
        data?.connectionId ?? '',
      ).length} hub=${hubUrl || 'leer'} creds=${creds} felder=[${Object.keys(data ?? {})
        .slice(0, 8)
        .join(',')}]`,
      true,
    );
    return { token, cookie, hubUrl, connectionId: String(data?.connectionId ?? '') };
  }

  /**
   * Verbindung ueber ServerSentEvents. Liefert true, sobald der Handshake
   * beantwortet ist – der Strom bleibt danach offen und die Watchdog
   * uebernimmt, genau wie beim WebSocket-Weg.
   */
  private async sseTransport(gen: number): Promise<boolean> {
    if (this.stopRequested || gen !== this.generation) return false;
    let neg: { token: string; cookie: string; hubUrl: string; connectionId: string };
    try {
      neg = await this.negotiate();
    } catch (e: any) {
      this.diag(`sse-neg-ko: ${String(e?.message ?? e).slice(0, 80)}`, true);
      return false;
    }
    if (this.stopRequested || gen !== this.generation) return false;
    const hubRaw = String(neg.hubUrl ?? '').trim();
    const hub = hubRaw.startsWith('/') ? hubRaw : HUB_RUECKFALL;
    const zugang = this.accessToken || '';
    const urls = sseUrls(hub, neg.token, SSE_TRANSPORT, zugang);
    const stufe = SSE_KOPF_STUFEN[this.sseVersuch % SSE_KOPF_STUFEN.length];
    this.sseVersuch += 1;
    this.sseKopfName = stufe.name;
    const kopf: Record<string, string> = {};
    for (const feld of stufe.felder) {
      if (feld === 'Cookie' && neg.cookie) kopf['Cookie'] = neg.cookie;
      else if (feld === 'Origin') kopf['Origin'] = ORIGIN;
      else if (feld === 'User-Agent')
        kopf['User-Agent'] = stufe.agent === 'browser' ? BROWSER_AGENT : USER_AGENT;
      // 'keineaccept' ist eine Messstufe, keine Kopfzeile (siehe xhrStream).
      else if (feld === 'keineaccept') kopf['keineaccept'] = '1';
    }
    this.diag(
      `sse-auf: kopf=${stufe.name}(${stufe.felder.length}) agent=${
        stufe.agent === 'browser' ? 'browser' : 'BestHTTP'
      } acc=${zugang.length} hub=${hub} tok=${neg.token.length} cookie=${
        neg.cookie ? neg.cookie.length : 0
      } pfad=/connect?transport=${SSE_TRANSPORT}`,
      true,
    );

    const req = this.sseSend
      ? (u: string, i: any, ms: number) => this.sseSend!(u, i, ms)
      : (u: string, i: any, ms: number) => requestWithTimeout(u, i, ms);
    const post = async (body: string, was: string): Promise<number> => {
      try {
        const r = await req(
          urls.send,
          {
            method: 'POST',
            credentials: 'include',
            headers: {
              ...kopf,
              'Content-Type': 'text/plain;charset=UTF-8',
            },
            body,
          },
          8000,
        );
        if (!r.ok) this.diag(`sse-${was}-ko: HTTP ${r.status}`, true);
        return r.status;
      } catch (e: any) {
        this.diag(`sse-${was}-fehler: ${String(e?.message ?? e).slice(0, 60)}`, true);
        return 0;
      }
    };

    return await new Promise<boolean>((resolve) => {
      let fertig = false;
      let handshake = false;
      let offset = 0;
      let leerRahmen = 0;
      const oeffner = this.sseOeffner ?? xhrStream;

      const aufraeumen = () => {
        if (this.ssePingTimer) { clearInterval(this.ssePingTimer); this.ssePingTimer = null; }
        if (waechter) { clearTimeout(waechter); }
        if (this.sseStrom) { try { this.sseStrom.schliessen(); } catch { /* ignorieren */ } this.sseStrom = null; }
      };
      const scheitern = (info: string) => {
        if (fertig) return;
        fertig = true;
        aufraeumen();
        this.lastError = info.slice(0, 140);
        resolve(false);
      };

      const verarbeite = (roh: string) => {
        const t = roh.trim();
        if (!t) return;
        if (t === '{}') {
          leerRahmen += 1;
          if (leerRahmen === 1) this.diag('sse-erste: leerer Rahmen – Strom liefert', true);
          return;
        }
        for (const teil of t.split(RECORD_SEPARATOR)) {
          const st = teil.trim();
          if (!st) continue;
          let msg: any;
          try { msg = JSON.parse(st); } catch { this.diag(`sse-parse-ko: ${st.slice(0, 60)}`, true); continue; }
          if (!handshake && msg?.type === 0) {
            handshake = true;
            this.transport = 'sse';
            this.diag(`sse-handshake: type=0 nach ${leerRahmen} leeren Rahmen`, true);
            void post(
              JSON.stringify({ type: 1, invocationId: '1', target: 'Subscribe', arguments: [this.subTopics()] }) + RECORD_SEPARATOR,
              'subscribe',
            );
            this.setPartial({
              connected: true,
              connecting: false,
              status: 'live',
              detail: `${this.subTopics().length} Kanäle abonniert (SSE)`,
              mode: 'direct',
            });
            this.composeAndUpdate();
            this.startWatchdog();
            this.ssePingTimer = setInterval(() => {
              void post(JSON.stringify({ type: 6 }) + RECORD_SEPARATOR, 'ping');
            }, SSE_PING_MS);
            if (!fertig) { fertig = true; if (waechter) clearTimeout(waechter); resolve(true); }
            return;
          }
          this.handleFrame(msg);
        }
      };

      const warteMs = this.sseHandshakeMs > 0 ? this.sseHandshakeMs : SSE_HANDSHAKE_MS;
      const waechter = setTimeout(() => {
        if (!handshake) {
          this.diag(`sse-waechter: nach ${Math.round(warteMs / 1000)} s keine Handshake-Antwort`, true);
          scheitern(`SSE: keine Handshake-Antwort (${Math.round(warteMs / 1000)} s)`);
        }
      }, warteMs);

      try {
        const strom = oeffner(urls.connect, kopf, {
          onOffen: (info) => {
            const auskunft = String(info ?? '');
            const m = /status=(\d+)/.exec(auskunft);
            const status = m ? Number(m[1]) : 0;
            this.diag(`sse-offen: ${auskunft || 'Antwort kommt'}`, true);
            if (status >= 400) {
              // U27: Hier NICHT scheitern. Der Handshake wird übersprungen, und
              // `onEnde` meldet ~400 ms später Status, ANTWORTTEXT und die Namen
              // der Antwortkopfzeilen in einer Zeile. In U26 wurde an dieser
              // Stelle abgebrochen – deshalb kam der Antworttext nie an, und die
              // Frage, wer da ablehnt, blieb unbeantwortet.
              return;
            }
            void post(JSON.stringify({ protocol: 'json', version: 1 }) + RECORD_SEPARATOR, 'handshake');
          },
          onDaten: (text) => {
            const { nachrichten, neu } = sseEreignisse(String(text ?? ''), offset);
            offset = neu;
            for (const n of nachrichten) verarbeite(n);
          },
          onFehler: (info) => {
            if (handshake) this.sseVerloren(info);
            else { this.diag(`sse-ko: ${info}`, true); scheitern(`SSE: ${info}`); }
          },
          onEnde: (info) => {
              if (handshake) { this.sseVerloren(info); return; }
              const auskunft = String(info ?? '');
              const m2 = /status=(\d+)/.exec(auskunft);
              const status = m2 ? Number(m2[1]) : 0;
              const antwort = /antwort=\[([^\]]*)\]/.exec(auskunft)?.[1] ?? '';
              const akopf = /akopf=\[([^\]]*)\]/.exec(auskunft)?.[1] ?? '';
              const aw = /aw=\[([^\]]*)\]/.exec(auskunft)?.[1] ?? '';
              // EINE Zeile für den ganzen Befund: Stufe, Status, Antworttext und die
              // Namen der Antwortkopfzeilen. WER ablehnt (Lastverteiler oder Hub),
              // steht im Antworttext. Drei getrennte Zeilen fielen dem Minutenbudget
              // von 40 Paketen zum Opfer.
              this.diag(
              `sse-status-ko: kopf=${stufe.name} http=${status} aw=[${aw}] antwort=[${antwort.slice(0, 60)}] akopf=[${akopf}]`,
              true,
              );
              scheitern(`SSE: HTTP ${status} (kopf=${stufe.name})`);
          },
        });
        // Der Oeffner darf synchron scheitern (z. B. kein XMLHttpRequest unter
        // Node): Dann ist `fertig` schon true und es darf kein toter Strom am
        // Objekt hängen bleiben.
        if (fertig) { try { strom.schliessen(); } catch { /* ignorieren */ } }
        else this.sseStrom = strom;
      } catch (e: any) {
        this.diag(`sse-open-ko: ${String(e?.message ?? e).slice(0, 60)}`, true);
        scheitern(`SSE: Oeffnen fehlgeschlagen`);
      }
    });
  }

  /**
   * SSE-Strom ist nach gelungenem Handshake abgerissen. Aufraeumen, Zustand
   * zuruecksetzen und neu verbinden – aber NUR einmal und nur, solange dieselbe
   * Generation laeuft (Lehre aus dem Amoklauf vom 29.11.2026, W10).
   */
  private sseVerloren(grund: string): void {
    this.diag(`sse-verloren: ${grund.slice(0, 80)}`, true);
    if (this.ssePingTimer) { clearInterval(this.ssePingTimer); this.ssePingTimer = null; }
    try { this.sseStrom?.schliessen(); } catch { /* ignorieren */ }
    this.sseStrom = null;
    this.transport = '';
    if (this.stopRequested) return;
    this.setPartial({
      connected: false,
      connecting: true,
      status: 'verbinde',
      detail: 'SSE-Strom beendet – verbinde neu',
    });
    this.composeAndUpdate();
    void this.connectLoop(this.generation);
  }

  /** Fehlversuche des Pollings – nur fuer die Diagnose gezaehlt. */
  pollFailStreak = 0;

  /**
   * Bietet der Server Long-Polling ueberhaupt an? Solange negotiate nichts
   * Verlaessliches liefert (Liste leer), bleibt Polling ein Ausweg. Nennt der
   * Server aber ausschliesslich WebSockets, ist jede Polling-Anfrage sinnlos –
   * genau das erzeugte 68 Fehlversuche mit HTTP 404 (Befund 29.11.2026).
   */
  private pollErlaubt(): boolean {
    if (this.serverTransports.length === 0) return true;
    return this.serverTransports.some((t) => /poll|sse|eventsource|server/i.test(t));
  }

  /** Beendet eine laufende Polling-Schleife, falls vorhanden. */
  private stopPoll(): void {
    const s = this.pollStop;
    if (s) s.stop = true;
    this.pollStop = null;
    // Auch den Ping-Zeitgeber abraeumen: Ein Intervall haelt den Prozess am
    // Leben und wuerde nach dem Stopp weiter an /send funken.
    if (this.pollPing) {
      clearInterval(this.pollPing);
      this.pollPing = null;
    }
  }

  /**
   * Diagnose-Beacon: schickt den Verbindungszustand an die Empfangsstation auf
   * dem Webspace (f1diag.php), damit die Ursache von Leerständen am Gerät
   * fern lesbar ist – ausdrücklich vom Anwender gewünscht (28.11.2026).
   * Gedrosselt auf höchstens ein Paket pro 10 s, `force` für Einzelmeldungen.
   * Der Beacon darf die Verbindung niemals stören: Fehler werden verschluckt.
   */
  diag(note: string, force = false): void {
    if (!this.diagEnabled) return;
    const now = Date.now();
    // Budget pro Minute statt harter Drossel: WICHTIGE Meldungen (force) gingen
    // zwar immer durch, aber die 10-s-Drossel setzte diagLast auch fuer sie und
    // schluckte damit die schnellen WebSocket-Versuche. Jetzt zaehlt ein
    // Minutenbudget, und jede Note bekommt ihre laufende Nummer.
    if (now - this.diagFenster >= 60000) {
      this.diagFenster = now;
      this.diagBudget = DIAG_BUDGET;
    }
    if (!force && now - this.diagLast < 1500) return;
    if (this.diagBudget <= 0) return;
    this.diagBudget -= 1;
    this.diagLast = now;
    this.diagSeq += 1;
    const payload = {
      key: DIAG_KEY,
      note: ('#' + this.diagSeq + ' ' + note).slice(0, DIAG_NOTE_MAX),
      t: new Date().toISOString(),
      upd: this.diagUpdateId,
      status: this.status,
      transport: this.transport,
      mode: this.mode,
      attempts: this.attempts,
      messages: this.messages,
      kanaele: Object.keys(this.topics).length,
      lastError: String(this.lastError || '').slice(0, 140),
      detail: String(this.detail || '').slice(0, 140),
      blocked: !!this.blocked,
      mirror: !!this.mirrorDown,
      backupFails: this.backupFailures,
    };
    const send = this.diagFetch ?? ((u: string, i: any) => fetch(u, i));
    const init = {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    };
    for (const ziel of [DIAG_NTFY, DIAG_URL]) {
      if (!ziel) continue; // abgeschalteter Empfänger
      try {
        const p = send(ziel, init);
        if (p && typeof (p as any).catch === 'function') (p as any).catch(() => {});
      } catch {
        /* Beacon ist Beiwerk – nie die Verbindung gefährden */
      }
    }
  }

  /** Zerlegt eine Polling-Antwort in SignalR-Frames (Getrennt durch 0x1E). */
  private async pollChunks(res: any): Promise<any[]> {
    const text = String(await res.text());
    const out: any[] = [];
    for (const part of text.split(RECORD_SEPARATOR)) {
      const trimmed = part.trim();
      if (!trimmed) continue;
      try {
        out.push(JSON.parse(trimmed));
      } catch {
        /* unvollständiges Frame überspringen */
      }
    }
    return out;
  }

  /**
   * SignalR-Long-Polling: Frames per fetch-GET, Senden per POST – derselbe
   * Pfad, dieselben Cookies wie negotiate. Diese Route funktioniert nachweislich
   * auch dann, wenn das WebSocket-Upgrade stirbt (Diagnose: „WebSocket-Fehler"
   * bei gelungenem negotiate – Stand 28.11.2026).
   */
  private async pollTransport(gen: number): Promise<boolean> {
    const req = this.pollFetch
      ? (u: string, i: any, ms: number) => this.pollFetch!(u, i, ms)
      : (u: string, i: any, ms: number) => requestWithTimeout(u, i, ms);
    const state = { stop: false };
    this.pollStop = state;
    // 404 heißt beim F1-Hub: Token/Backend passen nicht zusammen. Mögliche
    // Ursachen: fehlende Sticky-Cookie (iOS versteckt Set-Cookie vor fetch)
    // ODER eine andere Hub-URL-Variante. Deshalb: Varianten der Reihe nach
    // probieren, die erste Nicht-404-Antwort gewinnt. Befund Gerät 28.11.2026:
    // „Polling: HTTP 404" bei gelungenem negotiate.
    const sep = (h: string) => (h.includes('?') ? '&' : '?');
    let first: any = null;
    let pollUrl = '';
    /** Wohin die App schickt (POST): bei LongPolling /send, sonst dieselbe. */
    let sendUrl = '';
    /** Frames aus der POST-Antwort des Handschlags, falls der Server sie dort ablegt. */
    let handRahmen: any[] = [];
    let letzterStatus = 0;
    let cookie = '';
    const koerper: string[] = [];
    // Referenzprinzip: F1 lehnt einen Teil frischer Tokens mit 404 ab ->
    // JEDE Variante bekommt ihr EIGENES negotiate (frisches Token + Cookie).
    for (const variante of [
      // NEU (04.12.2026): LongPolling braucht ?transport=LongPolling&
      // connectionToken=… auf dem Pfad /connect – NICHT ?id=<token>, das ist
      // die WebSocket-Schreibweise. Die 404 „No Connection with that ID" vom
      // 29.11. war deshalb vermutlich eine falsche Adresse.
      { pfad: `${HUB_RUECKFALL}/connect`, quelle: 'token', transport: 'LongPolling' },
      // Befund Update 16 am Geraet (29.11.2026): negotiate liefert KEIN url-Feld
      // (hub=leer), dafuer connectionId UND connectionToken. Die alte Vorlage
      // '/signalrcore/' MIT Schraegstrich war die einzige, die probiert wurde -
      // SignalR behandelt das als anderen Pfad als '/signalrcore', den das
      // WebSocket nutzt. Antwort darauf: HTTP 404 'No Connection with that ID'.
      { pfad: HUB_RUECKFALL, quelle: 'token' },
      { pfad: HUB_RUECKFALL, quelle: 'id' },
      { pfad: '/signalrcore/?hub=Streaming', quelle: 'token' },
      { pfad: '/signalrcore/', quelle: 'token' },
    ] as { pfad: string; quelle: string; transport?: string }[]) {
      let token = '';
      try {
        const neg = await this.negotiate();
        token = variante.quelle === 'id' ? neg.connectionId || neg.token : neg.token;
        cookie = neg.cookie;
        const hubRaw = String(neg.hubUrl ?? '');
        // Vorrang fuer das url-Feld aus negotiate; liefert der Hub keins
        // (Befund Update 16: hub=leer), gilt der Rueckfallpfad der Variante.
        const hub = variante.pfad === HUB_RUECKFALL && hubRaw.startsWith('/') ? hubRaw : variante.pfad;
        var candBase = `${ORIGIN}${hub}${sep(hub)}`;
      } catch (e: any) {
        koerper.push(`negotiate: ${String(e?.message ?? e).slice(0, 60)}`);
        continue;
      }
      const headers: Record<string, string> = {
        'User-Agent': USER_AGENT,
        Origin: ORIGIN,
        ...(cookie ? { Cookie: cookie } : {}),
      };
      const cand = variante.transport
        ? `${candBase}transport=${variante.transport}&connectionToken=${encodeURIComponent(token)}`
        : `${candBase}id=${encodeURIComponent(token)}`;
      const kopfzeilen: Record<string, string> = {
        ...headers,
        'Content-Type': 'text/plain;charset=UTF-8',
      };
      // SignalR-LongPolling hat ZWEI Adressen: /connect liefert per GET die
      // Frames, /send nimmt per POST alles an - auch den Handschlag. Vorher
      // ging der Handschlag an /connect: POST und GET antworteten beide mit
      // 2xx, aber {type:0} kam nie zurueck (Geraetemessung 06.12.2026, Ring
      // 10:04, poll-ausweg-ko: kein Handshake in der ersten Antwort).
      // Reihenfolge wie im SignalR-Protokoll: der Poll muss LAUFEN, bevor
      // gesendet wird - sonst schreibt der Server seine Antwort ins Leere.
      const send = variante.transport ? cand.replace('/connect?', '/send?') : cand;
      this.diag(
        `poll-post: pfad=${variante.pfad} quelle=${variante.quelle} cookie=${
          cookie ? 'ja' : 'NEIN'
        } tok=${token.length} send=${send === cand ? 'gleich' : 'eigen'}`,
        true,
      );
      const ersterPoll = req(cand, { method: 'GET', headers }, POLL_GET_TIMEOUT_MS);
      ersterPoll.catch(() => null); // ein Abbruch darf nicht ungefangen enden
      let hand: any;
      try {
        hand = await req(
          send,
          {
            method: 'POST',
            headers: kopfzeilen,
            body: JSON.stringify({ protocol: 'json', version: 1 }) + RECORD_SEPARATOR,
          },
          10000,
        );
      } catch (e: any) {
        koerper.push(`handshake-POST: ${String(e?.message ?? e).slice(0, 60)}`);
        continue;
      }
      letzterStatus = hand?.status ?? 0;
      if (!hand || hand.status === 404) {
        let text = '';
        try {
          text = typeof hand?.text === 'function' ? String(await hand.text()) : '';
        } catch {
          text = '';
        }
        koerper.push(text.replace(/\s+/g, ' ').slice(0, 180) || `HTTP ${letzterStatus} (ohne Text)`);
        continue;
      }
      if (!hand.ok) {
        koerper.push(`handshake HTTP ${hand.status}`);
        continue;
      }
      // Manche Server legen die Handschlag-Antwort direkt in die POST-Antwort;
      // bei LongPolling kommt sie normalerweise ueber den GET-Poll zurueck.
      let handFrames: any[] = [];
      try {
        if (typeof hand.text === 'function') handFrames = await this.pollChunks(hand);
      } catch {
        handFrames = [];
      }
      this.diag(`poll-start: pfad=${variante.pfad} quelle=${variante.quelle} url=${cand.slice(8, 60)}`, true);
      const res = await ersterPoll.catch(() => null);
      if (!res) {
        koerper.push('erster Poll abgebrochen');
        continue;
      }
      letzterStatus = res.status;
      if (res.status === 404 && typeof res.text === 'function') {
        // Wer antwortet da? CloudFront, SignalR oder eine Netz-Middlebox –
        // die Antwortseite verrät es (Befundaufnahme vom 28.11.2026).
        try {
          koerper.push(String(await res.text()).replace(/\s+/g, ' ').slice(0, 180));
        } catch {
          koerper.push('(Body nicht lesbar)');
        }
        continue;
      }
      if (res.status !== 404) {
        first = res;
        pollUrl = cand;
        sendUrl = send;
        handRahmen = handFrames;
        break;
      }
    }
    if (!first) {
      // Body als EIGENES kurzes Paket: diag() kappt Notes bei 120 Zeichen,
      // der Antworttext ist aber der Fingerabdruck des 404-Absenders.
      this.diag(`poll404-body: ${(koerper[0] || 'leer').slice(0, 100)}`, true);
      this.diag(`poll-404: alle Varianten, frische Tokens, cookie=${cookie ? 'ja' : 'NEIN'}`, true);
      throw new Error(`Polling: HTTP ${letzterStatus} (alle URL-Varianten)`);
    }
    const headers: Record<string, string> = {
      'User-Agent': USER_AGENT,
      Origin: ORIGIN,
      ...(cookie ? { Cookie: cookie } : {}),
    };
    if (!first.ok) throw new Error(`Polling: HTTP ${first.status}`);
    // Der Handschlag kommt bei LongPolling ueber den GET-Poll zurueck, und zwar
    // moeglicherweise erst in einem SPAETEREN Durchlauf: Der Server schreibt die
    // Antwort in den Ausgabekanal, waehrend der Poll schon laeuft.
    let msgs = handRahmen.concat(await this.pollChunks(first));
    let handschlag = msgs.some((m) => m?.type === 0);
    for (let runde = 1; !handschlag && runde <= 3; runde += 1) {
      this.diag(`poll-handshake-wartet: runde=${runde}/3 status=${letzterStatus}`, true);
      let naechste: any = null;
      try {
        naechste = await req(pollUrl, { method: 'GET', headers }, POLL_GET_TIMEOUT_MS);
      } catch (e: any) {
        this.diag(`poll-handshake-ko: ${String(e?.message ?? e).slice(0, 80)}`, true);
        break;
      }
      if (!naechste || !naechste.ok || naechste.status === 204) {
        letzterStatus = naechste?.status ?? 0;
        break;
      }
      msgs = msgs.concat(await this.pollChunks(naechste));
      handschlag = msgs.some((m) => m?.type === 0);
    }
    if (!handschlag) {
      throw new Error('Polling: kein Handshake in der ersten Antwort');
    }
    this.diag(
      `poll-handschlag: frames=${msgs.length} send=${sendUrl === pollUrl ? 'gleich' : 'eigen'}`,
      true,
    );
    await req(
      sendUrl || pollUrl,
      {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'text/plain;charset=UTF-8' },
        body:
          JSON.stringify({
            type: 1,
            invocationId: '1',
            target: 'Subscribe',
            arguments: [this.subTopics()],
          }) + RECORD_SEPARATOR,
      },
      8000,
    );
    this.transport = 'poll';
    this.diag('live per polling');
    this.setPartial({
      connected: true,
      connecting: false,
      status: 'live',
      detail: `${this.subTopics().length} Kanäle abonniert (Polling)`,
      connects: this.connects + 1,
      startedAt: this.startedAt ?? Date.now(),
    });
    for (const m of msgs) {
      if (m?.type === 0) continue;
      try {
        this.handleFrame(m);
      } catch {
        /* Einzelframe darf Polling nicht töten */
      }
    }
    void this.pollLoop(state, pollUrl, sendUrl || pollUrl, headers, gen, req);
    return true;
  }

  /** Holt Frames, bis der Server schließt, Stop kommt oder die Generation wechselt. */
  private async pollLoop(
    state: { stop: boolean },
    pollUrl: string,
    sendUrl: string,
    headers: Record<string, string>,
    gen: number,
    req: (u: string, i: any, ms: number) => Promise<any>,
  ): Promise<void> {
    // SignalR erwartet regelmaessig ein Ping (type 6). Bleibt es aus, schliesst
    // der Server die Verbindung und der naechste Poll liefert 204 - die App
    // stuende dann ohne Grund wieder ganz am Anfang. Der Zeitgeber laeuft
    // parallel zum blockierenden GET, weil dieses bis zu 45 s haengen darf.
    const ping = setInterval(() => {
      if (state.stop || this.stopRequested || gen !== this.generation) return;
      void req(
        sendUrl,
        {
          method: 'POST',
          headers: { ...headers, 'Content-Type': 'text/plain;charset=UTF-8' },
          body: JSON.stringify({ type: 6 }) + RECORD_SEPARATOR,
        },
        8000,
      ).catch(() => {
        /* ein verlorenes Ping ist kein Abbruch - das naechste folgt */
      });
    }, this.pollPingMs);
    this.pollPing = ping;
    while (!state.stop && !this.stopRequested && gen === this.generation) {
      try {
        const res = await req(pollUrl, { method: 'GET', headers }, POLL_GET_TIMEOUT_MS);
        if (res.status === 204) break; // Server schließt die Verbindung sauber
        if (!res.ok) throw new Error(`Polling: HTTP ${res.status}`);
        for (const m of await this.pollChunks(res)) {
          try {
            this.handleFrame(m);
          } catch {
            /* Einzelframe überspringen */
          }
        }
      } catch (e: any) {
        const msg = String(e?.message ?? e);
        if (/Zeitüberschreitung|timeout/i.test(msg)) continue; // Long-Poll hielt nur länger
        break;
      }
    }
    if (state.stop || this.stopRequested || gen !== this.generation) {
      clearInterval(ping);
      this.pollPing = null;
      return;
    }
    // Polling ist gestorben: gleiches Verhalten wie ein WebSocket-Trenner
    this.connected = false;
    this.lastError = 'Polling abgerissen';
    this.diag('polling abgerissen');
    this.setPartial({ connecting: true, status: 'verbinde', detail: 'Polling abgerissen – verbinde neu' });
    this.startBackup('warm');
    setTimeout(() => {
      if (!this.stopRequested && gen === this.generation) void this.connectLoop(gen);
    }, 2000);
    clearInterval(ping);
    this.pollPing = null;
  }

  private connectOnce(suffix: string, gen: number): Promise<boolean> {
    return new Promise<boolean>((resolve, reject) => {
      let settled = false;
      let handshakeDone = false;
      // Welche Kopfzeilen-Stufe läuft – der Wächter braucht sie, weil ein
      // hängender Upgrade sonst nur „Zeitüberschreitung" ohne Zusammenhang
      // meldete und man nicht wusste, welche Stufe hängt.
      let kopfStufe = '?';

      // Wächter: beendet einen Versuch, der weder öffnet noch fehlschlägt.
      const guard = setTimeout(() => {
        if (settled) return;
        settled = true;
        this.diag(
          `ws-waechter: kopf=${kopfStufe} variante=${suffix || 'nackt'} – weder offen noch Fehler nach ${Math.round(
            this.wsConnectTimeoutMs / 1000,
          )} s`,
          true,
        );
        try {
          this.ws?.close();
        } catch {
          /* ignorieren */
        }
        this.ws = null;
        this.wsFailStreak += 1;
        reject(
          new Error(
            `Zeitüberschreitung beim Verbindungsaufbau (${Math.round(this.wsConnectTimeoutMs / 1000)} s)`,
          ),
        );
      }, this.wsConnectTimeoutMs);

      /** Genau einmal auflösen/ablehnen und den Wächter entschärfen. */
      const settle = (fn: () => void) => {
        if (settled) return;
        settled = true;
        clearTimeout(guard);
        fn();
      };

      const variante = suffix;
      const open = async () => {
        try {
          // WebSocket in diesem Zyklus mehrfach gescheitert? Dann versucht die
          // App SignalR ueber HTTP (Long-Polling) – ABER nur, wenn der Server
          // das laut negotiate auch anbietet, und NUR als Ausweg: Danach
          // wird wsFailStreak zurueckgesetzt, damit das WebSocket wieder an die
          // Reihe kommt. Vorher blieb der Zaehler fuer immer >= 8 und die App
          // hing bis zum Prozessende in der Polling-Schleife (attempts=68, 404).
          // NEU 06.12.2026: Auch nach einer vollstaendig erfolglosen SSE-Matrix
          // darf Polling sofort ran. Es ist der einzige Transport, der den
          // Sticky-Keks senden DARF - iOS verbietet den Cookie-Kopf nur beim
          // WebSocket-Upgrade, nicht bei gewoehnlichen HTTP-Anfragen.
          if (this.wsFailStreak >= WS_QUICK_TRIES || this.sseFailStreak >= SSE_MAX_RUNDEN) {
            // ZUERST zuruecksetzen, und zwar UNBEDINGT: pollTransport() wirft
            // bei „alle Varianten 404" einen Fehler statt false zu liefern.
            // Stand der Zaehler dahinter, wurde er nie erreicht und die App
            // gab das WebSocket fuer den Rest der Laufzeit auf (Befund
            // Update 19: attempts=129, streak=12, kein einziger ws-Versuch).
            this.wsFailStreak = 0;
            const pollSinnvoll = this.pollErlaubt() && this.pollFailStreak < POLL_MAX_RUNDEN;
            if (pollSinnvoll) {
              let ok = false;
              try {
                ok = await this.pollTransport(gen);
              } catch (e: any) {
                this.diag(`poll-ausweg-ko: ${String(e?.message ?? e).slice(0, 90)}`, true);
              }
              if (ok) this.pollFailStreak = 0;
              else this.pollFailStreak += 1;
              this.diag(
                `poll-ausweg: ok=${ok ? 1 : 0} runde=${this.pollFailStreak}/${POLL_MAX_RUNDEN} – websocket kommt wieder dran`,
                true,
              );
              return settle(() => resolve(ok));
            }
            // Polling entweder nicht im Angebot oder schon zweimal erfolglos:
            // kein weiterer Aufruf, die Versuche gehoeren dem WebSocket.
            this.diag(
              `poll-uebersprungen: runden=${this.pollFailStreak} transports=[${this.serverTransports.join(
                '|',
              )}] – nur noch websocket`,
              true,
            );
          }
          const { token, cookie } = await this.negotiate();
          if (this.stopRequested) return settle(() => resolve(false));
          // SignalR-Regel: liefert negotiate ein accessToken, muss es beim
          // WebSocket als access_token mit – sonst gilt der Upgrade als anonym.
          let url = WS_URL + suffix + encodeURIComponent(token);
          if (this.accessToken) url += '&access_token=' + encodeURIComponent(this.accessToken);
          // React Native erlaubt hier einen dritten Parameter mit Headern –
          // die Standard-Typdefinition kennt ihn nicht, deshalb der Cast.
          const NativeWebSocket = (this.wsCtor ?? WebSocket) as unknown as new (
            url: string,
            protocols?: string | string[] | null,
            options?: { headers?: Record<string, string> },
          ) => WebSocket;
          // Kopfzeilen-STUFENWEISE: keine, nur Cookie, nur User-Agent, nur
          // Origin, alle drei. Befund Update 21: mit allen drei brach der
          // Upgrade sofort ab, ohne sie hing er – welche Stufe trägt, ist offen
          // und wird hier am Gerät entschieden, nicht am Schreibtisch.
          const stufe = WS_KOPF_STUFEN[this.wsHeaderVersuch % WS_KOPF_STUFEN.length];
          this.wsHeaderVersuch += 1;
          kopfStufe = stufe.name;
          const verfuegbar: Record<string, string> = {
            'User-Agent': USER_AGENT,
            Origin: ORIGIN,
            ...(cookie ? { Cookie: cookie } : {}),
          };
          const kopf: Record<string, string> = {};
          for (const feld of stufe.felder) {
            if (verfuegbar[feld]) kopf[feld] = verfuegbar[feld];
          }
          const ws =
            Object.keys(kopf).length > 0
              ? new NativeWebSocket(url, undefined, { headers: kopf })
              : new NativeWebSocket(url);
          this.ws = ws;
          this.diag(
            `ws-auf: kopf=${stufe.name}(${Object.keys(kopf).length}) variante=${
              variante || 'nackt'
            } tok=${token.length} acc=${this.accessToken.length} cookie=${
              cookie ? 1 : 0
            } url=${url.slice(0, 80)}`,
            true,
          );

          ws.onopen = () => {
            ws.send(JSON.stringify({ protocol: 'json', version: 1 }) + RECORD_SEPARATOR);
          };

          ws.onmessage = (event: any) => {
            const raw = String(event?.data ?? '');
            for (const chunk of raw.split(RECORD_SEPARATOR)) {
              const trimmed = chunk.trim();
              if (!trimmed) continue;
              let msg: any;
              try {
                msg = JSON.parse(trimmed);
              } catch {
                continue;
              }
              if (!handshakeDone && typeof msg?.type === 'number' && msg.type === 0) {
                handshakeDone = true;
                this.transport = 'ws';
                this.diag('live per websocket');
                // invocationId ist Pflicht, wenn der Server mit einem Snapshot
                // (type 3) antworten soll – ohne sie gilt es als fire-and-forget.
                ws.send(
                  JSON.stringify({
                    type: 1,
                    invocationId: '1',
                    target: 'Subscribe',
                    arguments: [this.subTopics()],
                  }) + RECORD_SEPARATOR,
                );
                this.setPartial({
                  connected: true,
                  connecting: false,
                  status: 'live',
                  detail: `${this.subTopics().length} Kanäle abonniert`,
                  connects: this.connects + 1,
                  startedAt: this.startedAt ?? Date.now(),
                });
                this.startPing();
                this.startWatchdog();
                settle(() => resolve(true));
                continue;
              }
              try {
                this.handleFrame(msg);
              } catch (e: any) {
                this.setPartial({ detail: String(e?.message ?? e).slice(0, 80) });
              }
            }
          };

          ws.onerror = (event: any) => {
            // Alles melden, was das Ereignis hergibt: React Native liefert hier
            // oft nur einen leeren Text, dann zaehlt wenigstens der Zustand.
            const teile: string[] = [];
            for (const feld of ['message', 'type', 'code', 'reason', 'detail']) {
              const wert = (event as any)?.[feld];
              if (wert !== undefined && wert !== null && String(wert) !== '') {
                teile.push(feld + '=' + String(wert).slice(0, 60));
              }
            }
            this.diag(
              `ws-ko: kopf=${kopfStufe} variante=${variante || 'nackt'} streak=${
                this.wsFailStreak + 1
              } ${teile.join(' ') || 'ereignis-leer'}`,
              true,
            );
            settle(() => {
              this.wsFailStreak += 1;
              reject(new Error(`WebSocket-Fehler ${event?.message ?? ''}`.trim()));
            });
          };

          ws.onclose = (event: any) => {
            const code = event?.code;
            const reason = String(event?.reason ?? '');
            // MERKEN, ob die Verbindung je offen war. Der Wächter schließt einen
            // hängenden Upgrade mit ws.close(); das feuert onclose, und ohne
            // diese Unterscheidung galt jeder Timeout als „Verbindung verloren"
            // und stieß eine neue Schleife an.
            const warOffen = this.connected;
            this.connected = false;
            this.connecting = false;
            if (this.pingTimer) clearInterval(this.pingTimer);
            if (!settled) {
              this.diag(
                `ws-zu: kopf=${kopfStufe} variante=${variante || 'nackt'} code=${
                  code ?? '?'
                } ${reason.slice(0, 40)}`,
                true,
              );
              settle(() => {
                this.wsFailStreak += 1;
                reject(new Error(`Geschlossen (code ${code ?? '?'}) ${reason}`.slice(0, 120)));
              });
            } else if (!this.stopRequested && warOffen) {
              this.setPartial({ status: 'verbinde', connecting: true, detail: 'Verbindung verloren' });
              // Datenfluss halten, während neu verbunden wird
              this.startBackup('warm');
              const gen = this.generation;
              setTimeout(() => {
                // Nur neu anfangen, wenn inzwischen niemand von Hand neu
                // verbunden hat – sonst liefen zwei Schleifen gleichzeitig.
                if (this.stopRequested || gen !== this.generation) return;
                void this.connectLoop(gen);
              }, 2000);
            }
          };
        } catch (e) {
          settle(() => reject(e));
        }
      };

      void open();
    });
  }

  private startPing(): void {
    if (this.pingTimer) clearInterval(this.pingTimer);
    // SignalR schließt die Verbindung, wenn der Client 30 s lang nichts
    // sendet – deshalb eigener Ping alle 15 s.
    this.pingTimer = setInterval(() => {
      try {
        if (this.ws && this.ws.readyState === WebSocket.OPEN) {
          this.ws.send(JSON.stringify({ type: 6 }) + RECORD_SEPARATOR);
        }
      } catch {
        /* ignorieren */
      }
    }, 15000);
  }

  private startWatchdog(): void {
    if (this.watchdogTimer) clearInterval(this.watchdogTimer);
    this.watchdogTimer = setInterval(() => {
      if (this.stopRequested || !this.connected) return;
      const silentMs = Date.now() - (this.lastMessageAt ?? Date.now());
      // iOS friert JS im Hintergrund ein – nach dem Aufwachen ist die
      // Verbindung oft tot, ohne dass onclose ausgelöst wurde.
      if (silentMs > 45000) {
        this.detail = 'keine Daten mehr – verbinde neu';
        this.startBackup('warm');
        if (this.transport === 'sse') {
          // Kein ws-Objekt: den Strom abreissen und neu verbinden.
          this.sseVerloren('keine Daten seit 45 s');
          return;
        }
        try {
          this.ws?.close();
        } catch {
          /* ignorieren */
        }
      }
    }, 10000);
  }

  /**
   * Ausweichroute über den Webspace-Spiegel (ki.dronepix.at/F1Pitwall).
   *
   * 'warm'    – die Direktverbindung wird gerade aufgebaut; das Backup
   *             überbrückt nur die Wartezeit (Daten in ~1 s statt in gar
   *             keinen) und tritt zurück, sobald der F1-Feed selbst liefert.
   *             Fehler/veraltete Stände werden still ignoriert.
   * 'primary' – die Direktverbindung ist gescheitert; das Backup ist die
   *             Datenquelle und meldet Probleme sichtbar.
   */
  private startBackup(mode: 'warm' | 'primary'): void {
    if (!this.fallbackUrl || this.stopRequested) return;
    this.backupMode = mode;
    if (mode === 'primary') this.mode = 'fallback';
    if (this.fallbackTimer) return;
    this.backupPollMs = backupPollMs(this.backupFailures);
    void this.pollBackup();
    this.fallbackTimer = setInterval(() => void this.pollBackup(), this.backupPollMs);
    this.emit();
  }

  /**
   * Ausweichroute an den aktuellen Zustand anpassen. Nötig, weil die Einstellung
   * „Backup über Webspace" erst aus dem Gerätespeicher gelesen wird, der Live-Tab
   * die Verbindung aber schon beim Öffnen startet – ohne das bliebe die
   * Ausweichroute aus, obwohl sie eingeschaltet ist.
   */
  syncBackupRoute(): void {
    if (this.stopRequested) return;
    if (!this.fallbackUrl) {
      if (this.backupMode !== 'aus') this.stopBackup();
      return;
    }
    if (this.backupMode === 'aus' && !this.hasData()) this.startBackup('warm');
  }

  /**
   * Eine Abfrage des Spiegels. Unterscheidet drei Fälle, die früher alle in
   * derselben kryptischen Meldung landeten:
   *  · Spiegel tot/Statusseite/HTTP-Fehler  → `mirrorDown`, Takt auf 30 s
   *  · Spiegel lebt, Daten zu alt/fremd     → Frischeprüfung (backupDecision)
   *  · Spiegel lebt, Daten brauchbar        → übernehmen
   */
  /** Kurzer, lesbarer Name einer Ausweichadresse für die Diagnose. */
  private kurzName(url: string): string {
    if (url.includes('/F1Pitwall')) return 'Pitwall-Spiegel';
    if (url.includes('radarf1.dronepix.at')) return 'PC-Relay';
    try {
      return new URL(url).host;
    } catch {
      return 'Spiegel';
    }
  }

  private async pollBackup(): Promise<void> {
    // Kandidaten der Reihe nach: zuerst der eingestellte Spiegel (reichere
    // Daten: beste Runde, Reifen), dann das Relay zum Windows-PC. Es gewinnt
    // seit 06.12.2026 der nachweislich FRISCHESTE Stand, nicht der erste
    // JSON-Fund (ein eingefrorener Spiegel verdeckte sonst das lebende Relay).
    // Die Ausweichroute ist EINE Einstellung: ist sie ausgeschaltet, bleibt
    // auch die zweite Adresse aus – der Anwender hat das Backup bewusst abgewaehlt
    // (29.11.2026) und die App soll aus eigener Kraft laufen.
    if (!this.fallbackUrl) return;
    const kandidaten = [this.fallbackUrl, this.fallbackUrl2].filter(
      (u): u is string => typeof u === 'string' && u.trim() !== '',
    );
    if (this.stopRequested || kandidaten.length === 0) return;
    const warm = this.backupMode === 'warm';
    const kopfzeilen = {
      Accept: 'application/json',
      'User-Agent': 'F1 Race Radar/1.0 (iOS; CFNetwork; Darwin)',
    };
    let snap: any = null;
    let benutzt = '';
    let besteGrund = '';
    const fehler: string[] = [];
    /**
     * Alle Funde werden gesammelt, der FRISCHESTE gewinnt – nicht der erste.
     * Grund (Geraetemessung 06.12.2026 waehrend Abu Dhabi, Bau 16): Der
     * Pitwall-Heimserver lieferte gueltiges JSON mit `stats.dataAgeSec: 0`, obwohl
     * seine Daten 78 Minuten alt waren (`feed.snapshotAt`, `authenticated:false`,
     * `hasPosition:false`). Weil der erste JSON-Fund gewann und die Schwelle
     * BACKUP_MAX_AGE_MS zwei Stunden betraegt, fiel das nicht auf – und das Relay
     * zum Windows-PC, das als einziges LEBTE (`connection.last_message_at` = jetzt,
     * Runde 12 -> 13 -> 14 in 50 s, 110397 Meldungen), wurde nie gefragt.
     * Eine Schwelle taugt hier nichts: Gesucht wird der nachweislich frischere Stand.
     */
    const funde: {
      url: string;
      stand: any;
      ageMs: number | null;
      fremd: boolean;
      reihe: number;
      grund: string;
    }[] = [];
    let reihe = 0;
    for (const url of kandidaten) {
      reihe += 1;
      let res: any;
      try {
        res = this.backupFetch
          ? await this.backupFetch(url, { headers: kopfzeilen }, warm ? 8000 : 12000)
          : await requestWithTimeout(url, { headers: kopfzeilen }, warm ? 8000 : 12000);
      } catch (e: any) {
        fehler.push(`${this.kurzName(url)} nicht erreichbar (${String(e?.message ?? e).slice(0, 40)})`);
        continue;
      }
      if (!res.ok) {
        fehler.push(`${this.kurzName(url)} antwortet mit HTTP ${res.status}`);
        continue;
      }
      let kandidat: any;
      try {
        kandidat = await res.json();
      } catch {
        // Der Webspace liefert eine HTML-Statusseite, wenn der Tunnel zum
        // Heimserver steht – das ist eine klare Ansage, kein JSON-Fehler.
        fehler.push(`${this.kurzName(url)} offline (liefert HTML statt JSON)`);
        continue;
      }
      const frisch = backupFreshness(kandidat);
      const fremd = !sessionPasst(frisch.meeting, this.expectedSessionName);
      funde.push({ url, stand: kandidat, ageMs: frisch.ageMs, fremd, reihe, grund: frisch.reason });
    }
    if (funde.length > 0) {
      // Reihung: passende Session zuerst, dann das kleinste Alter, dann die
      // eingestellte Kandidaten-Reihenfolge. Ein Stand OHNE Alter-Signal kommt
      // zuletzt – er ist nicht beweisbar frisch, soll aber als letzter Ausweg dienen.
      const sortiert = funde.slice().sort((x, y) => {
        if (x.fremd !== y.fremd) return x.fremd ? 1 : -1;
        const xv = x.ageMs == null ? Number.MAX_SAFE_INTEGER : x.ageMs;
        const yv = y.ageMs == null ? Number.MAX_SAFE_INTEGER : y.ageMs;
        if (xv !== yv) return xv - yv;
        return x.reihe - y.reihe;
      });
      const beste = sortiert[0];
      snap = beste.stand;
      benutzt = beste.url;
      besteGrund = beste.grund;
      for (const f of sortiert.slice(1)) {
        fehler.push(
          `${this.kurzName(f.url)} zurueckgestellt (${f.grund}${f.fremd ? ', fremde Session' : ''})`,
        );
      }
    }
    if (!snap || !benutzt) {
      this.noteBackupFailure(fehler[0] ?? 'Spiegel offline');
      this.diag(`backup-ko: ${fehler.join(' · ').slice(0, 90)}`, true);
      return;
    }
    if (benutzt !== this.fallbackUrl) {
      this.diag(`backup-ueber: ${this.kurzName(benutzt)} ${besteGrund}`.slice(0, 140), true);
    } else if (fehler.length > 0) {
      this.diag(`backup-wahl: ${this.kurzName(benutzt)} ${besteGrund} | ${fehler[0]}`.slice(0, 140), true);
    }
    this.backupFailures = 0;
    this.mirrorDown = false;
    if (this.backupDetail) {
      this.backupDetail = '';
      this.composeAndUpdate();
    }
    this.rescheduleBackup(backupPollMs(0));
    this.applyServerSnapshot(snap, this.backupMode);
    // Der Relay-Zweig legt den Stand in `serverSnapshot`, der Pitwall-Zweig in
    // `pitwallSnapshot`. Nur auf eines von beiden zu schauen, meldete mitten im
    // Rennen „nicht uebernommen", obwohl die Tabelle laengst gefuellt war
    // (Geraetemessung 06.12.2026 15:19, Bau 17).
    if (warm && !this.pitwallSnapshot && !this.serverSnapshot) {
      // Im Warmstart darf ein unbrauchbarer Spiegel den Status der laufenden
      // Direktverhandlung nicht überschreiben – nur Vormerkung.
      this.backupDetail = `Backup: ${backupFreshness(snap).reason} – nicht übernommen`;
      this.composeAndUpdate();
    }
  }

  private noteBackupFailure(text: string): void {
    this.backupFailures += 1;
    this.mirrorDown = this.backupFailures >= 2;
    this.rescheduleBackup(backupPollMs(this.backupFailures));
    if (this.backupDetail === text) return; // Meldung steht schon – nicht flackern
    this.backupDetail = text;
    this.composeAndUpdate();
  }

  /** Abfragetakt anpassen (3 s gesund / 30 s tot) ohne Doppel-Timer. */
  private rescheduleBackup(ms: number): void {
    if (!this.fallbackTimer || this.backupPollMs === ms) return;
    clearInterval(this.fallbackTimer);
    this.backupPollMs = ms;
    this.fallbackTimer = setInterval(() => void this.pollBackup(), ms);
  }

  /** Backup-Abfragen beenden und den gemerkten Stand verwerfen. */
  private stopBackup(): void {
    if (this.fallbackTimer) clearInterval(this.fallbackTimer);
    this.fallbackTimer = null;
    this.backupMode = 'aus';
    // Der Modus blieb auf 'fallback' stehen, obwohl der Anwender die
    // Ausweichroute abgeschaltet hatte – die App meldete dann „Backup",
    // ohne eines zu nutzen.
    this.mode = 'direct';
    this.backupDetail = '';
    this.pitwallSnapshot = null;
    this.serverSnapshot = null;
  }

  /**
   * Stand aus der Ausweichroute übernehmen – mit Frischeprüfung.
   * 'warm': der Direktfeed verhandelt noch, ein unbrauchbarer oder fremder Stand
   * wird still ignoriert. 'primary': Notbetrieb, Probleme werden angezeigt.
   */
  private applyServerSnapshot(
    snap: any,
    mode: BackupMode = 'primary',
    fresh = backupFreshness(snap),
  ): void {
    if (!isPlainObject(snap)) return;
    // Pitwall-Format erkennen (Backup vom Webspace): drivers/session/mode
    if ('drivers' in snap && 'session' in snap && 'mode' in snap) {
      const verdict = backupDecision({
        mode,
        directHasData: this.connected && this.messages > 0,
        httpOk: true,
        ageMs: fresh.ageMs,
        wrongSession: !sessionPasst(fresh.meeting, this.expectedSessionName),
      });
      if (verdict === 'ignorieren') return;
      if (verdict === 'unbrauchbar') {
        // Der Spiegel behält den Stand der letzten Session, wenn gerade nichts
        // läuft. Alte oder fremde Daten dürfen nicht als „live" erscheinen –
        // sonst sieht man während Katar den Las-Vegas-Stand.
        this.pitwallSnapshot = null;
        this.serverSnapshot = null;
        const expected = this.expectedSessionName ? ` – erwartet: ${this.expectedSessionName}` : '';
        this.setPartial({
          connected: false,
          connecting: false,
          status: 'fehler',
          blocked: false,
          detail: `Backup unbrauchbar: ${fresh.reason}${expected}`.slice(0, 140),
          mode: 'fallback',
          lastMessageAt: Number.isFinite(fresh.lastDataMs) ? fresh.lastDataMs : null,
        });
        return;
      }
      const warm = mode === 'warm';
      this.pitwallSnapshot = snap;
      this.serverSnapshot = null;
      this.setPartial({
        connected: true,
        connecting: false,
        status: warm ? 'fallback' : 'live',
        blocked: false,
        detail: warm
          ? 'Backup überbrückt den Verbindungsaufbau'
          : 'Backup: Pitwall-Zustand vom Webspace',
        mode: 'fallback',
        lastMessageAt: Date.now(),
      });
      return;
    }
    this.pitwallSnapshot = null;
    this.setPartial({
      connected: true,
      connecting: false,
      status: snap?.connection?.blocked
        ? 'blockiert'
        : mode === 'warm'
          ? 'fallback'
          : 'live',
      blocked: !!snap?.connection?.blocked,
      detail: snap?.connection?.detail ?? 'Fallback aktiv',
      mode: 'fallback',
      lastMessageAt: Date.now(),
    });
    this.serverSnapshot = snap;
  }

  /** Letzter Stand aus der Ausweichroute (falls aktiv) */
  private serverSnapshot: any = null;

  /**
   * Falls die Ausweichroute den fertigen Pitwall-Zustand liefert (Webspace-
   * Backup), liegt er hier – die Pitwall-Engine übernimmt ihn dann 1:1.
   */
  pitwallSnapshot: any = null;

  private apply(topic: string, payload: any): void {
    const name = String(topic);
    // GPS-/Telemetriethemen: F1 nennt sie `Position.z` / `CarData.z`, die
    // Pitwall-Engine erwartet sie als `PositionZ` / `CarDataZ` – und zwar
    // ENTPACKT. Beides wird hier bedient.
    const istZ =
      /\.z$/i.test(name) ||
      ['PositionZ', 'CarDataZ', 'Positionz', 'CarDataz'].includes(name);
    if (istZ) {
      // Aus `Position.z` wird `PositionZ` (Punkt weg, grosses Z)
      const ziel = name.endsWith('.z')
        ? name.slice(0, -2) + 'Z'
        : name.charAt(0).toUpperCase() + name.slice(1, -1) + 'Z';
      const before = this.topics[ziel];
      const text = payloadText(payload);
      if (text) {
        // F1-Regelfall: { Payload: base64(raw deflate) }
        const entpackt = entpackeZ(text);
        this.topics[ziel] = entpackt === null ? payload : deepMerge(before, entpackt);
        if (entpackt !== null && !this.zGesehen) {
          this.zGesehen = true;
          this.entitled = true; // lohnt sich: F1 liefert die Themen
          this.diag('z-entpackt: ' + ziel + ' – GPS/Telemetrie kommen an', true);
        }
      } else {
        this.topics[ziel] =
          isPlainObject(payload) || Array.isArray(payload) ? deepMerge(before, payload) : payload;
      }
      // Den rohen Namen nicht doppelt fuehren
      if (name !== ziel) delete this.topics[name];
      this.messages += 1;
      this.lastMessageAt = Date.now();
      this.noteDirectData(ziel);
      return;
    }
    const vor = this.topics[name];
    this.topics[name] =
      isPlainObject(payload) || Array.isArray(payload) ? deepMerge(vor, payload) : payload;
    this.messages += 1;
    this.lastMessageAt = Date.now();
    this.noteDirectData(name);
  }

  /**
   * Sobald der offizielle Feed inhaltlich liefert, übernimmt er wieder:
   * Backup-Abfragen aus, gemerkter Backup-Stand weg. Ohne diesen Schritt blieb
   * die App für den Rest der Session auf dem Spiegel sitzen, weil die Engine
   * einen einmal übernommenen Backup-Zustand nicht mehr von sich aus überschreibt.
   */
  private noteDirectData(topic: string): void {
    if (this.backupMode === 'aus' && !this.pitwallSnapshot && !this.serverSnapshot) return;
    if (!DIRECT_SWITCH_TOPICS.includes(topic)) return;
    this.stopBackup();
    this.mode = 'direct';
    this.directDetail = '';
    this.lastError = '';
    this.blocked = false;
    this.setPartial({
      connected: true,
      connecting: false,
      status: 'live',
      blocked: false,
      detail: 'Direkt verbunden – Backup beendet',
    });
  }

  private applyPayloadItems(items: any): number {
    let applied = 0;
    if (Array.isArray(items)) {
      if (items.length >= 2 && typeof items[0] === 'string' && !Array.isArray(items[1])) {
        this.apply(items[0], jsonMaybe(items[1]));
        return 1;
      }
      for (const entry of items) applied += this.applyPayloadItems(entry);
    } else if (isPlainObject(items)) {
      const topic = items.T || items.Topic || items.topic;
      if (topic) {
        this.apply(String(topic), jsonMaybe('M' in items ? items.M : items.Payload));
        applied += 1;
      }
    }
    return applied;
  }

  private handleFrame(msg: any): void {
    this.frames += 1;
    const kind = msg?.type;
    if (kind === 1) {
      const target = String(msg?.target ?? '').toLowerCase();
      const args = msg?.arguments;
      if (target === 'feed' && Array.isArray(args) && args.length > 0) {
        if (args.length >= 2 && typeof args[0] === 'string') this.apply(args[0], jsonMaybe(args[1]));
        else this.applyPayloadItems(args);
        this.emit();
        return;
      }
      if (this.applyPayloadItems(args)) {
        this.emit();
        return;
      }
      for (const item of msg?.items ?? []) {
        if (isPlainObject(item)) this.apply(String(item?.T ?? ''), jsonMaybe(item?.M));
      }
      this.emit();
    } else if (kind === 3) {
      if (msg?.error) {
        this.detail = `Server: ${String(msg.error).slice(0, 120)}`;
        // Abo-Themen bestellt, obwohl kein Abo besteht? Dann zurueck auf
        // anonym – der naechste Versuch bekommt wieder einen Snapshot.
        if (this.zVersuch || this.entitled) {
          this.entitled = false;
          this.zVersuch = false;
          this.diag('z-abgelehnt: ' + String(msg.error).slice(0, 60) + ' – bestelle anonym weiter', true);
        }
        this.emit();
        return;
      }
      const result = jsonMaybe(msg?.result);
      if (isPlainObject(result)) {
        for (const topic of Object.keys(result)) this.apply(topic, jsonMaybe(result[topic]));
      } else if (Array.isArray(result)) {
        this.applyPayloadItems(result);
      }
      this.emit();
    } else if (kind === 2) {
      this.applyPayloadItems(msg?.item);
      this.emit();
    } else if (kind === 7) {
      throw new Error(`Server hat geschlossen: ${msg?.error ?? 'ok'}`);
    }
  }

  private topic(name: string): any {
    return this.topics[name];
  }

  private drivers(): Record<string, any> {
    const data = this.topic('DriverList');
    if (isPlainObject(data)) return data;
    if (Array.isArray(data)) {
      const out: Record<string, any> = {};
      data.forEach((item, i) => {
        if (isPlainObject(item)) out[String(i)] = item;
      });
      return out;
    }
    return {};
  }

  private sectors(entry: Record<string, any>): SectorInfo[] {
    const out: SectorInfo[] = [];
    for (const index of [1, 2, 3]) {
      const sector = entry[`Sector${index}`] ?? {};
      out.push({
        index,
        value: sector?.Value ?? null,
        previousValue: sector?.PreviousValue ?? null,
        personalBest: !!sector?.PersonalBest,
        segments: sector?.Segments ?? {},
      });
    }
    return out;
  }

  /**
   * Reifensätze eines Fahrers – nur aus EINER Quelle, nie gemischt.
   * F1 liefert die Lineup-Liste komplett (kein Delta); gemischte Zustände aus
   * verschiedenen Aufrufen würden Geister-Stints erzeugen.
   */
  private stints(number: string): StintInfo[] {
    const candidates: any[][] = [];
    for (const source of ['TimingAppData', 'TimingData']) {
      const data: any = this.topic(source);
      const lines = isPlainObject(data) ? data.Lines : null;
      if (!isPlainObject(lines)) continue;
      const line = lines[String(number)];
      if (!isPlainObject(line)) continue;
      let block: any = line.Stints;
      if (isPlainObject(block)) block = block.Lineup;
      if (Array.isArray(block) && block.length > 0) candidates.push(block);
    }
    if (candidates.length === 0) return [];
    const stints = candidates.reduce((a, b) => (b.length > a.length ? b : a));
    return stints
      .filter(isPlainObject)
      .map((stint) => ({
        compound: stint.Compound ?? null,
        new: stint.New ?? null,
        tyresAge: stint.TyresAge ?? null,
        startLaps: stint.StartLaps ?? null,
        totalLaps: stint.TotalLaps ?? null,
        pitOut: stint.LapFlags === 'PitOut' || stint.StartLaps != null,
        lapFlags: stint.LapFlags ?? null,
      }));
  }

  /**
   * Aktueller Reifensatz: der Satz mit LapFlags=PitOut (Boxenausfahrt) ist
   * aktiv; fehlt das Flag, greift der zuletzt begonnene Satz.
   */
  private currentStint(number: string): StintInfo | null {
    const stints = this.stints(number);
    if (stints.length === 0) return null;
    const flagged = stints.filter((s) => s.lapFlags === 'PitOut');
    if (flagged.length > 0) return flagged[flagged.length - 1];
    return stints.reduce((best, s) => ((s.startLaps ?? 0) > (best.startLaps ?? 0) ? s : best));
  }

  private speedTraps(entry: Record<string, any>) {
    const speeds = entry.Speeds ?? {};
    return {
      i1: speeds?.I1?.Value ?? null,
      i2: speeds?.I2?.Value ?? null,
      st: speeds?.ST?.Value ?? null,
    };
  }

  private raceControl(limit = 25): RaceControlMessage[] {
    const data: any = this.topic('RaceControlMessages');
    const messages = isPlainObject(data) ? data.Messages : data;
    const items = isPlainObject(messages)
      ? Object.values(messages)
      : Array.isArray(messages)
        ? messages
        : [];
    const out: RaceControlMessage[] = [];
    for (const item of items) {
      if (!isPlainObject(item)) continue;
      out.push({
        time: item.Utc ?? null,
        category: item.Category ?? null,
        flag: item.Flag ?? null,
        scope: item.Scope ?? null,
        message: item.Message ?? null,
        driverNumber: String(item.RacingNumber ?? item.RelatedDriverNumber ?? ''),
        status: item.Status ?? null,
      });
    }
    out.sort((a, b) => String(b.time ?? '').localeCompare(String(a.time ?? '')));
    return out.slice(0, limit);
  }

  private teamRadio(limit = 12): TeamRadioMessage[] {
    const data: any = this.topic('TeamRadio');
    let messages = isPlainObject(data) ? data.Messages : data;
    if (isPlainObject(messages)) messages = Object.values(messages);
    if (!Array.isArray(messages)) return [];
    const out: TeamRadioMessage[] = [];
    for (const item of messages) {
      if (!isPlainObject(item)) continue;
      out.push({
        time: item.Utc ?? null,
        driverNumber: item.RacingNumber ?? null,
        recordingUrl: item.RecordingUrl ?? item.Path ?? null,
      });
    }
    out.sort((a, b) => String(b.time ?? '').localeCompare(String(a.time ?? '')));
    return out.slice(0, limit);
  }

  /** Kompakter, für die Oberfläche aufbereiteter Live-Zustand. */
  snapshot(): LiveSnapshot {
    if (this.mode === 'fallback' && isPlainObject(this.serverSnapshot)) {
      return normalizeServerSnapshot(this.serverSnapshot, this.status, this.detail);
    }
    // Pitwall-Spiegel vom eigenen Webspace: anderes Format (drivers/session/mode).
    // Nur wenn der Direktfeed selbst nichts liefert, sonst hätte der Vorrang.
    if (isPlainObject(this.pitwallSnapshot) && this.messages === 0) {
      return normalizePitwallSnapshot(this.pitwallSnapshot, this.status, this.detail);
    }

    const connection: LiveConnectionInfo = {
      connected: this.connected,
      connecting: this.connecting,
      status: this.status,
      detail: this.detail,
      blocked: this.blocked,
      lastMessageAt: this.lastMessageAt,
      messages: this.messages,
      frames: this.frames,
      connects: this.connects,
      startedAt: this.startedAt,
      topics: Object.keys(this.topics).filter((k) => {
        const v = this.topics[k];
        return v !== null && v !== undefined && !(Array.isArray(v) && v.length === 0);
      }),
      mode: this.mode,
    };

    const sessionInfo: any = this.topic('SessionInfo') ?? {};
    const meeting: any = sessionInfo?.Meeting ?? {};
    const sessionData: any = this.topic('SessionData') ?? {};
    const statusData: any = sessionData?.Status ?? {};
    const lapCount: any = this.topic('LapCount') ?? {};
    const clock: any = this.topic('ExtrapolatedClock') ?? {};
    const track: any = this.topic('TrackStatus') ?? {};
    const weather: any = this.topic('WeatherData') ?? {};
    const timing: any = this.topic('TimingData') ?? {};
    const stats: any = this.topic('TimingStats') ?? {};
    const drivers = this.drivers();

    const lines = isPlainObject(timing) ? timing.Lines : null;
    const statsLines = isPlainObject(stats) ? stats.Lines : null;

    const rows: LiveRow[] = [];
    if (isPlainObject(lines)) {
      for (const number of Object.keys(lines)) {
        const entry = lines[number];
        if (!isPlainObject(entry)) continue;
        const driver: any = drivers[String(number)] ?? {};
        const stat: any = isPlainObject(statsLines) ? statsLines[String(number)] ?? {} : {};
        const best: any = stat?.BestLapTime ?? {};
        rows.push({
          position: entry.Position ?? null,
          number: String(number),
          code: driver?.Tla ?? driver?.Line ?? '',
          name:
            [driver?.FirstName, driver?.LastName].filter(Boolean).join(' ') ||
            driver?.LastName ||
            String(number),
          team: driver?.TeamName ?? driver?.TeamColour ?? '',
          teamColour: driver?.TeamColour ?? '',
          country: driver?.CountryCode ?? '',
          gapToLeader: entry.GapToLeader ?? null,
          interval: isPlainObject(entry.IntervalToPositionAhead) ? entry.IntervalToPositionAhead : {},
          laps: entry.NumberOfLaps ?? null,
          lastLap: isPlainObject(entry.LastLapTime) ? entry.LastLapTime.Value ?? null : null,
          bestLap: isPlainObject(best) ? best.Value ?? null : null,
          sectors: this.sectors(entry),
          speeds: this.speedTraps(entry),
          inPit: !!entry.InPit,
          pitOut: !!entry.PitOut,
          retired: !!entry.Retired,
          stopped: !!entry.Stopped,
          knockedOut: !!entry.KnockedOut,
          bestLapValid: entry.BestLapTimeValid ?? null,
          tyre: this.currentStint(number),
        });
      }
    }

    // F1 liefert Positionen als TEXT ("1", "10", "22") – rein alphabetisch
    // sortiert ergibt das 1, 10, 11, … 2, 20, 21, 22, 3 … Deshalb numerisch.
    rows.sort((a, b) => {
      const ka = posKey(a.position);
      const kb = posKey(b.position);
      if (ka[0] !== kb[0]) return ka[0] - kb[0];
      return ka[1].localeCompare(kb[1]);
    });

    const countryField = meeting?.Country;
    return {
      connection,
      session: {
        type: sessionInfo?.SessionType ?? '',
        name: sessionInfo?.SessionName ?? '',
        country: isPlainObject(countryField) ? countryField.Name ?? countryField.Key ?? '' : String(countryField ?? ''),
        circuit: meeting?.OfficialName ?? meeting?.Name ?? '',
        status: statusData?.Status ?? sessionData?.SessionStatus ?? '',
        startDate: sessionInfo?.StartDate ?? null,
        endDate: sessionInfo?.EndDate ?? null,
      },
      lap: { current: lapCount?.CurrentLap ?? null, total: lapCount?.TotalLaps ?? null },
      clock: {
        utc: clock?.Utc ?? null,
        remaining: clock?.Remaining ?? null,
        extrapolating: !!clock?.Extrapolating,
      },
      trackStatus: isPlainObject(track) ? track.Status ?? null : (track as any) ?? null,
      weather: {
        airTemp: weather?.AirTemp ?? null,
        trackTemp: weather?.TrackTemp ?? null,
        humidity: weather?.Humidity ?? null,
        pressure: weather?.Pressure ?? null,
        windSpeed: weather?.WindSpeed ?? null,
        windDirection: weather?.WindDirection ?? null,
        rainfall: weather?.Rainfall ?? null,
      },
      rows,
      raceControl: this.raceControl(),
      teamRadio: this.teamRadio(),
    };
  }
}

/** Sortierschlüssel für Positionen: Zahl zuerst, Rest nach hinten. */
export function posKey(position: any): [number, string] {
  const raw = String(position ?? '').trim();
  const parsed = Number.parseInt(raw, 10);
  if (Number.isFinite(parsed) && /^-?\d+$/.test(raw)) return [parsed, ''];
  return [999, raw];
}

/**
 * Bringt die Antwort des eigenen Servers (/api/live) in dasselbe Format.
 * snake_case -> camelCase, damit die Oberfläche nur eine Variante kennt.
 */
/** Aus Sekunden eine kurze Anzeige wie "1:23:45" oder "45s" machen. */
function fmtRestSeconds(wert: any): string | null {
  const sek = Number(wert);
  if (!Number.isFinite(sek)) return null;
  const vorzeichen = sek < 0 ? '-' : '';
  const rest = Math.abs(Math.floor(sek));
  const h = Math.floor(rest / 3600);
  const m = Math.floor((rest % 3600) / 60);
  const sec = rest % 60;
  if (h > 0) return `${vorzeichen}${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
  if (m > 0) return `${vorzeichen}${m}:${String(sec).padStart(2, '0')}`;
  return `${vorzeichen}${sec}s`;
}

/**
 * Übersetzt den Pitwall-Stand des eigenen Webspace-Spiegels
 * (ki.dronepix.at/F1Pitwall/api/state) in das Tabellenformat der App.
 *
 * Der Spiegel liefert ein eigenes Format: `drivers` als LISTE mit Kurzfeldern
 * (num/tla/pos/gap/last/best/sectors/speeds/tyre), dazu session, weather und
 * raceControl. Ohne diese Übersetzung blieb die Live-Tabelle im Ausweichbetrieb
 * leer, obwohl der Stand angenommen und als „live" angezeigt wurde.
 */
function normalizePitwallSnapshot(snap: any, status: LiveStatus, detail: string): LiveSnapshot {
  const feld = (v: any): string | null => {
    if (v === null || v === undefined) return null;
    const t = String(v).trim();
    // Der Spiegel nutzt den Gedankenstrich als Platzhalter für „keine Zeit"
    return t === '' || t === '—' || t === '-' ? null : t;
  };
  const zahl = (v: any): number | null => {
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  };
  const fahrer = Array.isArray(snap?.drivers) ? snap.drivers : [];
  const rows: LiveRow[] = fahrer.filter(isPlainObject).map((d: any) => {
    const reifen = isPlainObject(d?.tyre) ? d.tyre : null;
    const sektoren = Array.isArray(d?.sectors) ? d.sectors : [];
    const tempo = isPlainObject(d?.speeds) ? d.speeds : {};
    const zustand = String(d?.status ?? '').toUpperCase();
    return {
      position: d?.pos ?? null,
      number: String(d?.num ?? ''),
      code: String(d?.tla ?? ''),
      name: String(d?.fullName ?? d?.name ?? d?.num ?? ''),
      team: String(d?.team ?? ''),
      // Der Spiegel liefert "#00d7b6", die App erwartet "00d7b6"
      teamColour: String(d?.color ?? '').replace('#', ''),
      country: '',
      gapToLeader: feld(d?.gap),
      interval: { Value: feld(d?.interval) },
      laps: zahl(d?.laps),
      lastLap: feld(d?.last),
      bestLap: feld(d?.best),
      sectors: [1, 2, 3].map((index) => {
        const sektor = sektoren[index - 1];
        const mini = Array.isArray(sektor?.mini) ? sektor.mini : [];
        const segments: Record<string, any> = {};
        mini.forEach((wert: any, stelle: number) => {
          segments[String(stelle + 1)] = wert;
        });
        return {
          index,
          value: feld(sektor?.v),
          previousValue: null,
          personalBest: String(sektor?.cls ?? '') === 'purple',
          segments,
        };
      }),
      speeds: { i1: feld(tempo?.I1), i2: feld(tempo?.I2), st: feld(tempo?.ST) },
      inPit: !!d?.inPit || zustand === 'PIT',
      pitOut: zustand === 'PIT OUT',
      retired: zustand === 'RETIRED' || zustand === 'OUT',
      stopped: zustand === 'STOPPED',
      knockedOut: zustand === 'KO',
      bestLapValid: d?.bestCls ? String(d.bestCls) !== 'invalid' : null,
      tyre: reifen
        ? {
            compound: reifen?.compound ?? null,
            new: reifen?.new ?? null,
            tyresAge: zahl(reifen?.age),
            startLaps: null,
            totalLaps: null,
            pitOut: false,
            lapFlags: null,
          }
        : null,
    };
  });
  rows.sort((a, b) => (zahl(a.position) ?? 999) - (zahl(b.position) ?? 999));

  const sitzung = isPlainObject(snap?.session) ? snap.session : {};
  const wetter = isPlainObject(snap?.weather) ? snap.weather : {};
  const meldungen = Array.isArray(snap?.raceControl) ? snap.raceControl : [];
  const funk = Array.isArray(snap?.radio) ? snap.radio : [];
  const uhr = isPlainObject(snap?.feed) ? snap.feed : {};

  const connection: LiveConnectionInfo = {
    connected: true,
    connecting: false,
    status,
    detail,
    blocked: false,
    lastMessageAt: Date.parse(String(uhr?.lastData ?? '').replace(' ', 'T') + 'Z') || null,
    messages: 0,
    frames: 0,
    connects: 0,
    startedAt: null,
    topics: [],
    mode: 'fallback',
    attempts: 0,
    transport: '',
  } as LiveConnectionInfo;

  return {
    connection,
    session: {
      type: String(sitzung?.type ?? ''),
      name: String(sitzung?.name ?? ''),
      country: String(sitzung?.meeting ?? ''),
      circuit: String(sitzung?.circuit ?? ''),
      status: String(sitzung?.statusDE ?? sitzung?.status ?? ''),
      startDate: sitzung?.startDate ?? null,
      endDate: null,
    },
    lap: { current: null, total: null },
    clock: {
      utc: null,
      remaining: fmtRestSeconds(sitzung?.clockRemaining),
      extrapolating: false,
    },
    trackStatus: isPlainObject(sitzung?.trackStatus)
      ? String(sitzung.trackStatus?.code ?? '')
      : null,
    weather: {
      airTemp: wetter?.air ?? null,
      trackTemp: wetter?.track ?? null,
      humidity: wetter?.humidity ?? null,
      pressure: wetter?.pressure ?? null,
      windSpeed: wetter?.windSpeed ?? null,
      windDirection: wetter?.windDir ?? null,
      rainfall: wetter?.rainfall ?? null,
    },
    rows,
    raceControl: meldungen.filter(isPlainObject).map((m: any) => ({
      time: m?.utc ?? m?.local ?? null,
      category: m?.cat ?? null,
      flag: m?.flag ?? null,
      scope: m?.sector ? `Sektor ${m.sector}` : null,
      message: m?.msg ?? null,
      driverNumber: m?.num ? String(m.num) : '',
      status: m?.cls ?? null,
    })),
    teamRadio: funk.filter(isPlainObject).map((r: any) => ({
      time: r?.utc ?? r?.time ?? null,
      driverNumber: r?.num != null ? String(r.num) : null,
      recordingUrl: r?.url ?? null,
    })),
  };
}

function normalizeServerSnapshot(snap: any, status: LiveStatus, detail: string): LiveSnapshot {
  const conn = snap?.connection ?? {};
  const rows: LiveRow[] = Array.isArray(snap?.rows)
    ? snap.rows.map((r: any) => ({
        position: r.position ?? null,
        number: String(r.number ?? ''),
        code: r.code ?? '',
        name: r.name ?? String(r.number ?? ''),
        team: r.team ?? '',
        teamColour: r.team_colour ?? '',
        country: r.country ?? '',
        gapToLeader: r.gap_to_leader ?? null,
        interval: r.interval ?? {},
        laps: r.laps ?? null,
        lastLap: r.last_lap ?? null,
        bestLap: r.best_lap ?? null,
        sectors: Array.isArray(r.sectors)
          ? r.sectors.map((s: any, i: number) => ({
              index: s.index ?? i + 1,
              value: s.value ?? null,
              previousValue: s.previous_value ?? null,
              personalBest: !!s.personal_best,
              segments: s.segments ?? {},
            }))
          : [],
        speeds: { i1: r.speeds?.i1 ?? null, i2: r.speeds?.i2 ?? null, st: r.speeds?.st ?? null },
        inPit: !!r.in_pit,
        pitOut: !!r.pit_out,
        retired: !!r.retired,
        stopped: !!r.stopped,
        knockedOut: !!r.knocked_out,
        bestLapValid: r.best_lap_valid ?? null,
        tyre: r.tyre
          ? {
              compound: r.tyre.compound ?? null,
              new: r.tyre.new ?? null,
              tyresAge: r.tyre.tyres_age ?? null,
              startLaps: r.tyre.start_laps ?? null,
              totalLaps: r.tyre.total_laps ?? null,
              pitOut: !!r.tyre.pit_out,
              lapFlags: r.tyre.lap_flags ?? null,
            }
          : null,
      }))
    : [];
  rows.sort((a, b) => {
    const ka = posKey(a.position);
    const kb = posKey(b.position);
    if (ka[0] !== kb[0]) return ka[0] - kb[0];
    return ka[1].localeCompare(kb[1]);
  });

  return {
    connection: {
      connected: !!conn.connected,
      connecting: !!conn.connecting,
      status,
      detail: detail || conn.detail || '',
      blocked: !!conn.blocked,
      lastMessageAt: conn.last_message_at ? Date.parse(conn.last_message_at) : null,
      messages: conn.messages ?? 0,
      frames: conn.frames ?? 0,
      connects: conn.connects ?? 0,
      startedAt: conn.started_at ? Date.parse(conn.started_at) : null,
      topics: conn.topics ?? [],
      mode: 'fallback',
    },
    session: {
      type: snap?.session?.type ?? '',
      name: snap?.session?.name ?? '',
      country: snap?.session?.country ?? '',
      circuit: snap?.session?.circuit ?? '',
      status: snap?.session?.status ?? '',
      startDate: snap?.session?.start_date ?? null,
      endDate: snap?.session?.end_date ?? null,
    },
    lap: { current: snap?.lap?.current ?? null, total: snap?.lap?.total ?? null },
    clock: {
      utc: snap?.clock?.utc ?? null,
      remaining: snap?.clock?.remaining ?? null,
      extrapolating: false,
    },
    trackStatus: snap?.track_status ?? null,
    weather: {
      airTemp: snap?.weather?.air_temp ?? null,
      trackTemp: snap?.weather?.track_temp ?? null,
      humidity: snap?.weather?.humidity ?? null,
      pressure: snap?.weather?.pressure ?? null,
      windSpeed: snap?.weather?.wind_speed ?? null,
      windDirection: snap?.weather?.wind_direction ?? null,
      rainfall: snap?.weather?.rainfall ?? null,
    },
    rows,
    raceControl: Array.isArray(snap?.race_control)
      ? snap.race_control.map((m: any) => ({
          time: m.time ?? null,
          category: m.category ?? null,
          flag: m.flag ?? null,
          scope: m.scope ?? null,
          message: m.message ?? null,
          driverNumber: String(m.driver_number ?? ''),
          status: m.status ?? null,
        }))
      : [],
    teamRadio: Array.isArray(snap?.team_radio)
      ? snap.team_radio.map((m: any) => ({
          time: m.time ?? null,
          driverNumber: m.driver_number ?? null,
          recordingUrl: m.recording_url ?? null,
        }))
      : [],
  };
}

export const liveClient = new LiveTimingClient();
