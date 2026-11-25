/** Live-Timing: direkte Verbindung vom iPhone zum offiziellen F1-Feed. */

import React, { useEffect, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';

import { LiveHeader, LiveTable, RaceControlList, TeamRadioList } from '../components/LiveTable';
import { Button, Card, Chip, KeyValue, SectionTitle, Toggle } from '../components/ui';
import { buildDemoSnapshot } from '../lib/demo';
import type { LiveSnapshot } from '../lib/liveTiming';
import type { AppState } from '../state/useAppState';
import { colors, fonts, spacing } from '../theme';

export function LiveScreen({ state }: { state: AppState }) {
  const [demo, setDemo] = useState(false);
  const [demoSnap, setDemoSnap] = useState<LiveSnapshot>(() => buildDemoSnapshot());
  const [, forceTick] = useState(0);

  // „vor N s" im Kopf aktuell halten
  useEffect(() => {
    const t = setInterval(() => forceTick((n) => n + 1), 5000);
    return () => clearInterval(t);
  }, []);

  const snap = demo ? demoSnap : state.live;
  const connected = snap.connection.connected;

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={false} onRefresh={() => setDemoSnap(buildDemoSnapshot())} tintColor={colors.accent} colors={[colors.accent]} />}
      showsVerticalScrollIndicator={false}
    >
      <Text style={styles.title}>Live-Timing</Text>
      <Text style={styles.sub}>
        {demo
          ? 'Demo-Daten – so sieht die Tabelle während einer Session aus'
          : 'Verbindung direkt vom iPhone zum offiziellen Timing-Feed'}
      </Text>

      <LiveHeader snap={snap} />

      {!demo && (
        <Card>
          <Toggle
            label="Automatisch verbinden"
            hint="Öffnet die Verbindung, sobald eine Session läuft"
            value={state.settings.liveAutoConnect}
            onChange={(v) => void state.updateSettings({ liveAutoConnect: v })}
          />
          <Toggle
            label="Ausweichroute über eigenen Server"
            hint="Nur falls die direkte Verbindung abgewiesen wird (z. B. 403)"
            value={state.settings.useFallbackServer}
            onChange={(v) => void state.updateSettings({ useFallbackServer: v })}
          />
          <View style={styles.btnRow}>
            <View style={{ flex: 1 }}>
              <Button
                label={connected ? 'Verbindung trennen' : 'Jetzt verbinden'}
                variant={connected ? 'ghost' : 'primary'}
                onPress={() => state.setLiveConnected(!connected)}
              />
            </View>
          </View>
        </Card>
      )}

      <View style={styles.chipRow}>
        <Chip
          label={demo ? 'Demo: AN' : 'Demo ansehen'}
          color={demo ? colors.accent : colors.textDim}
          filled={demo}
          onPress={() => {
            setDemo(!demo);
            if (!demo) setDemoSnap(buildDemoSnapshot());
          }}
        />
        <Chip label={`${snap.rows.length} Fahrer`} color={colors.textDim} small />
        <Chip label={`Kanäle: ${snap.connection.topics.length}`} color={colors.textDim} small />
        <Chip label={`Frames: ${snap.connection.frames}`} color={colors.textDim} small />
      </View>

      <View style={{ height: spacing.md }} />

      <SectionTitle>Fahrer</SectionTitle>
      <LiveTable snap={snap} />

      {!demo && snap.raceControl.length > 0 && (
        <>
          <SectionTitle>🚦 Rennleitung</SectionTitle>
          <Card>
            <RaceControlList snap={snap} />
          </Card>
        </>
      )}

      {!demo && snap.teamRadio.length > 0 && (
        <>
          <SectionTitle>📻 Team-Funk</SectionTitle>
          <Card>
            <TeamRadioList snap={snap} />
          </Card>
        </>
      )}

      <SectionTitle>Verbindung</SectionTitle>
      <Card>
        <KeyValue k="Status" v={snap.connection.status} />
        <KeyValue k="Route" v={snap.connection.mode === 'fallback' ? 'eigener Server' : 'direkt vom iPhone'} />
        <KeyValue k="Frames empfangen" v={String(snap.connection.frames)} />
        <KeyValue k="Nachrichten verarbeitet" v={String(snap.connection.messages)} />
        <KeyValue k="Verbindungsaufbau" v={String(snap.connection.connects)} />
        <KeyValue
          k="Letzte Daten"
          v={snap.connection.lastMessageAt ? new Date(snap.connection.lastMessageAt).toLocaleTimeString() : '–'}
        />
        <KeyValue k="Kanäle" v={snap.connection.topics.join(', ') || '–'} />
        {!!snap.connection.detail && <KeyValue k="Meldung" v={snap.connection.detail} />}
      </Card>

      <Card style={styles.infoCard}>
        <Text style={styles.infoTitle}>Warum „direkt vom iPhone"?</Text>
        <Text style={styles.infoText}>
          Der offizielle Timing-Feed weist Verbindungen aus Rechenzentren ab (HTTP 403).
          Ein iPhone wählt sich über das Mobilfunknetz oder das WLAN zu Hause ein – genau
          diese privaten Adressen lässt der Feed durch. Deshalb braucht die App für das
          Live-Timing keinen Server, weder zu Hause noch sonst wo.
        </Text>
        <Text style={styles.infoText}>
          Hinweis: iOS friert JavaScript ein, sobald die App in den Hintergrund geht.
          Für durchgehende Zeiten die App während der Session offen lassen. Die
          Erinnerungen sind davon nicht betroffen – sie sind im System hinterlegt.
        </Text>
      </Card>

      <View style={{ height: spacing.xl }} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: spacing.lg },
  title: { color: colors.text, fontSize: fonts.title, fontWeight: '900' },
  sub: { color: colors.textFaint, fontSize: fonts.small, marginTop: 2, marginBottom: spacing.lg },
  btnRow: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.md },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginBottom: spacing.sm },
  infoCard: { backgroundColor: colors.bgElevated, borderColor: colors.border },
  infoTitle: { color: colors.text, fontSize: fonts.body, fontWeight: '700', marginBottom: spacing.sm },
  infoText: { color: colors.textDim, fontSize: fonts.small, lineHeight: 20, marginBottom: spacing.sm },
});
