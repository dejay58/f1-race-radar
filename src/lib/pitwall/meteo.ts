/**
 * Wetter-Fallback für die Pitwall: Solange der offizielle F1-Feed keine
 * WeatherData sendet (nur während aktiver Sessions), zeigt die App das
 * aktuelle Wetter an der Strecke von Open-Meteo – gratis, ohne API-Key.
 * Sobald die F1 selbst sendet, gewinnen automatisch die offiziellen Werte.
 *
 * Druck: bewusst `surface_pressure` (Stationsdruck, wie ihn auch die F1
 * meldet) und nur ersatzweise `pressure_msl` (auf Meereshöhe umgerechnet).
 * Sonst wären die Werte beim Quellenwechsel nicht vergleichbar.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';

import type { PWeather } from './types';

const UA = 'F1RaceRadar/1.0 (iPhone; iOS; de-AT)';
/**
 * Harte Zeitgrenze – sonst hängt der Pull-to-refresh-Kreis an einem toten Host.
 * Open-Meteo antwortet üblicherweise in 50–100 ms; 8 s sind schon großzügig.
 */
const TIMEOUT_MS = 8_000;
/** Letzter Wetterstand pro Session – die Kachel zeigt ihn sofort beim Öffnen. */
const METEO_CACHE_KEY = 'pitwallMeteoV1';

export const OPEN_METEO_CURRENT =
  'temperature_2m,relative_humidity_2m,surface_pressure,pressure_msl,wind_speed_10m,wind_direction_10m,precipitation';

/** Open-Meteo-Antwort in das Pitwall-Wetterformat übersetzen (rein, testbar). */
export function mapOpenMeteo(json: any): PWeather | null {
  const c = json?.current;
  if (!c || c.temperature_2m == null) return null;
  const n = (v: any, fallback = 0): number => {
    const x = typeof v === 'number' ? v : parseFloat(String(v ?? ''));
    return Number.isFinite(x) ? x : fallback;
  };
  const pressureRaw = c.surface_pressure != null ? c.surface_pressure : c.pressure_msl;
  return {
    air: Math.round(n(c.temperature_2m) * 10) / 10,
    track: null, // liefert Open-Meteo nicht – Anzeige zeigt „–"
    humidity: Math.round(n(c.relative_humidity_2m)),
    pressure: Math.round(n(pressureRaw)),
    rainfall: n(c.precipitation),
    windSpeed: Math.round(n(c.wind_speed_10m) * 10) / 10,
    windDir: Math.round(n(c.wind_direction_10m)),
    source: 'meteo',
  };
}

export function openMeteoUrl(lat: number, lon: number): string {
  return (
    `https://api.open-meteo.com/v1/forecast?latitude=${Number(lat).toFixed(3)}` +
    `&longitude=${Number(lon).toFixed(3)}&current=${OPEN_METEO_CURRENT}`
  );
}

export async function fetchTrackWeather(lat: number, lon: number): Promise<PWeather | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(openMeteoUrl(lat, lon), {
      headers: { Accept: 'application/json', 'User-Agent': UA },
      signal: controller.signal,
    });
    if (!res.ok) return null;
    return mapOpenMeteo(await res.json());
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Letzten Wetterstand einer Session aus dem Gerätespeicher holen. Damit ist die
 * Kachel beim Öffnen sofort gefüllt (Werte von vor ein paar Minuten) und der
 * frische Netzabruf überschreibt sie still – statt erst nach dem Kalender, dem
 * TV-Programm und den Erinnerungen zu erscheinen.
 */
export async function loadCachedWeather(uid: string): Promise<PWeather | null> {
  try {
    const raw = await AsyncStorage.getItem(METEO_CACHE_KEY);
    if (!raw) return null;
    const saved = JSON.parse(raw);
    if (saved?.uid !== uid) return null;
    const w = saved.weather;
    return w && typeof w.air === 'number' ? (w as PWeather) : null;
  } catch {
    return null;
  }
}

export async function saveCachedWeather(uid: string, weather: PWeather): Promise<void> {
  try {
    await AsyncStorage.setItem(
      METEO_CACHE_KEY,
      JSON.stringify({ uid, t: Date.now(), weather: { ...weather, source: 'meteo' } }),
    );
  } catch {
    /* Speicher voll o. ä. – unkritisch */
  }
}
