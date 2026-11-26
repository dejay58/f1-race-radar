/**
 * Wetter-Fallback für die Pitwall: Solange der offizielle F1-Feed keine
 * WeatherData sendet (nur während aktiver Sessions), zeigt die App das
 * aktuelle Wetter an der Strecke von Open-Meteo – gratis, ohne API-Key.
 * Sobald die F1 selbst sendet, gewinnen automatisch die offiziellen Werte.
 */

import type { PWeather } from './types';

const UA = 'F1RaceRadar/1.0 (iPhone; iOS; de-AT)';

/** Open-Meteo-Antwort in das Pitwall-Wetterformat übersetzen (rein, testbar). */
export function mapOpenMeteo(json: any): PWeather | null {
  const c = json?.current;
  if (!c || c.temperature_2m == null) return null;
  return {
    air: Math.round(Number(c.temperature_2m) * 10) / 10,
    track: null, // liefert Open-Meteo nicht – Anzeige zeigt „–"
    humidity: Math.round(Number(c.relative_humidity_2m ?? 0)),
    pressure: Math.round(Number(c.pressure_msl ?? 0)),
    rainfall: Number(c.precipitation ?? 0),
    windSpeed: Math.round(Number(c.wind_speed_10m ?? 0) * 10) / 10,
    windDir: Math.round(Number(c.wind_direction_10m ?? 0)),
    source: 'meteo',
  };
}

export async function fetchTrackWeather(lat: number, lon: number): Promise<PWeather | null> {
  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(3)}&longitude=${lon.toFixed(3)}` +
    '&current=temperature_2m,relative_humidity_2m,pressure_msl,wind_speed_10m,wind_direction_10m,precipitation';
  try {
    const res = await fetch(url, { headers: { Accept: 'application/json', 'User-Agent': UA } });
    if (!res.ok) return null;
    return mapOpenMeteo(await res.json());
  } catch {
    return null;
  }
}
