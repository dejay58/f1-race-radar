/**
 * Layout-Logik der Pitwall – Hochformat bleibt exakt wie bisher, Querformat
 * nutzt die Breite: mehr Spalten auf einmal, größere Schrift, Kacheln
 * nebeneinander. Zusätzlich „Timing groß" (Fokus) in beiden Ausrichtungen.
 *
 * Bewusst reine Funktionen ohne React-Native-Importe, damit sie in
 * test/logik-test.js direkt prüfbar sind.
 */

export type Orientation = 'portrait' | 'landscape';

/** Spalten der Timing-Tabelle (speed = Geschwindigkeitsfallen, nur bei viel Breite). */
export type ColKey =
  | 'pos'
  | 'num'
  | 'drv'
  | 'gap'
  | 'int'
  | 'last'
  | 'best'
  | 'sec'
  | 'mini'
  | 'tyre'
  | 'status'
  | 'speed';

export const SPEED_TRAPS: string[] = ['FL', 'I1', 'I2', 'ST'];

export interface TowerMetrics {
  orientation: Orientation;
  /** true = „Timing groß": Kacheln ausgeblendet, Tabelle so groß wie möglich */
  focus: boolean;
  columns: Record<ColKey, number>;
  rowHeight: number;
  font: { th: number; pos: number; cell: number; tla: number; team: number; tyre: number; gain: number };
  /** Geschwindigkeitsfallen als eigene Spalten (nur wenn sehr viel Breite da ist) */
  showSpeeds: boolean;
  /** Farblegende unter dem Titel (im Querformat ausgeblendet, spart Höhe) */
  showLegend: boolean;
  /** Titelzeile der Tabelle (im Fokus-Modus ausgeblendet -> mehr Fahrerzeilen) */
  showHead: boolean;
  /** Teamname unter dem Fahrer-Kürzel */
  showTeam: boolean;
  /** Anzahl Mini-Sektoren-Balken pro Zeile */
  miniBars: number;
  /** Größe des Mini-Sektoren-Balkens */
  miniBar: { w: number; h: number };
  /** Durchmesser des Reifen-Punkts */
  tyreDot: number;
  /** Summe aller Spaltenbreiten für `sectors` Sektoren */
  width: number;
  /** passt ohne horizontales Wischen in die verfügbare Breite */
  fits: boolean;
}

/** Spaltenbreiten Hochformat = Stand vor der Querformat-Erweiterung (keine Änderung!). */
const PORTRAIT: Record<ColKey, number> = {
  pos: 40,
  num: 30,
  drv: 118,
  gap: 62,
  int: 62,
  last: 76,
  best: 76,
  sec: 58,
  mini: 40,
  tyre: 46,
  status: 66,
  speed: 52,
};

/** Spaltenbreiten Querformat: breiter, damit Zeiten nicht gedrängt stehen. */
const LANDSCAPE: Record<ColKey, number> = {
  pos: 44,
  num: 32,
  drv: 126,
  gap: 70,
  int: 70,
  last: 84,
  best: 84,
  sec: 62,
  mini: 48,
  tyre: 54,
  status: 64,
  speed: 56,
};

const FONT_PORTRAIT = { th: 10, pos: 13, cell: 11.5, tla: 12, team: 9.5, tyre: 11, gain: 8.5 };
const FONT_LANDSCAPE = { th: 11, pos: 15, cell: 13.5, tla: 14, team: 10.5, tyre: 12, gain: 9.5 };

/** Aufschlag für „Timing groß" */
const FOCUS_SCALE = 1.22;
const FOCUS_ROW_PORTRAIT = 52;
const ROW_PORTRAIT = 40;
const ROW_LANDSCAPE = 46;

/** Ab dieser verfügbaren Breite (iPad quer) kommen die Speedtrap-Spalten dazu. */
export const SPEED_MIN_WIDTH = 1100;

/** Spalten, die beim Anpassen flexibel sind (Textspalten); Rest bleibt fix. */
const FLEX: ColKey[] = ['drv', 'gap', 'int', 'last', 'best', 'sec'];
const MIN_SCALE = 0.78;
const MAX_SCALE = 1.3;

