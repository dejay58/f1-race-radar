/**
 * Pitwall-Engine: baut aus den rohen F1-Feed-Kanälen (SignalR-Topics) exakt
 * jenen Zustand, den die Web-Pitwall anzeigt – inklusive Mini-Sektoren,
 * Speedtraps, Stints, Flaggen-Zeitlinie, Wetterverlauf, Streckenkarte und
 * Telemetrie. Läuft vollständig am iPhone (autark); als Backup kann der
 * fertige Zustand vom Webspace übernommen werden.
 */

import { inflate } from 'pako';

import {
  lapGap,
  lapSec,
  parseClock,
  statusCls,
} from './format';
import { viennaOffsetMs } from '../time';
import {
  EMPTY_STATE,
  type PCar,
  type PDriver,
  type PFeed,
  type PFlagPhase,
  type PRaceControl,
  type PRadio,
  type PSector,
  type PSession,
  type PStint,
  type PTelemetry,
  type PitwallState,
} from './types';

const RADIO_BASE = 'https://livetiming.formula1.com';

/** CarData-Kanäle (Community-bekannte Belegung des offiziellen Feeds). */
const CAR_CHANNELS = { rpm: 0, speed: 3, gear: 4, throttle: 5, brake: 6, drs: 45, drsAlt: 44 };

function isObj(v: any): v is Record<string, any> {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

function num(v: any): number | null {
  if (v == null || v === '') return null;
  const n = typeof v === 'number' ? v : parseFloat(String(v));
  return Number.isFinite(n) ? n : null;
}

function round1(v: any): number {
  const n = num(v);
  return n == null ? 0 : Math.round(n * 10) / 10;
}

/* ---------------- Base64 + zlib (PositionZ / CarDataZ) ---------------- */

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const B64IDX: Record<string, number> = {};
for (let i = 0; i < B64.length; i++) B64IDX[B64[i]] = i;

/**
 * Fahrer-Datensatz aus einem fremden Snapshot (Demo-Aufzeichnung, Webspace-
 * Backup) in die volle Form bringen. Diese Quellen sind unvollständig – z. B.
 * fehlt einzelnen Fahrern `bestSpeeds` oder `stints`. Ohne Normalisierung
 * greift die UI ins Leere und die App stürzt ab (Passierte beim Demo-Modus).
 */
export function normalizeDriver(d: any): PDriver {
  const o = isObj(d) ? d : {};
  const record = (v: any): Record<string, string> => {
    const out: Record<string, string> = {};
    if (isObj(v)) {
      for (const k of Object.keys(v)) {
        if (v[k] != null && v[k] !== '') out[k] = String(v[k]);
      }
    }
    return out;
  };
  const sectors: PSector[] = Array.isArray(o.sectors)
    ? o.sectors.map((s: any) => ({
        v: isObj(s) && s.v != null ? String(s.v) : null,
        cls: String(isObj(s) ? s.cls ?? '' : ''),
        mini: Array.isArray(s?.mini) ? s.mini.map((m: any) => Number(m) || 0) : [],
      }))
    : [];
  const stints: PStint[] = Array.isArray(o.stints)
    ? o.stints.map((s: any, i: number) => ({
        n: num(isObj(s) ? s.n : null) ?? i + 1,
        compound: String(isObj(s) ? s.compound ?? '' : ''),
        age: num(isObj(s) ? s.age : null) ?? 0,
      }))
    : [];
  const t = isObj(o.tyre) ? o.tyre : null;
  return {
    num: num(o.num) ?? 0,
    tla: String(o.tla ?? ''),
    name: String(o.name ?? o.tla ?? ''),
    fullName: String(o.fullName ?? o.name ?? o.tla ?? ''),
    headshot: String(o.headshot ?? ''),
    team: String(o.team ?? ''),
    color: String(o.color ?? ''),
    pos: num(o.pos),
    grid: num(o.grid),
    gap: String(o.gap ?? ''),
    interval: String(o.interval ?? ''),
    last: String(o.last ?? ''),
    lastCls: String(o.lastCls ?? ''),
    best: String(o.best ?? ''),
    bestCls: String(o.bestCls ?? ''),
    fastest: !!o.fastest,
    sectors,
    speeds: record(o.speeds),
    bestSpeeds: record(o.bestSpeeds),
    tyre: t
      ? { compound: String(t.compound ?? ''), age: num(t.age) ?? 0, neu: !!(t.neu ?? t.new) }
      : null,
    stints,
    status: String(o.status ?? ''),
    inPit: !!o.inPit,
    penalty: String(o.penalty ?? ''),
    telemetry: isObj(o.telemetry) ? (o.telemetry as PTelemetry) : null,
  };
}

/** Wetter-Datensatz aus einem Snapshot absichern (Zahlen, Asphalt ggf. null). */
export function normalizeWeather(w: any): PitwallState['weather'] {
  if (!isObj(w)) return null;
  const n = (v: any, fallback = 0): number => {
    const x = typeof v === 'number' ? v : parseFloat(String(v ?? ''));
    return Number.isFinite(x) ? x : fallback;
  };
  const track = w.track == null || w.track === '' || !Number.isFinite(parseFloat(String(w.track)))
    ? null
    : Math.round(parseFloat(String(w.track)) * 10) / 10;
  return {
    air: Math.round(n(w.air) * 10) / 10,
    track,
    humidity: Math.round(n(w.humidity)),
    pressure: Math.round(n(w.pressure)),
    rainfall: n(w.rainfall),
    windSpeed: Math.round(n(w.windSpeed) * 10) / 10,
    windDir: Math.round(n(w.windDir)),
    source: w.source === 'meteo' ? 'meteo' : 'f1',
  };
}

export function base64ToBytes(input: string): Uint8Array {
  const clean = input.replace(/[^A-Za-z0-9+/=]/g, '');
  const out: number[] = [];
  let buffer = 0;
  let bits = 0;
  for (let i = 0; i < clean.length; i++) {
    const c = clean[i];
    if (c === '=') break;
    buffer = (buffer << 6) | (B64IDX[c] ?? 0);
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out.push((buffer >> bits) & 0xff);
    }
  }
  return Uint8Array.from(out);
}

