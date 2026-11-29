/**
 * Flaggen-Töne wie in der Web-Pitwall: je Flagge ein eigenes Signalmuster
 * (Gelb 2x hoch, Safety Car 3x tief, VSC 4x Wechsel, Rot 5x Alarm). Dazu seit
 * dem 29.11.2026 drei Entwarnungs-/Wechseltöne, weil der Anwender ein Signal
 * bei JEDER Änderung des Streckenzustands will: Grün 2x aufsteigend, „wird
 * aufgehoben" 3x schnell aufsteigend, Zielankunft 4x aufsteigend.
 *
 * Die Töne liegen als kleine WAV-Dateien im App-Paket (22,05 kHz, mono,
 * 16 Bit – gleiches Format wie die Erinnerungstöne) und werden beim ersten
 * Bedarf über expo-audio abgespielt – auch bei lautlosem Schalter.
 */

import { Asset } from 'expo-asset';
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';

const SOUNDS: Record<string, any> = {
  yellow: require('../../../assets/sounds/flag-yellow.wav'),
  sc: require('../../../assets/sounds/flag-sc.wav'),
  vsc: require('../../../assets/sounds/flag-vsc.wav'),
  red: require('../../../assets/sounds/flag-red.wav'),
  // Neu (29.11.2026): Entwarnung, Aufheben eines VSC/Safety Cars, Zielankunft.
  green: require('../../../assets/sounds/flag-green.wav'),
  ending: require('../../../assets/sounds/flag-ending.wav'),
  chequered: require('../../../assets/sounds/flag-chequered.wav'),
};

const localUris: Record<string, string> = {};
let player: AudioPlayer | null = null;
let modeSet = false;

async function uriFor(cls: string): Promise<string | null> {
  if (localUris[cls]) return localUris[cls];
  const mod = SOUNDS[cls];
  if (!mod) return null;
  const asset = Asset.fromModule(mod);
  await asset.downloadAsync();
  const uri = asset.localUri ?? asset.uri;
  localUris[cls] = uri;
  return uri;
}

export async function playFlagSound(cls: string): Promise<void> {
  try {
    if (!modeSet) {
      await setAudioModeAsync({ playsInSilentMode: true });
      modeSet = true;
    }
    const uri = await uriFor(cls);
    if (!uri) return;
    if (player) {
      try {
        player.remove();
      } catch {
        /* ignorieren */
      }
    }
    player = createAudioPlayer(uri);
    player.play();
  } catch {
    /* Ton ist nice-to-have */
  }
}
