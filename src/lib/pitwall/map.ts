/**
 * Streckenkarte: reine Vorbereitung der Positionsdaten.
 *
 * Warum ausgelagert (Fund vom 27.11.2026): Die Karte bekommt ihre Daten aus
 * zwei Quellen – dem offiziellen Feed (der baut `{n,x,y,color}` selbst aus
 * `PositionZ`) und dem Spiegel (`ingestSnapshot` übernimmt `json.cars`/`json.trail`
 * **roh**). Liefert eine Quelle andere Feldnamen oder fehlende Koordinaten,
 * rechnete die Karte mit `undefined`, die Begrenzungsprüfung `maxX > minX`
 * schlug fehl und die Kachel renderte **komplett nichts** – nicht einmal einen
 * Hinweistext. Genau dann wäre unklar geblieben, ob die Strecke keine Daten
 * hat oder das Format nicht passt.
 *
 * Hier wird deshalb zuerst auf endliche Zahlen geprüft; bleibt nichts
 * Brauchbares, liefert `mapEmptyNote()` Klartext statt einer leeren Kachel.
 */

/**
 * Auto für die Karte. `n` darf `null` sein: eine Quelle kann Positionen
 * schicken, ohne die Startnummer zu kennen – der Punkt soll trotzdem
 * erscheinen, nur ohne Etikett. (`PCar` aus types.ts verlangt eine Zahl und
 * bleibt unverändert, der Feed-Pfad baut ihn weiter selbst.)
 */
export interface MapCar {
  n: number | null;
  x: number;
  y: number;
  color: string;
}

/** Farbe, wenn eine Quelle keine gültige Teamfarbe mitschickt. */
export const MAP_FALLBACK_COLOR = '#8b92ad';

/** Zeichenfläche in SVG-Einheiten; skaliert wird über die viewBox. */
export const MAP_WIDTH = 320;
export const MAP_HEIGHT = 200;

/**
 * Kleinste dargestellte Ausdehnung. Ohne sie führte ein einzelnes Auto
 * (minX === maxX) zu `return null` = leere Kachel. So erscheint der Punkt
 * zentriert, statt dass die ganze Karte verschwindet.
 */
const MIN_SPAN = 1;

/** Anteil Rand um die Strecke, damit die Punkte nicht am Rahmen kleben. */
const PAD_FACTOR = 0.1;

export interface MapProjection {
  /** Weltkoordinate → SVG-Koordinate (y zeigt nach oben, wie im Feed). */
  project(x: number, y: number): [number, number];
}

/** Erster Wert, der eine echte endliche Zahl ist – sonst null. */
function firstFinite(...values: unknown[]): number | null {
  for (const v of values) {
    const n = typeof v === 'number' ? v : parseFloat(String(v ?? ''));
    if (Number.isFinite(n)) return n;
  }
  return null;
}

/**
 * Autos für die Karte. Akzeptiert die Feed-Form `{n,x,y,color}` und die
 * naheliegenden Schreibweisen einer anderen Quelle (`num`, `X`/`Y`,
 * `teamColor`). Ein Eintrag ohne echte Koordinaten fliegt raus – er würde
 * sonst als `NaN` die gesamte Begrenzungsrechnung vergiften.
 */
export function normalizeMapCars(raw: unknown): MapCar[] {
  if (!Array.isArray(raw)) return [];
  const out: MapCar[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const o = entry as Record<string, unknown>;
    const x = firstFinite(o.x, o.X);
    const y = firstFinite(o.y, o.Y);
    if (x == null || y == null) continue;
    const label = firstFinite(o.n, o.num, o.number, o.car, o.RacingNumber);
    const rawColor = String(o.color ?? o.teamColor ?? o.TeamColor ?? '');
    out.push({
      n: label == null ? null : Math.round(label),
      x,
      y,
      color: /^#?[0-9a-fA-F]{6}$/.test(rawColor)
        ? `#${rawColor.replace('#', '')}`
        : MAP_FALLBACK_COLOR,
    });
  }
  return out;
}

