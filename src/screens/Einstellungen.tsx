/** Einstellungen: Vorlaufzeiten, Mitteilungen, Live-Verhalten, Status. */

import * as Application from 'expo-application';
import { Asset } from 'expo-asset';
import { createAudioPlayer } from 'expo-audio';
import * as Notifications from 'expo-notifications';
import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Button, Card, Chip, KeyValue, SectionTitle, Toggle } from '../components/ui';
import {
  dauerbetriebInfo,
  dauerbetriebStarten,
  dauerbetriebStoppen,
  dauerbetriebVerfuegbar,
} from '../lib/dauerbetrieb';
import { cancelEverything, sendTestNow } from '../lib/notifications';
import { REMINDER_SOUNDS } from '../lib/reminderSounds';
import { fmtFull } from '../lib/time';
import type { AppState } from '../state/useAppState';
import { colors, contentMaxWidth, fonts, spacing } from '../theme';

const SOUND_PREVIEWS: Record<string, any> = {
  ping: require('../../assets/sounds/reminder-ping.wav'),
  beep: require('../../assets/sounds/reminder-beep.wav'),
  chime: require('../../assets/sounds/reminder-chime.wav'),
  horn: require('../../assets/sounds/reminder-horn.wav'),
  engine: require('../../assets/sounds/reminder-engine.wav'),
  flyby: require('../../assets/sounds/reminder-flyby.wav'),
};

function Stepper({
  label,
  value,
  min = 0,
  max = 180,
  step = 5,
  unit = 'min',
  onChange,
}: {
  label: string;
  value: number;
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  onChange: (v: number) => void;
}) {
  return (
    <View style={styles.stepperRow}>
      <View style={{ flex: 1 }}>
        <Text style={styles.stepperLabel}>{label}</Text>
        <Text style={styles.stepperHint}>
          {value <= 0 ? 'keine Erinnerung' : `${value} ${unit} vorher`}
        </Text>
      </View>
      <Pressable
        style={[styles.stepBtn, value <= min && styles.stepDisabled]}
        onPress={() => onChange(Math.max(min, value - step))}
      >
        <Text style={styles.stepText}>−</Text>
      </Pressable>
      <Text style={styles.stepValue}>{value}</Text>
      <Pressable
        style={[styles.stepBtn, value >= max && styles.stepDisabled]}
        onPress={() => onChange(Math.min(max, value + step))}
      >
        <Text style={styles.stepText}>+</Text>
      </Pressable>
    </View>
  );
}

/**
 * Ausgabe (Build): zeigt, welche Fassung auf dem Geraet laeuft.
 *
 * Funk-Updates (OTA) sind am 06.12.2026 ENTFERNT worden - Auftrag:
 * „Danach entferne dieses Funk-Update. Wir machen kuenftig einfach neue builds."
 * Eine neue Fassung kommt damit ausschliesslich als neuer TestFlight-Build, und die
 * Bau-Nummer ist die Kennung, die im Diagnose-Ring auf dem Webspace wieder auftaucht.
 * Der alte Knopf „Nach Funk-Update suchen" ist weg: Er rief den Update-Dienst von
 * Expo an, und genau dieser Aufruf soll nicht mehr stattfinden.
 */
function BauCard() {
  const version = Application.nativeApplicationVersion ?? '–';
  const bau = Application.nativeBuildVersion ?? '–';
  return (
    <Card>
      <KeyValue k="Version" v={version} mono />
      <KeyValue k="Bau-Nummer" v={bau} mono />
      <KeyValue k="Kennung im Diagnose-Ring" v={`bau${bau}`} mono />
      <KeyValue k="Code-Fassung" v="eingebaut – kein Funk-Update" />
      <Text style={styles.otaKleingedruckt}>
        Neuer Stand kommt als neuer TestFlight-Build. Funk-Updates gibt es nicht mehr –
        die App ruft beim Start keinen Update-Dienst an.
      </Text>
    </Card>
  );
}

