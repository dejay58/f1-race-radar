/**
 * Farbwelt der App – angelehnt an die Web-Version: dunkler Hintergrund,
 * F1-Rot als Akzent, klare Grauabstufungen.
 */

export const colors = {
  bg: '#0b0f14',
  bgElevated: '#121821',
  card: '#161d27',
  cardActive: '#1d2632',
  border: '#232d3a',
  borderSoft: '#1a222c',
  text: '#eef2f7',
  textDim: '#9aa7b6',
  textFaint: '#6b7887',
  accent: '#e10600',
  accentSoft: '#3a1518',
  green: '#2ecc71',
  yellow: '#f1c40f',
  red: '#e74c3c',
  blue: '#3498db',
  orange: '#e67e22',
  purple: '#9b59b6',
  white: '#ffffff',
} as const;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
} as const;

export const radius = {
  sm: 8,
  md: 12,
  lg: 18,
  pill: 999,
} as const;

/**
 * Lesebreite für Listen und Formulare: seit die App auch ins Querformat dreht,
 * würden Zeilen sonst bis zu 1600 pt breit. Im Hochformat ohne Wirkung
 * (Bildschirm ist schmaler), im Querformat zentriert es den Inhalt.
 * Der Live-Tab nutzt bewusst die volle Breite – dort zählt die Timing-Tabelle.
 */
export const contentMaxWidth = 760;

export const fonts = {
  hero: 40,
  title: 22,
  subtitle: 17,
  body: 15,
  small: 13,
  tiny: 11,
} as const;

/** Reifenmischung -> Farbe */
export const TYRE_COLORS: Record<string, string> = {
  SOFT: '#e10600',
  MEDIUM: '#f1c40f',
  HARD: '#e8ecef',
  INTERMEDIATE: '#2ecc71',
  WET: '#3498db',
  UNKNOWN: '#6b7887',
};

export function tyreColor(compound: string | null | undefined): string {
  if (!compound) return TYRE_COLORS.UNKNOWN;
  const key = String(compound).toUpperCase();
  if (key.includes('INTER') || key.includes('INT')) return TYRE_COLORS.INTERMEDIATE;
  if (key.includes('WET')) return TYRE_COLORS.WET;
  if (key.includes('SOFT')) return TYRE_COLORS.SOFT;
  if (key.includes('MEDIUM')) return TYRE_COLORS.MEDIUM;
  if (key.includes('HARD')) return TYRE_COLORS.HARD;
  return TYRE_COLORS.UNKNOWN;
}

export function tyreShort(compound: string | null | undefined): string {
  if (!compound) return '?';
  const key = String(compound).toUpperCase();
  if (key.includes('INTER')) return 'I';
  if (key.includes('WET')) return 'W';
  if (key.includes('SOFT')) return 'S';
  if (key.includes('MEDIUM')) return 'M';
  if (key.includes('HARD')) return 'H';
  return key.slice(0, 3);
}

/** TrackStatus -> Farbe + Text */
export function trackStatusInfo(status: string | null | undefined): { color: string; label: string } {
  switch (String(status ?? '')) {
    case '1':
      return { color: colors.green, label: 'GRÜN' };
    case '2':
      return { color: colors.yellow, label: 'GELB' };
    case '3':
      return { color: colors.orange, label: '???' };
    case '4':
      return { color: colors.red, label: 'SC' };
    case '5':
      return { color: colors.red, label: 'ROT' };
    case '6':
      return { color: colors.purple, label: 'VSC' };
    case '7':
      return { color: colors.blue, label: 'END' };
    default:
      return { color: colors.textFaint, label: status ? String(status) : '–' };
  }
}

/** Sektorzeit -> Farbe (grün = persönliche Bestzeit, violett = absolute Bestzeit) */
export function sectorColor(personalBest: boolean, value: string | null): string {
  if (!value) return colors.textFaint;
  return personalBest ? colors.purple : colors.green;
}