/** Streckenpfad: nur Punktepaare mit echten Zahlen. */
export function normalizeTrail(raw: unknown): Array<[number, number]> {
  if (!Array.isArray(raw)) return [];
  const out: Array<[number, number]> = [];
  for (const p of raw) {
    if (!Array.isArray(p)) continue;
    const x = firstFinite(p[0]);
    const y = firstFinite(p[1]);
    if (x == null || y == null) continue;
    out.push([x, y]);
  }
  return out;
}

/**
 * Projektion auf die Zeichenfläche, oder `null` wenn es nichts zu zeichnen
 * gibt. Ein einzelner Punkt ist ausdrücklich **kein** Grund für `null`: die
 * Ausdehnung wird dann auf `MIN_SPAN` aufgespannt und der Punkt zentriert.
 */
export function projectTrack(
  cars: Array<{ x: number; y: number }>,
  trail: Array<[number, number]>,
  width: number = MAP_WIDTH,
  height: number = MAP_HEIGHT,
): MapProjection | null {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let count = 0;
  const add = (x: number, y: number) => {
    count += 1;
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  };
  for (const c of cars) add(c.x, c.y);
  for (const p of trail) add(p[0], p[1]);
  if (!count) return null;
  if (!Number.isFinite(minX) || !Number.isFinite(maxX)) return null;
  if (!Number.isFinite(minY) || !Number.isFinite(maxY)) return null;

  if (maxX - minX < MIN_SPAN) {
    const mid = (minX + maxX) / 2;
    minX = mid - MIN_SPAN / 2;
    maxX = mid + MIN_SPAN / 2;
  }
  if (maxY - minY < MIN_SPAN) {
    const mid = (minY + maxY) / 2;
    minY = mid - MIN_SPAN / 2;
    maxY = mid + MIN_SPAN / 2;
  }

  const pad = Math.max(maxX - minX, maxY - minY) * PAD_FACTOR;
  minX -= pad;
  maxX += pad;
  minY -= pad;
  maxY += pad;

  const dx = maxX - minX;
  const dy = maxY - minY;
  if (!(dx > 0) || !(dy > 0)) return null;
  const scale = Math.min(width / dx, height / dy);
  if (!Number.isFinite(scale) || scale <= 0) return null;
  const ox = (width - dx * scale) / 2;
  const oy = (height - dy * scale) / 2;

  return {
    project: (x: number, y: number): [number, number] => [
      ox + (x - minX) * scale,
      height - (oy + (y - minY) * scale),
    ],
  };
}

/**
 * Klartext für die leere Karte – unterscheidet „keine Daten" von „Daten im
 * falschen Format". `rawCount` ist die Zahl der Einträge, die die Quelle
 * geschickt hat, **bevor** sie geprüft wurden.
 */
export function mapEmptyNote(mode: string, hasPosition: boolean, rawCount: number): string {
  if (rawCount > 0) {
    return 'Positionsdaten sind da, aber ohne brauchbare Koordinaten – die Quelle liefert ein anderes Format.';
  }
  if (mode === 'live' && !hasPosition) {
    return 'GPS-Streckenkarte erscheint, sobald der Feed Positionen liefert.';
  }
  if (mode === 'demo') return 'Keine Positionsdaten in den Demo-Daten';
  return 'Streckenkarte erscheint, sobald Autos auf der Strecke sind …';
}

/**
 * Alles in einem: geprüfte Daten + Projektion + passende Meldung.
 * Die Karte rendert `note`, sobald `proj` null ist – eine leere Kachel ohne
 * Erklärung darf es nicht mehr geben.
 */
export function prepareTrackMap(
  rawCars: unknown,
  rawTrail: unknown,
  mode: string,
  hasPosition: boolean,
  width: number = MAP_WIDTH,
  height: number = MAP_HEIGHT,
): { cars: MapCar[]; trail: Array<[number, number]>; proj: MapProjection | null; note: string } {
  const cars = normalizeMapCars(rawCars);
  const trail = normalizeTrail(rawTrail);
  const proj = projectTrack(cars, trail, width, height);
  const rawCount =
    (Array.isArray(rawCars) ? rawCars.length : 0) + (Array.isArray(rawTrail) ? rawTrail.length : 0);
  return {
    cars,
    trail,
    proj,
    note: proj ? '' : mapEmptyNote(mode, hasPosition, rawCount),
  };
}
