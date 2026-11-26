/**
 * Flaggen-Töne wie in der Web-Pitwall: je Flagge ein eigenes Signalmuster
 * (Gelb 2x hoch, Safety Car 3x tief, VSC 4x Wechsel, Rot 5x Alarm). Die
 * Töne liegen als kleine WAV-Dateien im App-Paket und werden beim ersten
 * Bedarf über expo-audio abgespielt – auch bei lautlosem Schalter.
 */

import { Asset } from 'expo-asset';
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';

const SOUNDS: Record<string, any> = {
  yellow: require('../../../assets/sounds/flag-yellow.wav'),
  sc: require('../../../assets/sounds/flag-sc.wav'),
  vsc: require('../../../assets/sounds/flag-vsc.wav'),
  red: require('../../../assets/sounds/flag-red.wav'),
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
