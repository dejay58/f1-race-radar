/**
 * Auswahlbare Erinnerungstöne – die WAV-Dateien liegen im App-Paket
 * (über den expo-notifications-Plugin eingebunden) und werden den
 * lokalen Mitteilungen als eigener Sound zugewiesen.
 */

export interface ReminderSound {
  id: string;
  label: string;
  /** Dateiname im iOS-Bundle; undefined = Systemton */
  file?: string;
}

export const REMINDER_SOUNDS: ReminderSound[] = [
  { id: 'default', label: 'Systemton' },
  { id: 'ping', label: 'Ping', file: 'reminder-ping.wav' },
  { id: 'beep', label: 'Boxentafel', file: 'reminder-beep.wav' },
  { id: 'chime', label: 'Glockenspiel', file: 'reminder-chime.wav' },
  { id: 'horn', label: 'Start-Horn', file: 'reminder-horn.wav' },
  { id: 'engine', label: 'Motorengeräusch', file: 'reminder-engine.wav' },
  { id: 'flyby', label: 'Vorbeifahrt (Doppler)', file: 'reminder-flyby.wav' },
];

/** Liefert den Sound-Wert für expo-notifications ('default' oder Dateiname). */
export function soundValueFor(id: string | undefined | null): string {
  const found = REMINDER_SOUNDS.find((s) => s.id === (id || 'default'));
  return found?.file ?? 'default';
}