/**
 * Hoch- oder Querformat? Fast quadratische Flächen (z. B. geteilte Ansicht)
 * zählen als Hochformat – dort bringt die Breite nichts.
 */
export function orientationOf(width: number, height: number): Orientation {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return 'portrait';
  return width > height * 1.02 ? 'landscape' : 'portrait';
}

/** Breite, die dem Inhalt nach Abzug des Seitenrands bleibt. */
export function contentWidth(windowWidth: number, padding: number): number {
  const p = Number.isFinite(padding) && padding >= 0 ? padding : 0;
  return Math.max(0, Math.round((Number.isFinite(windowWidth) ? windowWidth : 0) - p * 2));
}

/** Summe der Spaltenbreiten für `sectors` Sektoren. */
export function towerWidth(columns: Record<ColKey, number>, sectors: number, showSpeeds: boolean): number {
  const s = Math.max(0, Math.round(Number.isFinite(sectors) ? sectors : 3));
  const base =
    columns.pos +
    columns.num +
    columns.drv +
    columns.gap +
    columns.int +
    columns.last +
    columns.best +
    columns.sec * s +
    columns.mini +
    columns.tyre +
    columns.status;
  return Math.round(base + (showSpeeds ? columns.speed * SPEED_TRAPS.length : 0));
}

function scaleColumns(base: Record<ColKey, number>, factor: number): Record<ColKey, number> {
  const out = { ...base };
  for (const k of FLEX) out[k] = Math.round(base[k] * factor);
  return out;
}

function scaleFonts(base: typeof FONT_PORTRAIT, factor: number): TowerMetrics['font'] {
  const r = (n: number) => Math.round(n * factor * 10) / 10;
  return { th: r(base.th), pos: r(base.pos), cell: r(base.cell), tla: r(base.tla), team: r(base.team), tyre: r(base.tyre), gain: r(base.gain) };
}

/**
 * Metriken für die Timing-Tabelle.
 *
 * Hochformat ohne Fokus liefert bewusst 1:1 die bisherigen Werte (Spaltenbreiten,
 * Zeilenhöhe 40, Schriften) – damit sich am gewohnten Bild nichts ändert.
 * Querformat und Fokus skalieren die Textspalten so, dass die Tabelle möglichst
 * ohne horizontales Wischen auskommt (Grenzen: 0,78× bis 1,3×).
 */
export function towerMetrics(
  orientation: Orientation,
  opts: { availWidth?: number; focus?: boolean; sectors?: number } = {},
): TowerMetrics {
  const focus = !!opts.focus;
  const sectors = Number.isFinite(opts.sectors as number) ? Math.max(0, Math.round(opts.sectors as number)) : 3;
  const base = orientation === 'landscape' ? LANDSCAPE : PORTRAIT;
  const fontBase = orientation === 'landscape' ? FONT_LANDSCAPE : FONT_PORTRAIT;
  const rowHeight = orientation === 'landscape' ? ROW_LANDSCAPE : focus ? FOCUS_ROW_PORTRAIT : ROW_PORTRAIT;

  // Hochformat ohne Fokus: exakt der bisherige Stand, keine Anpassung.
  if (orientation === 'portrait' && !focus) {
    const columns = { ...base };
    return {
      orientation,
      focus: false,
      columns,
      rowHeight: ROW_PORTRAIT,
      font: { ...fontBase },
      showSpeeds: false,
      showLegend: true,
      showTeam: true,
      showHead: true,
      miniBars: 10,
      miniBar: { w: 3.5, h: 13 },
      tyreDot: 16,
      width: towerWidth(columns, sectors, false),
      fits: false,
    };
  }

  const avail = Number.isFinite(opts.availWidth as number) ? Math.max(0, Math.round(opts.availWidth as number)) : 0;

  // Aufgeblasen wird nur im Hochformat. Im Querformat hat die Breite Vorrang:
  // die Tabelle soll ohne horizontales Wischen passen und keine Zeit in der
  // Spalte klemmen. „Timing groß" heißt dort: Titel/Legende/Kacheln weg,
  // dafür mehr Fahrerzeilen auf dem kurzen Bildschirm.
  const focusFactor = focus && orientation === 'portrait' ? FOCUS_SCALE : 1;

  // Speedtrap-Spalten nur bei sehr viel Breite (iPad quer).
  const wantSpeeds = avail >= SPEED_MIN_WIDTH;
  const start = scaleColumns(base, focusFactor);
  if (wantSpeeds) start.speed = base.speed;

  const fixed =
    start.pos + start.num + start.mini + start.tyre + start.status + (wantSpeeds ? start.speed * SPEED_TRAPS.length : 0);
  const flexSum = start.drv + start.gap + start.int + start.last + start.best + start.sec * sectors;

  let fit = 1;
  if (avail > 0 && flexSum > 0) {
    fit = (avail - fixed) / flexSum;
    if (fit > MAX_SCALE) fit = MAX_SCALE;
    if (fit < MIN_SCALE) fit = MIN_SCALE;
  }
  const columns = scaleColumns(start, fit);
  const showSpeeds = wantSpeeds && avail > 0 && fixed + flexSum * fit <= avail;
  const width = towerWidth(columns, sectors, showSpeeds);

  return {
    orientation,
    focus,
    columns,
    rowHeight,
    font: scaleFonts(fontBase, focusFactor),
    showSpeeds,
    showLegend: orientation === 'portrait' && !focus,
    showTeam: true,
    showHead: !focus,
    miniBars: 10,
    miniBar: {
      w: orientation === 'landscape' ? 4 : 3.5,
      h: Math.max(10, Math.round(rowHeight * 0.33)),
    },
    tyreDot: Math.round((orientation === 'landscape' ? 19 : 16) * (focusFactor > 1 ? 1.12 : 1)),
    width,
    fits: avail > 0 && width <= avail,
  };
}