export function EinstellungenScreen({ state }: { state: AppState }) {
  const [dauer, setDauer] = useState(dauerbetriebInfo());
  useEffect(() => {
    // Erst fragen, ob das Bauteil da ist – sonst wuerde die Zeile luegen.
    void dauerbetriebVerfuegbar().then(() => setDauer(dauerbetriebInfo()));
  }, []);
  const [permission, setPermission] = useState<string>('…');
  const [testing, setTesting] = useState(false);

  const checkPermission = useCallback(async () => {
    try {
      const p = await Notifications.getPermissionsAsync();
      setPermission(
        p.granted
          ? 'erlaubt'
          : p.canAskAgain
            ? 'nicht gefragt'
            : 'blockiert (in den iOS-Einstellungen ändern)',
      );
    } catch {
      setPermission('unbekannt');
    }
  }, []);

  useEffect(() => {
    void checkPermission();
  }, [checkPermission]);

  const s = state.settings;
  const filterOptions = ['ORF 1', 'ServusTV'];

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
      <Text style={styles.title}>Einstellungen</Text>
      <Text style={styles.sub}>Alles bleibt auf diesem iPhone – kein Konto, kein Server.</Text>

      <SectionTitle>Erinnerungen</SectionTitle>
      <Card>
        <Toggle
          label="Erinnerungen aktiv"
          hint="Mitteilungen vor Sessions auf diesem Gerät"
          value={s.remindersEnabled}
          onChange={(v) => void state.updateSettings({ remindersEnabled: v })}
        />
        <Toggle
          label="Auch an Trainings erinnern"
          hint="Standard: aus – Trainings erscheinen nur in der Übersicht. Vorlaufzeit unten."
          value={s.notifyPractice}
          onChange={(v) => void state.updateSettings({ notifyPractice: v })}
        />
        <View style={{ height: spacing.md }} />
        <Stepper
          label="🏁 Rennen"
          value={s.leadRace}
          onChange={(v) => void state.updateSettings({ leadRace: v })}
        />
        <Stepper
          label="⏱️ Qualifying"
          value={s.leadQualifying}
          onChange={(v) => void state.updateSettings({ leadQualifying: v })}
        />
        <Stepper
          label="⚡ Sprintrennen"
          value={s.leadSprint}
          onChange={(v) => void state.updateSettings({ leadSprint: v })}
        />
        <Stepper
          label="🛠️ Training"
          value={s.leadPractice ?? 10}
          onChange={(v) => void state.updateSettings({ leadPractice: v })}
        />
        {!s.notifyPractice && (
          <Text style={styles.hint}>
            Die Trainings-Vorlaufzeit greift, sobald „Auch an Trainings erinnern" oben eingeschaltet
            ist – oder wenn du bei einem einzelnen Training die Glocke antippst. 0 min = keine
            Erinnerung.
          </Text>
        )}
        <View style={{ height: spacing.md }} />
        <Text style={styles.hint}>
          Ton der Erinnerung – antippen zum Auswählen. Standard ist „Vorbeifahrt (Doppler)".
          Bereits geplante Erinnerungen werden automatisch mit dem neuen Ton neu eingeplant.
        </Text>
        <View style={styles.chipRow}>
          {REMINDER_SOUNDS.map((snd) => (
            <Chip
              key={snd.id}
              label={snd.label}
              color={s.reminderSound === snd.id ? colors.accent : colors.textDim}
              filled={s.reminderSound === snd.id}
              onPress={() => void state.updateSettings({ reminderSound: snd.id })}
            />
          ))}
        </View>
        <View style={{ height: spacing.sm }} />
        <Button
          label="Ausgewählten Ton vorhören"
          variant="ghost"
          onPress={async () => {
            const mod = SOUND_PREVIEWS[s.reminderSound];
            if (!mod) {
              Alert.alert('Systemton', 'Der Systemton klingt bei der nächsten Erinnerung bzw. Testmitteilung.');
              return;
            }
            try {
              const asset = Asset.fromModule(mod);
              await asset.downloadAsync();
              const player = createAudioPlayer(asset.localUri ?? asset.uri);
              player.play();
            } catch {
              /* Vorschau ist optional */
            }
          }}
        />
      </Card>

      <SectionTitle>Sender</SectionTitle>
      <Card>
        <Text style={styles.hint}>
          Nur für diese Sender erinnern. Nichts ausgewählt = alle Rennen.
        </Text>
        <View style={styles.chipRow}>
          {filterOptions.map((name) => {
            const active = s.broadcasterFilter.includes(name);
            return (
              <Chip
                key={name}
                label={name}
                color={active ? colors.accent : colors.textDim}
                filled={active}
                onPress={() =>
                  void state.updateSettings({
                    broadcasterFilter: active
                      ? s.broadcasterFilter.filter((n) => n !== name)
                      : [...s.broadcasterFilter, name],
                  })
                }
              />
            );
          })}
          {s.broadcasterFilter.length > 0 && (
            <Chip label="Zurücksetzen" color={colors.textFaint} onPress={() => void state.updateSettings({ broadcasterFilter: [] })} />
          )}
        </View>
      </Card>

      <SectionTitle>Live-Timing</SectionTitle>
      <Card>
        <Toggle
          label="Automatisch verbinden"
          hint="Verbindet, sobald ein Session-Fenster beginnt"
          value={s.liveAutoConnect}
          onChange={(v) => void state.updateSettings({ liveAutoConnect: v })}
        />
        <Toggle
          label="Dauerbetrieb – Bildschirm bleibt an"
          hint="Ohne ihn geht das Gerät mitten im Rennen aus und iOS hält die Live-Daten an. Kostet Strom."
          value={s.dauerbetrieb !== false}
          onChange={(v) => {
            void state.updateSettings({ dauerbetrieb: v });
            // Sofort umsetzen, nicht erst beim nächsten App-Start.
            void (v ? dauerbetriebStarten('schalter-an') : dauerbetriebStoppen('schalter-aus')).then(
              () => setDauer(dauerbetriebInfo()),
            );
          }}
        />
        <KeyValue
          k="Dauerbetrieb auf diesem Gerät"
          v={
            dauer.verfuegbar
              ? dauer.aktiv
                ? 'eingeschaltet – Bildschirm bleibt wach'
                : 'verfügbar, gerade ausgeschaltet'
              : dauer.meldung || 'nicht verfügbar'
          }
        />
        <Toggle
          label="Backup über Webspace"
          hint="Greift nur, wenn die direkte Verbindung scheitert: fertiger Pitwall-Stand von ki.dronepix.at"
          value={s.useFallbackServer}
          onChange={(v) => void state.updateSettings({ useFallbackServer: v })}
        />
        <Toggle
          label="Flaggen-Töne"
          hint="Signalton beim Wechsel auf Gelb, Safety Car, VSC oder Rot"
          value={s.flagSounds}
          onChange={(v) => void state.updateSettings({ flagSounds: v })}
        />
        <View style={{ height: spacing.md }} />
        <Stepper
          label="Verbinden vor dem Start"
          value={s.liveLeadMin}
          unit="min"
          max={120}
          onChange={(v) => void state.updateSettings({ liveLeadMin: v })}
        />
        <Stepper
          label="Verbindung halten bis"
          value={s.liveTrailMin}
          unit="min nach Ende"
          max={90}
          onChange={(v) => void state.updateSettings({ liveTrailMin: v })}
        />
      </Card>

      <SectionTitle>Mitteilungen</SectionTitle>
      <Card>
        <KeyValue k="Berechtigung" v={permission} />
        <KeyValue k="Eingeplant im Gerät" v={`${state.scheduledCount >= 0 ? state.scheduledCount : '?'}`} />
        <KeyValue
          k="Letzter Abgleich"
          v={
            state.reminderInfo
              ? `${state.reminderInfo.added} neu · ${state.reminderInfo.kept} behalten · ${state.reminderInfo.total} gesamt` +
                (state.reminderInfo.skipped > 0
                  ? ` · ${state.reminderInfo.skipped} später (iOS-Limit 64)`
                  : '')
              : '–'
          }
        />
        {!!state.reminderInfo?.errors.length && (
          <KeyValue k="Fehler" v={state.reminderInfo.errors.slice(0, 2).join(' | ')} />
        )}
        <View style={{ height: spacing.md }} />
        <Button
          label={testing ? 'Wird gesendet …' : 'Testmitteilung senden'}
          variant="primary"
          disabled={testing}
          onPress={async () => {
            setTesting(true);
            const ok = await sendTestNow(s.reminderSound);
            setTesting(false);
            if (ok) {
              Alert.alert('Testmitteilung', 'Sie erscheint in wenigen Sekunden.');
            } else {
              Alert.alert(
                'Mitteilungen sind aus',
                'Bitte in den iOS-Einstellungen > Mitteilungen > F1 Race Radar einschalten.',
                [
                  { text: 'Schließen', style: 'cancel' },
                  { text: 'Einstellungen öffnen', onPress: () => void Linking.openSettings() },
                ],
              );
            }
            void checkPermission();
          }}
        />
        <View style={{ height: spacing.sm }} />
        <Button
          label="Alle Erinnerungen löschen"
          variant="danger"
          onPress={() =>
            Alert.alert('Wirklich löschen?', 'Alle eingeplanten Mitteilungen werden entfernt.', [
              { text: 'Abbrechen', style: 'cancel' },
              {
                text: 'Löschen',
                style: 'destructive',
                onPress: async () => {
                  await cancelEverything();
                  await state.refresh();
                },
              },
            ])
          }
        />
      </Card>

      <SectionTitle>Daten & Status</SectionTitle>
      <Card>
        <KeyValue k="App-Version" v={`${Application.nativeApplicationVersion ?? '1.0.0'} (${Application.nativeBuildVersion ?? '1'})`} />
        <KeyValue k="Kalenderquelle" v={state.payload?.source ?? '–'} />
        <KeyValue
          k="Kalender vom"
          v={state.payload ? `${fmtFull(state.payload.fetchedAtUtc)} (Wiener Zeit)` : '–'}
        />
        <KeyValue k="Rennwochenenden" v={String(state.payload?.weekends.length ?? 0)} />
        <KeyValue k="Sessions" v={String(state.sessions.length)} />
        <KeyValue k="TV-Programm" v={state.tvInfo.error ?? `${state.tvInfo.listings} Funde, ${state.tvInfo.confirmed} bestätigt`} />
        <KeyValue k="Live-Route" v={state.live.connection.mode === 'fallback' ? 'eigener Server' : 'direkt vom iPhone'} />
        <View style={{ height: spacing.md }} />
        <Button label="Kalender jetzt neu laden" variant="ghost" onPress={() => void state.refresh()} />
      </Card>

      <SectionTitle>Ausgabe (Build)</SectionTitle>
      <BauCard />

      <Card style={styles.infoCard}>
        <Text style={styles.infoTitle}>So arbeitet die App</Text>
        <Text style={styles.infoText}>
          • Rennkalender: öffentliches API (api.jolpi.ca), direkt vom iPhone{'\n'}
          • Sender ORF 1 / ServusTV: offizieller Fahrplan im App-Code, bestätigt durch das
          TV-Programm vom Webspace{'\n'}
          • Erinnerungen: lokale iOS-Mitteilungen – funktionieren auch ohne Netz{'\n'}
          • Live-Timing: direkte Verbindung zum offiziellen F1-Feed{'\n'}
          • Neuer Stand kommt als neuer TestFlight-Build – Funk-Updates gibt es nicht
          mehr, die App ruft beim Start keinen Update-Dienst an{'\n'}
          • Kein Benutzerkonto, keine Werbung, keine Weitergabe von Daten
        </Text>
      </Card>

      <View style={{ height: spacing.xl }} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: spacing.lg, width: '100%', maxWidth: contentMaxWidth, alignSelf: 'center' },
  title: { color: colors.text, fontSize: fonts.title, fontWeight: '900' },
  sub: { color: colors.textFaint, fontSize: fonts.small, marginTop: 2, marginBottom: spacing.lg },
  stepperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderSoft,
  },
  stepperLabel: { color: colors.text, fontSize: fonts.body, fontWeight: '600' },
  stepperHint: { color: colors.textFaint, fontSize: fonts.tiny, marginTop: 1 },
  stepBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: colors.bgElevated,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepDisabled: { opacity: 0.35 },
  stepText: { color: colors.text, fontSize: 20, fontWeight: '700', lineHeight: 24 },
  stepValue: {
    color: colors.text,
    fontSize: fonts.subtitle,
    fontWeight: '800',
    width: 42,
    textAlign: 'center',
    fontVariant: ['tabular-nums'],
  },
  hint: { color: colors.textDim, fontSize: fonts.small, marginBottom: spacing.md, lineHeight: 19 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  infoCard: { backgroundColor: colors.bgElevated, borderColor: colors.border },
  infoTitle: { color: colors.text, fontSize: fonts.body, fontWeight: '700', marginBottom: spacing.sm },
  infoText: { color: colors.textDim, fontSize: fonts.small, lineHeight: 21 },
  otaHinweis: {
    color: colors.text,
    fontSize: fonts.small,
    lineHeight: 19,
    marginTop: spacing.sm,
  },
  otaKleingedruckt: {
    color: colors.textFaint,
    fontSize: 11.5,
    lineHeight: 16,
    marginTop: spacing.sm,
  },
});