function utf8Decode(bytes: Uint8Array): string {
  let s = '';
  let i = 0;
  while (i < bytes.length) {
    const b = bytes[i];
    if (b < 0x80) {
      s += String.fromCharCode(b);
      i += 1;
    } else if (b < 0xe0) {
      s += String.fromCharCode(((b & 0x1f) << 6) | (bytes[i + 1] & 0x3f));
      i += 2;
    } else if (b < 0xf0) {
      s += String.fromCharCode(((b & 0x0f) << 12) | ((bytes[i + 1] & 0x3f) << 6) | (bytes[i + 2] & 0x3f));
      i += 3;
    } else {
      const cp = ((b & 0x07) << 18) | ((bytes[i + 1] & 0x3f) << 12) | ((bytes[i + 2] & 0x3f) << 6) | (bytes[i + 3] & 0x3f);
      i += 4;
      const v = cp - 0x10000;
      s += String.fromCharCode(0xd800 + (v >> 10), 0xdc00 + (v & 0x3ff));
    }
  }
  return s;
}

function inflateJson(raw: any): any {
  if (typeof raw !== 'string' || raw.length < 8) return null;
  try {
    return JSON.parse(utf8Decode(inflate(base64ToBytes(raw))));
  } catch {
    return null;
  }
}

/* ---------------- deutsche Beschriftungen (wie Web) ---------------- */

/**
 * Codes des Streckenzustands, wie F1 sie im Thema TrackStatus sendet.
 *
 * Belegt durch drei voneinander unabhängige Quellen (Sportradar F1 Event
 * Reference: 5 = RED_FLAG, 6 = VIRTUAL_SAFETY_CAR, 7 = VIRTUAL_SAFETY_CAR_END;
 * Fast-F1-Doku; matteocelani/f1-telemetry).
 *
 * BIS 29.11.2026 FALSCH zugeordnet waren 5 und 7: Die App las Code 5 als
 * „virtuelles Safety Car" und Code 7 als „Rot". Damit kam bei einem echten VSC
 * der Safety-Car-Ton samt Anzeige „SAFETY CAR RÜCKT IN DIE BOX", bei echtem Rot
 * der VSC-Ton – der Einspruch aus dem Katar-Rennen.
 */
const TRACK_STATUS_DE: Record<string, { label: string; cls: string }> = {
  '1': { label: 'GRÜN — STRECKE FREI', cls: 'green' },
  '2': { label: 'GELB — GEFAHR NEBEN DER STRECKE', cls: 'yellow' },
  '3': { label: 'GELB — GEFAHR AUF DER STRECKE', cls: 'yellow' },
  '4': { label: 'SAFETY CAR AUF DER STRECKE', cls: 'sc' },
  '5': { label: 'ROT — SESSION UNTERBROCHEN', cls: 'red' },
  '6': { label: 'VIRTUELLES SAFETY CAR', cls: 'vsc' },
  '7': { label: 'VIRTUELLES SAFETY CAR — WIRD AUFGEHOBEN', cls: 'ending' },
};