/**
 * Kacheln nebeneinander: Hochformat 1 Spalte, Querformat 2, ab Tablet-Breite 3.
 * Im Fokus-Modus gar keine (dann zählt nur die Tabelle).
 */
export function cardColumns(availWidth: number, orientation: Orientation, focus: boolean): number {
  if (focus) return 1;
  if (orientation !== 'landscape') return 1;
  if (!Number.isFinite(availWidth) || availWidth <= 0) return 1;
  if (availWidth >= 1000) return 3;
  return 2;
}

/** Breite einer Kachel bei `cols` Spalten und `gap` Abstand. */
export function cardWidth(availWidth: number, cols: number, gap: number): number {
  const c = Math.max(1, Math.round(Number.isFinite(cols) ? cols : 1));
  const g = Number.isFinite(gap) && gap >= 0 ? gap : 0;
  const w = Number.isFinite(availWidth) ? availWidth : 0;
  return Math.max(160, Math.floor((w - g * (c - 1)) / c));
}

/**
 * Fahrer-Modal: im Hochformat unten volles Breite wie bisher, im Querformat
 * als zentrierte Karte (sonst wäre es breiter als hoch und unleserlich).
 */
export function sheetSize(
  windowWidth: number,
  windowHeight: number,
  orientation: Orientation,
): { width: number; maxHeight: number; centered: boolean } {
  const w = Number.isFinite(windowWidth) ? windowWidth : 0;
  const h = Number.isFinite(windowHeight) ? windowHeight : 0;
  if (orientation !== 'landscape') return { width: w, maxHeight: Math.round(h * 0.86), centered: false };
  return { width: Math.min(Math.round(w * 0.62), 620), maxHeight: Math.round(h * 0.94), centered: true };
}

/**
 * Wie viele Fahrerzeilen ohne Scrollen sichtbar sind – nur für Anzeige/Tests
 * (Höhe abzüglich Kopfzeile, Chips und Tabellen-Kopf).
 */
export function visibleRows(availHeight: number, m: TowerMetrics, chromeHeight: number): number {
  const h = Number.isFinite(availHeight) ? availHeight : 0;
  const chrome = Number.isFinite(chromeHeight) ? chromeHeight : 0;
  // Titelzeile (+Legende) + Spaltenkopf + Fußzeile
  const head = (m.showHead ? 40 : 0) + (m.showLegend ? 26 : 0) + 28 + 28;
  const rest = h - chrome - head;
  if (rest <= 0 || m.rowHeight <= 0) return 0;
  return Math.floor(rest / m.rowHeight);
}
