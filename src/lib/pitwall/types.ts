/**
 * Zustandsmodell der Pitwall – Feld für Feld identisch zum JSON der
 * Web-Version (ki.dronepix.at/F1Pitwall/api/state), damit die App dieselben
 * Details und Möglichkeiten bietet.
 */

export interface PSector {
  v: string | null;
  cls: string;
  mini: number[];
}

export interface PStint {
  n: number;
  compound: string;
  age: number;
}

export interface PTelemetry {
  speed: number;
  throttle: number;
  brake: number;
  gear: string;
  rpm: number;
  drs: number;
  drsOn: boolean;
}

export interface PDriver {
  num: number;
  tla: string;
  name: string;
  fullName: string;
  headshot: string;
  team: string;
  color: string;
  pos: number | null;
  grid: number | null;
  gap: string;
  interval: string;
  last: string;
  lastCls: string;
  best: string;
  bestCls: string;
  fastest: boolean;
  sectors: PSector[];
  speeds: Record<string, string>;
  bestSpeeds: Record<string, string>;
  tyre: { compound: string; age: number; neu: boolean } | null;
  stints: PStint[];
  status: string;
  inPit: boolean;
  penalty: string;
  telemetry: PTelemetry | null;
}

export interface PWeather {
  air: number;
  /** Asphalttemperatur – Open-Meteo liefert keine, dann null */
  track: number | null;
  humidity: number;
  pressure: number;
  rainfall: number;
  windSpeed: number;
  windDir: number;
  /** 'f1' = offizielle Streckensensoren, 'meteo' = Open-Meteo-Fallback */
  source?: 'f1' | 'meteo';
}

export interface PRaceControl {
  utc: string;
  local: string;
  lap: number | null;
  sector: number | null;
  num: number | null;
  flag: string;
  cls: string;
  cat: string;
  msg: string;
}

export interface PRadio {
  time: string;
  url: string;
  tla: string;
  num: number;
}

export interface PCar {
  n: number;
  x: number;
  y: number;
  color: string;
}

export interface PFlagPhase {
  cls: string;
  from: number;
  to: number;
}

export interface PScheduleEntry {
  kind: string;
  raceName: string;
  circuit: string;
  utc: string;
}

export interface PStanding {
  position: number | string;
  name: string;
  /** Drei-Buchstaben-Kürzel (wie die Web-Pitwall) – fehlt bei Teams */
  code?: string;
  points: string;
}

export interface PSchedule {
  fetchedAt: string;
  next: PScheduleEntry | null;
  weekend: PScheduleEntry[];
  wm: PStanding[];
  wmTeams: PStanding[];
  wmFetched: string;
  error: string;
}

export interface PSession {
  meeting: string;
  circuit: string;
  type: string;
  name: string;
  startDate: string;
  status: string;
  statusDE: string;
  trackStatus: { code: string; label: string; cls: string };
  flag: { label: string; cls: string; active: boolean };
  clockRemaining: number | null;
  lap: { current: number | null; total: number | null };
  qualiPart: number | null;
}

export interface PFeed {
  connected: boolean;
  state: string;
  lastData: string | null;
  hasPosition: boolean;
  hasTelemetry: boolean;
  authenticated: boolean;
  error: string;
}

export type PitwallMode = 'live' | 'demo' | 'idle' | 'error' | 'backup';

export interface PitwallState {
  mode: PitwallMode;
  now: string;
  session: PSession;
  drivers: PDriver[];
  weather: PWeather | null;
  weatherHist: Array<{ t: number; air: number; track: number; wind: number }>;
  raceControl: PRaceControl[];
  radio: PRadio[];
  cars: PCar[];
  trail: Array<[number, number]>;
  flagTimeline: PFlagPhase[];
  schedule: PSchedule;
  feed: PFeed;
  stats: { version: string };
}

export const EMPTY_STATE: PitwallState = {
  mode: 'idle',
  now: '',
  session: {
    meeting: '',
    circuit: '',
    type: '',
    name: '',
    startDate: '',
    status: '',
    statusDE: '',
    trackStatus: { code: '', label: '', cls: 'idle' },
    flag: { label: '–', cls: 'idle', active: false },
    clockRemaining: null,
    lap: { current: null, total: null },
    qualiPart: null,
  },
  drivers: [],
  weather: null,
  weatherHist: [],
  raceControl: [],
  radio: [],
  cars: [],
  trail: [],
  flagTimeline: [],
  schedule: { fetchedAt: '', next: null, weekend: [], wm: [], wmTeams: [], wmFetched: '', error: '' },
  feed: { connected: false, state: '', lastData: null, hasPosition: false, hasTelemetry: false, authenticated: false, error: '' },
  stats: { version: '1.0' },
};