const STATUS_DE: Record<string, string> = {
  Inactive: '',
  Scheduled: 'GEPLANT',
  Active: 'LÄUFT',
  Started: 'LÄUFT',
  Running: 'LÄUFT',
  Formation: 'FORMATIONSRUNDE',
  Ends: 'ENDET',
  Finished: 'IM ZIEL',
  Finalised: 'FINALISIERT',
  Paused: 'PAUSIERT',
  Aborted: 'ABGEBROCHEN',
  Cancelled: 'ABGESAGT',
};

/** UTC-Zeitstempel der Rennleitung -> Wiener Uhrzeit HH:MM:SS. */
function viennaHMS(utcIso: string): string {
  // F1 liefert UTC ohne Endung – explizit als UTC markieren, sonst
  // interpretiert das Gerät den Wert als eigene Zeitzone.
  const iso = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(utcIso) ? `${utcIso}Z` : utcIso;
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return utcIso.slice(0, 8);
  const t = new Date(ms + viennaOffsetMs(ms));
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(t.getUTCHours())}:${pad(t.getUTCMinutes())}:${pad(t.getUTCSeconds())}`;
}

function rcCls(flag: string, category: string): string {  const f = String(flag ?? '').toUpperCase();
  if (f.includes('RED')) return 'red';
  if (f.includes('SC') && f.includes('V')) return 'vsc';
  if (f === 'SC' || f.includes('SAFETY')) return 'sc';
  if (f.includes('YELLOW')) return 'yellow';
  const c = String(category ?? '').toUpperCase();
  if (c.includes('SAFETY')) return 'sc';
  if (c.includes('FLAG') && c.includes('YELLOW')) return 'yellow';
  return '';
}

/* ---------------- Engine ---------------- */

export interface ConnMeta {
  connected: boolean;
  status: string;
  mode: 'direct' | 'fallback';
  lastMessageAt: number | null;
  detail: string;
  error: string;
}

export class PitwallEngine {
  private current: PitwallState = JSON.parse(JSON.stringify(EMPTY_STATE));
  private listeners = new Set<(s: PitwallState) => void>();
  private bestSpeeds: Record<string, Record<string, number>> = {};
  private lastWeatherAt = 0;
  private flagCls = '';
  private flagFrom = 0;
  private lastTrailPoint: [number, number] | null = null;
  private lastZRaw: Record<string, string> = {};
  private telemetry: Record<string, PTelemetry> = {};
  /**
   * Warteschlange der anstehenden Flaggen-Töne. Eine Schlange statt eines
   * einzelnen Werts, weil zwei Wechsel im selben Datenpaket sonst einen Ton
   * kosten würden – z. B. „VSC → VSC wird aufgehoben → grün".
   */
  private pendingFlagSounds: string[] = [];
  private backupState: PitwallState | null = null;

  subscribe(fn: (s: PitwallState) => void): () => void {
    this.listeners.add(fn);
    fn(this.current);
    return () => this.listeners.delete(fn);
  }

  state(): PitwallState {
    return this.current;
  }

  /**
   * Flaggen-Ton-Anfrage: liefert je Aufruf GENAU EINEN anstehenden Ton und
   * nimmt ihn aus der Schlange. Leer ergibt null.
   */
  consumeFlagSound(): string | null {
    const s = this.pendingFlagSounds.shift();
    return s === undefined ? null : s;
  }

  private emit(): void {
    for (const l of Array.from(this.listeners)) {
      try {
        l(this.current);
      } catch {
        /* UI-Fehler ignorieren */
      }
    }
  }

  /** Fertigen Zustand übernehmen (Demo-Aufzeichnung oder Webspace-Backup). */
  ingestSnapshot(json: any, mode: 'demo' | 'backup'): void {
    if (!isObj(json)) return;
    const base: PitwallState = JSON.parse(JSON.stringify(EMPTY_STATE));
    const s = json.session ?? {};
    base.mode = mode;
    base.now = json.now ?? new Date().toISOString();
    base.session = {
      meeting: s.meeting ?? '',
      circuit: s.circuit ?? '',
      type: s.type ?? '',
      name: s.name ?? '',
      startDate: s.startDate ?? '',
      status: s.status ?? '',
      statusDE: s.statusDE ?? '',
      trackStatus: s.trackStatus ?? base.session.trackStatus,
      flag: s.flag ?? base.session.flag,
      clockRemaining: s.clockRemaining ?? null,
      lap: s.lap ?? base.session.lap,
      qualiPart: s.qualiPart ?? null,
    };
    base.drivers = Array.isArray(json.drivers) ? json.drivers.map(normalizeDriver) : [];
    base.weather = normalizeWeather(json.weather);
    base.weatherHist = Array.isArray(json.weatherHist)
      ? json.weatherHist
          .filter((h: any) => isObj(h))
          .map((h: any) => {
            const f = (v: any): number => {
              const x = typeof v === 'number' ? v : parseFloat(String(v ?? ''));
              return Number.isFinite(x) ? x : 0;
            };
            return { t: f(h.t), air: f(h.air), track: f(h.track), wind: f(h.wind) };
          })
      : [];
    base.raceControl = Array.isArray(json.raceControl) ? json.raceControl : [];
    base.radio = Array.isArray(json.radio) ? json.radio : [];
    base.cars = Array.isArray(json.cars) ? json.cars : [];
    base.trail = Array.isArray(json.trail) ? json.trail : [];
    base.flagTimeline = Array.isArray(json.flagTimeline) ? json.flagTimeline : [];
    if (isObj(json.schedule)) base.schedule = { ...base.schedule, ...json.schedule };
    base.feed = {
      connected: mode === 'demo' ? true : !!json.feed?.connected,
      state: json.feed?.state ?? (mode === 'demo' ? 'Demo-Daten' : 'Backup (Webspace)'),
      lastData: json.feed?.lastData ?? null,
      hasPosition: !!json.feed?.hasPosition || base.cars.length > 0,
      hasTelemetry: !!json.feed?.hasTelemetry,
      authenticated: !!json.feed?.authenticated,
      error: json.feed?.error ?? '',
    };
    // U29 (05.12.2026) – HIER LAG DER TON-BEFUND DES AUFTRAGGEBERS.
    // `pendingFlagSounds` wurde ausschließlich im Direkt-Weg gefüllt (siehe
    // `sync()`, „TON BEI JEDER ÄNDERUNG"). Dieser Backup-/Demo-Zweig setzte
    // `current` einfach neu, ohne je einen Wechsel zu erkennen. Da das Gerät
    // mangels Direktverbindung durchgehend im Backup läuft, kam NIE ein Ton
    // und NIE eine Mitteilung – bei zwei Rot-Phasen (15:31, 15:35:42–15:38:00)
    // und einer Gelb-Phase (15:33:17–15:34:23) während Q2 am 05.12.2026.
    // Gemessen: 0 Flaggen-Beacons im Diagnose-Ring bei 300 Paketen.
    const neuKlasse = String(base.session.flag?.cls || base.session.trackStatus?.cls || 'idle');
    if (neuKlasse !== this.flagCls && neuKlasse !== 'idle') this.pendingFlagSounds.push(neuKlasse);
    // Zeitstempel nur bei einem echten Wechsel setzen, sonst läuft jede
    // Backup-Abfrage (3-s-Takt) als neuer Wechsel durch und die Zeitlinie
    // wuerde mit Scheinphasen volllaufen.
    if (neuKlasse !== this.flagCls) {
      this.flagCls = neuKlasse;
      this.flagFrom = Math.floor(Date.now() / 1000);
    }
    this.backupState = base;
    this.current = base;
    this.emit();
  }

  /** Backup-Zustand wieder entfernen (zurück zum Live-Strom). */
  clearSnapshot(): void {
    this.backupState = null;
  }

  /** Aus den rohen SignalR-Topics den Pitwall-Zustand bauen. */
  sync(topics: Record<string, any>, conn: ConnMeta): void {
    if (this.backupState) return; // Backup/Demo hat Vorrang, bis es gelöscht wird
    const now = Date.now();
    const st: PitwallState = JSON.parse(JSON.stringify(EMPTY_STATE));
    st.now = new Date(now).toISOString();

    /* --- Session --- */
    const info: any = topics.SessionInfo ?? {};
    const meeting: any = info.Meeting ?? {};
    const sessData: any = topics.SessionData ?? {};
    const rawStatus = String(sessData?.Status?.Status ?? sessData?.SessionStatus ?? info.SessionStatus ?? '');
    const sessionName = String(info.SessionName ?? sessData?.SessionName ?? '');
    const circuitName = String(meeting.OfficialName ?? meeting.Name ?? '');
    const meetingName = String(meeting.Name ?? circuitName);
    const lapCount: any = topics.LapCount ?? {};
    const clock: any = topics.ExtrapolatedClock ?? {};
    const track: any = topics.TrackStatus ?? {};
    const trackCode = String(isObj(track) ? track.Status ?? '' : track ?? '');

    const rcMessages = this.raceControlRaw(topics);
    const chequered =
      ['Finished', 'Finalised', 'Ends', 'Chequered'].includes(rawStatus) ||
      rcMessages.some((m) => String(m.flag).toUpperCase().includes('CHEQUER'));

    const tsInfo = TRACK_STATUS_DE[trackCode] ?? { label: '', cls: 'idle' };
    const flag = chequered
      ? { label: 'ZIELANKUNFT — CHEQUERED FLAG', cls: 'chequered', active: true }
      : trackCode
        ? { label: tsInfo.label || '–', cls: tsInfo.cls, active: trackCode !== '1' }
        : { label: '–', cls: 'idle', active: false };

    // Flaggen-Zeitlinie weiterschreiben
    const phases: PFlagPhase[] = this.current.flagTimeline.filter((p) => p.cls !== flag.cls || p.to === 0);
    if (flag.cls !== this.flagCls) {
      if (this.flagCls && this.flagCls !== 'idle' && this.flagFrom) {
        const last = phases.find((p) => p.cls === this.flagCls && p.to === 0);
        if (last) last.to = Math.floor(now / 1000);
      }
      // Nur Warnphasen kommen in die Zeitlinie – Grün wäre Rauschen.
      if (['yellow', 'sc', 'vsc', 'red'].includes(flag.cls)) {
        phases.push({ cls: flag.cls, from: Math.floor(now / 1000), to: 0 });
      }
      // TON BEI JEDER ÄNDERUNG (Anwenderwunsch 29.11.2026: „Ich will Warnton
      // bei jeder Änderung"). Vorher gab es ausschließlich für die vier
      // Warnklassen ein Signal, also weder bei der Rückkehr auf Grün noch beim
      // Aufheben eines VSC. 'idle' bedeutet „kein Zustand gemeldet" und bleibt
      // stumm, sonst tönt es beim ersten Datenpaket ohne TrackStatus.
      if (flag.cls !== 'idle') this.pendingFlagSounds.push(flag.cls);
      this.flagCls = flag.cls;
      this.flagFrom = Math.floor(now / 1000);
    }
    const openPhase = phases.find((p) => p.to === 0);
    if (openPhase) openPhase.to = 0;

    const qualiMatch = /Q([123])/.exec(sessionName);
    const session: PSession = {
      meeting: meetingName,
      circuit: circuitName,
      type: String(info.SessionType ?? ''),
      name: sessionName,
      startDate: String(info.StartDate ?? ''),
      status: rawStatus,
      statusDE: STATUS_DE[rawStatus] ?? '',
      trackStatus: { code: trackCode, label: tsInfo.label, cls: tsInfo.cls },
      flag,
      clockRemaining: parseClock(clock.Remaining),
      lap: { current: num(lapCount.CurrentLap), total: num(lapCount.TotalLaps) },
      qualiPart: qualiMatch ? Number(qualiMatch[1]) : null,
    };
    st.session = session;

    /* --- Fahrer-Stammdaten --- */
    const driverList: any = topics.DriverList ?? {};
    const driversMeta: Record<string, any> = isObj(driverList) ? driverList : {};

    /* --- Timing --- */
    const timing: any = topics.TimingData ?? {};
    const lines: any = isObj(timing) ? timing.Lines : null;
    const appData: any = topics.TimingAppData ?? {};
    const appLines: any = isObj(appData) ? appData.Lines : null;

    const drivers: PDriver[] = [];
    if (isObj(lines)) {
      for (const number of Object.keys(lines)) {
        const e = lines[number];
        if (!isObj(e)) continue;
        const meta = driversMeta[number] ?? {};
        const app = isObj(appLines) ? appLines[number] ?? {} : {};
        const colorRaw = String(meta.TeamColor ?? meta.TeamColour ?? '');
        const color = /^#?[0-9a-fA-F]{6}$/.test(colorRaw) ? `#${colorRaw.replace('#', '')}` : '#8b92ad';

        const stints = this.stints(app);
        const tyre = stints.length
          ? { compound: stints[stints.length - 1].compound, age: stints[stints.length - 1].age, neu: false }
          : null;
        // aktueller Reifensatz = letzter Stint; Alter aus dessen Runden
        const cur = this.currentTyre(app);
        if (cur) tyre && Object.assign(tyre, cur);

        const speedsRaw: any = e.Speeds ?? {};
        const speeds: Record<string, string> = {};
        for (const k of ['FL', 'I1', 'I2', 'ST']) {
          const v = speedsRaw?.[k]?.Value;
          if (v != null && v !== '') speeds[k] = String(v);
        }
        // Session-Bestwerte je Falle mitführen
        const bs = this.bestSpeeds[number] ?? (this.bestSpeeds[number] = {});
        for (const k of Object.keys(speeds)) {
          const n = parseInt(speeds[k], 10);
          if (Number.isFinite(n) && n > (bs[k] ?? 0)) bs[k] = n;
        }
        const bestSpeeds: Record<string, string> = {};
        for (const k of Object.keys(bs)) bestSpeeds[k] = String(bs[k]);

        const lastStatus = e?.LastLapTime?.Status;
        const bestStatus = e?.BestLapTime?.Status;
        drivers.push({
          num: Number(number),
          tla: String(meta.Tla ?? meta.Line ?? ''),
          name: String([meta.FirstName, meta.LastName].filter(Boolean).join(' ') || meta.LastName || number),
          fullName: String(meta.FirstName && meta.LastName ? `${meta.FirstName} ${meta.LastName}` : meta.LastName ?? ''),
          headshot: String(meta.HeadshotUrl ?? meta.Headshot ?? ''),
          team: String(meta.TeamName ?? ''),
          color,
          pos: num(e.Position),
          grid: num(app.GridPos ?? app.Grid),
          gap: lapGap(e.GapToLeader),
          interval: lapGap(e?.IntervalToPositionAhead?.Value),
          last: String(e?.LastLapTime?.Value ?? ''),
          lastCls: statusCls(lastStatus),
          best: String(e?.BestLapTime?.Value ?? ''),
          bestCls: statusCls(bestStatus),
          fastest: false,
          sectors: this.sectors(e),
          speeds,
          bestSpeeds,
          tyre,
          stints,
          status: '',
          inPit: !!e.InPit,
          penalty: String(e?.Flavour ?? meta.Penalty ?? ''),
          telemetry: this.telemetry[number] ?? null,
        });
      }
    }

    // Schnellste Runde des Feldes -> ★ + purple
    let fastestNum: number | null = null;
    let fastestT: number | null = null;
    for (const d of drivers) {
      const t = lapSec(d.best);
      if (t != null && (fastestT == null || t < fastestT)) {
        fastestT = t;
        fastestNum = d.num;
      }
    }
    for (const d of drivers) {
      if (d.num === fastestNum && d.best) {
        d.fastest = true;
        d.bestCls = 'purple';
      } else if (d.bestCls === 'purple') {
        d.bestCls = '';
      }
    }

    // Status-Badges wie Web
    const raceDone = chequered;
    for (const d of drivers) {
      const e = isObj(lines) ? lines[String(d.num)] ?? {} : {};
      if (e.Retired) d.status = 'DNF';
      else if (e.Stopped) d.status = 'STOP';
      else if (e.InPit) d.status = 'PIT';
      else if (e.PitOut) d.status = 'PIT-OUT';
      else if (e.KnockedOut) d.status = 'OUT';
      else if (raceDone) d.status = 'Finished';
      else d.status = '';
    }

    drivers.sort((a, b) => (a.pos ?? 999) - (b.pos ?? 999));
    st.drivers = drivers;

    /* --- Wetter + Verlauf --- */
    const w: any = topics.WeatherData ?? {};
    if (w && (w.AirTemp != null || w.TrackTemp != null)) {
      st.weather = {
        air: round1(w.AirTemp),
        track: round1(w.TrackTemp),
        humidity: round1(w.Humidity),
        pressure: Math.round(num(w.Pressure) ?? 0),
        rainfall: Math.round(num(w.Rainfall) ?? 0),
        windSpeed: round1(w.WindSpeed),
        windDir: Math.round(num(w.WindDirection) ?? 0),
      };
      if (now - this.lastWeatherAt > 20000 && st.weather.track != null) {
        this.lastWeatherAt = now;
        const hist = this.current.weatherHist.slice();
        hist.push({
          t: Math.floor(now / 1000),
          air: st.weather.air,
          track: st.weather.track,
          wind: st.weather.windSpeed,
        });
        st.weatherHist = hist.slice(-240);
      } else {
        st.weatherHist = this.current.weatherHist;
      }
    } else {
      st.weatherHist = this.current.weatherHist;
    }
    st.flagTimeline = phases.map((p) => ({ ...p }));

    /* --- Race Control --- */
    st.raceControl = rcMessages.slice(0, 40);

    /* --- Team-Funk --- */
    const radioRaw: any = topics.TeamRadio ?? {};
    let radioList: any = isObj(radioRaw) ? radioRaw.Catches ?? radioRaw.Messages : radioRaw;
    if (isObj(radioList)) radioList = Object.values(radioList);
    const radio: PRadio[] = [];
    if (Array.isArray(radioList)) {
      for (const r of radioList) {
        if (!isObj(r)) continue;
        const path = String(r.Path ?? r.RecordingUrl ?? '');
        if (!path) continue;
        const url = path.startsWith('http') ? path : `${RADIO_BASE}${path.startsWith('/') ? '' : '/'}${path}`;
        const n = Number(r.RacingNumber ?? 0);
        radio.push({
          time: String(r.Utc ?? ''),
          url,
          tla: String(driversMeta[String(n)]?.Tla ?? `#${n}`),
          num: n,
        });
      }
      radio.sort((a, b) => b.time.localeCompare(a.time));
    }
    st.radio = radio.slice(0, 60);

    /* --- Positionen & Karte (PositionZ, zlib-komprimiert) --- */
    const posRaw = topics.PositionZ;
    if (typeof posRaw === 'string' && posRaw !== this.lastZRaw.PositionZ) {
      this.lastZRaw.PositionZ = posRaw;
      const data = inflateJson(posRaw);
      const list = Array.isArray(data?.Position) ? data.Position : [];
      const cars: PCar[] = [];
      for (const p of list) {
        if (!isObj(p)) continue;
        const n = Number(p.RacingNumber ?? 0);
        const x = num(p.X);
        const y = num(p.Y);
        if (x == null || y == null) continue;
        const meta = driversMeta[String(n)] ?? {};
        const cRaw = String(meta.TeamColor ?? '');
        cars.push({ n, x, y, color: /^#?[0-9a-fA-F]{6}$/.test(cRaw) ? `#${cRaw.replace('#', '')}` : '#8b92ad' });
      }
      st.cars = cars;
      // Streckenpfad aus der Bewegung des Führenden mithalten
      const leader = cars[0];
      if (leader) {
        const trail = this.current.trail.slice();
        const last = this.lastTrailPoint;
        const dx = last ? leader.x - last[0] : 999;
        const dy = last ? leader.y - last[1] : 999;
        if (!last || dx * dx + dy * dy > 25) {
          trail.push([Math.round(leader.x * 10) / 10, Math.round(leader.y * 10) / 10]);
          this.lastTrailPoint = [leader.x, leader.y];
          st.trail = trail.slice(-2500);
        } else {
          st.trail = trail;
        }
      } else {
        st.trail = this.current.trail;
      }
    } else {
      st.cars = this.current.cars;
      st.trail = this.current.trail;
    }

    /* --- Telemetrie (CarDataZ) --- */
    const carRaw = topics.CarDataZ;
    if (typeof carRaw === 'string' && carRaw !== this.lastZRaw.CarDataZ) {
      this.lastZRaw.CarDataZ = carRaw;
      const data = inflateJson(carRaw);
      const entries = Array.isArray(data?.Entries) ? data.Entries : Array.isArray(data?.Cars) ? data.Cars : [];
      for (const entry of entries) {
        if (!isObj(entry)) continue;
        const n = String(entry.RacingNumber ?? entry.Car ?? '');
        const channels: any = entry.Data ?? entry.Channels ?? {};
        const lastOf = (ch: number): number | null => {
          const arr = channels[String(ch)];
          if (Array.isArray(arr) && arr.length) {
            const v = arr[arr.length - 1];
            return Array.isArray(v) ? num(v[1]) : num(v);
          }
          return null;
        };
        const drs = lastOf(CAR_CHANNELS.drs) ?? lastOf(CAR_CHANNELS.drsAlt);
        const speed = lastOf(CAR_CHANNELS.speed);
        if (speed == null && drs == null) continue;
        this.telemetry[n] = {
          speed: Math.round(speed ?? 0),
          throttle: Math.round(lastOf(CAR_CHANNELS.throttle) ?? 0),
          brake: Math.round(lastOf(CAR_CHANNELS.brake) ?? 0),
          gear: String(lastOf(CAR_CHANNELS.gear) ?? '–'),
          rpm: Math.round(lastOf(CAR_CHANNELS.rpm) ?? 0),
          drs: Math.round(drs ?? 0),
          drsOn: (drs ?? 0) >= 12,
        };
      }
      for (const d of st.drivers) d.telemetry = this.telemetry[String(d.num)] ?? null;
    } else {
      for (const d of st.drivers) d.telemetry = this.telemetry[String(d.num)] ?? null;
    }

    /* --- Modus & Feed-Status --- */
    const hasData = drivers.length > 0;
    let mode: PitwallState['mode'] = 'idle';
    if (conn.status === 'fehler' || conn.status === 'blockiert') mode = 'error';
    else if (conn.connected && hasData) mode = conn.mode === 'fallback' ? 'backup' : 'live';
    else if (conn.connected) mode = 'idle';
    st.mode = mode;

    const feed: PFeed = {
      connected: conn.connected,
      state: conn.connected
        ? mode === 'live'
          ? 'verbunden'
          : 'verbunden (wartet auf Session)'
        : conn.detail || conn.status,
      lastData: conn.lastMessageAt ? new Date(conn.lastMessageAt).toISOString() : null,
      hasPosition: st.cars.length > 0,
      hasTelemetry: Object.keys(this.telemetry).length > 0,
      authenticated: false,
      error: conn.error,
    };
    st.feed = feed;
    st.stats = { version: '1.0' };

    this.current = st;
    this.emit();
  }

  /* ---------------- Hilfsableitungen ---------------- */

  private sectors(entry: Record<string, any>): PSector[] {
    const out: PSector[] = [];
    for (const i of [1, 2, 3]) {
      const s: any = entry[`Sector${i}`] ?? {};
      const segments: any = s.Segments ?? s.Statuses ?? {};
      let mini: number[] = [];
      if (Array.isArray(segments)) {
        mini = segments.map((seg: any) => Number(isObj(seg) ? seg.Status ?? 0 : seg));
      } else if (isObj(segments)) {
        mini = Object.keys(segments)
          .sort((a, b) => Number(a) - Number(b))
          .map((k) => Number(isObj(segments[k]) ? segments[k].Status ?? 0 : segments[k]));
      }
      out.push({
        v: s.Value != null ? String(s.Value) : null,
        cls: statusCls(s.Status ?? s.SectorStatus),
        mini,
      });
    }
    return out;
  }

  private stints(app: Record<string, any>): PStint[] {
    let block: any = app.Stints;
    if (isObj(block)) block = block.Lineup;
    if (!Array.isArray(block)) return [];
    return block
      .filter(isObj)
      .map((s: any, i: number) => ({
        n: i + 1,
        compound: String(s.Compound ?? '').toUpperCase(),
        age: Math.round(num(s.TotalLapCount ?? s.LapCount ?? s.TyresAge) ?? 0),
      }));
  }

  private currentTyre(app: Record<string, any>): { compound: string; age: number; neu: boolean } | null {
    let block: any = app.Stints;
    if (isObj(block)) block = block.Lineup;
    if (!Array.isArray(block) || !block.length) return null;
    const flagged = block.filter((s: any) => isObj(s) && s.LapFlags === 'PitOut');
    const cur = flagged.length ? flagged[flagged.length - 1] : block[block.length - 1];
    if (!isObj(cur)) return null;
    return {
      compound: String(cur.Compound ?? '').toUpperCase(),
      age: Math.round(num(cur.TotalLapCount ?? cur.LapCount ?? cur.TyresAge) ?? 0),
      neu: !!cur.New,
    };
  }

  private raceControlRaw(topics: Record<string, any>): PRaceControl[] {
    const data: any = topics.RaceControlMessages ?? {};
    let messages: any = isObj(data) ? data.Messages : data;
    if (isObj(messages)) messages = Object.values(messages);
    if (!Array.isArray(messages)) return [];
    const out: PRaceControl[] = [];
    for (const m of messages) {
      if (!isObj(m)) continue;
      const utc = String(m.Utc ?? '');
      out.push({
        utc,
        local: viennaHMS(utc),
        lap: num(m.Lap),
        sector: num(m.Sector),
        num: num(m.RacingNumber ?? m.RelatedDriverNumber),
        flag: String(m.Flag ?? ''),
        cls: rcCls(m.Flag, m.Category),
        cat: String(m.Category ?? ''),
        msg: String(m.Message ?? ''),
      });
    }
    out.sort((a, b) => b.utc.localeCompare(a.utc));
    return out;
  }
}

export const pitwallEngine = new PitwallEngine();
