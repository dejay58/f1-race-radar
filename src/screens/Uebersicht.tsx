/** Startseite: Countdown, nächste Sessions, kommende Rennwochenenden. */

import React, { useEffect, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Countdown } from '../components/Countdown';
import { SessionRow, WeekendCard } from '../components/Sessions';
import { Button, Card, Chip, KeyValue, SectionTitle } from '../components/ui';
import { KIND_ICON } from '../lib/broadcasters';
import { leadMinutesFor } from '../lib/notifications';
import { countdown, fmtDayShort, fmtFull, fmtTime } from '../lib/time';
import type { AppState } from '../state/useAppState';
import { colors, contentMaxWidth, fonts, spacing } from '../theme';

export function UebersichtScreen({
  state,
  onOpenLive,
  onOpenCalendar,
}: {
  state: AppState;
  onOpenLive: () => void;
  onOpenCalendar: () => void;
}) {
  const [now, setNow] = useState(() => Date.now());
  const [expanded, setExpanded] = useState<string | null>(null);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(t);
  }, []);

  // Nächstes Rennwochenende automatisch aufklappen
  useEffect(() => {
    if (state.weekend && !expanded) setExpanded(state.weekend.uid);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.weekend?.uid]);

  const upcoming = state.sessions.filter((s) => s.startUtc >= now).slice(0, 6);
  const window = state.liveAutoWindow;

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={state.loading} onRefresh={() => void state.refresh()} tintColor={colors.accent} colors={[colors.accent]} />}
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.titleRow}>
        <View>
          <Text style={styles.appName}>F1 Race Radar</Text>
          <Text style={styles.appSub}>Termine · Erinnerungen · Live-Timing</Text>
        </View>
        <Pressable onPress={() => void state.refresh()} hitSlop={8} style={styles.refreshBtn}>
          <Text style={styles.refreshText}>⟳</Text>
        </Pressable>
      </View>

      {!!state.error && (
        <Card style={styles.warnCard}>
          <Text style={styles.warnText}>⚠️ {state.error}</Text>
        </Card>
      )}

      <Countdown session={state.next} />

      {(window.active || state.live.connection.connected) && (
        <Button label={state.live.connection.connected ? 'Zum Live-Timing' : 'Live-Timing öffnen'} onPress={onOpenLive} />
      )}

      <View style={{ height: spacing.lg }} />

      <SectionTitle right={<Pressable onPress={onOpenCalendar}><Text style={styles.more}>Alle Termine ›</Text></Pressable>}>
        Als Nächstes
      </SectionTitle>
      {upcoming.length === 0 && !state.loading && (
        <Card>
          <Text style={styles.emptyText}>Keine anstehenden Termine gefunden.</Text>
        </Card>
      )}
      <Card>
        {upcoming.map((s, i) => (
          <View key={s.uid}>
            {i === 0 ? null : <View style={styles.sep} />}
            <SessionRow session={s} now={now} onOpenLive={() => onOpenLive()} />
          </View>
        ))}
      </Card>

      <SectionTitle>Kommende Rennwochenenden</SectionTitle>
      {state.weekends.map((w) => (
        <WeekendCard
          key={w.uid}
          weekend={w}
          now={now}
          expanded={expanded === w.uid}
          onToggleExpand={() => setExpanded(expanded === w.uid ? null : w.uid)}
          onToggleReminder={() => onOpenCalendar()}
          onOpenLive={() => onOpenLive()}
        />
      ))}

      <SectionTitle>Status</SectionTitle>
      <Card>
        <KeyValue k="Kalender" v={state.payload?.source || '–'} />
        <KeyValue
          k="Aktualisiert"
          v={state.payload ? `${fmtFull(state.payload.fetchedAtUtc)} (Wiener Zeit)` : '–'}
        />
        <KeyValue k="Sessions gesamt" v={String(state.sessions.length)} />
        <KeyValue
          k="TV-Programm"
          v={
            state.tvInfo.error
              ? state.tvInfo.error
              : `${state.tvInfo.listings} Funde · ${state.tvInfo.confirmed} bestätigt`
          }
        />
        <KeyValue
          k="Erinnerungen im Gerät"
          v={
            state.reminderInfo?.permissionsGranted === false
              ? 'Mitteilungen ausgeschaltet'
              : `${state.scheduledCount >= 0 ? state.scheduledCount : state.reminderInfo?.total ?? 0} eingeplant`
          }
        />
        <KeyValue
          k="Live-Timing"
          v={`${state.live.connection.status}${state.live.connection.mode === 'fallback' ? ' (Fallback)' : ''}`}
        />
      </Card>

      {!!state.next && (
        <Card style={styles.hintCard}>
          <Text style={styles.hintTitle}>
            {KIND_ICON[state.next.kind]} Erinnerung {countdown(state.next.startUtc - leadMinutesFor(state.next.kind, state.settings) * 60_000, now).text}
          </Text>
          <Text style={styles.hintText}>
            {fmtDayShort(state.next.startUtc)} {fmtTime(state.next.startUtc)} Uhr ·{' '}
            {state.next.broadcaster ? `📺 ${state.next.broadcaster}` : 'Sender noch offen'}
          </Text>
          {!!state.next.broadcaster && !state.next.broadcasterConfirmed && (
            <View style={{ marginTop: spacing.sm }}>
              <Chip label="Sendetermin aus dem offiziellen Fahrplan – TV-Programm bestätigt ihn, sobald es veröffentlicht ist" color={colors.textFaint} small />
            </View>
          )}
        </Card>
      )}

      <View style={{ height: spacing.xl }} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: spacing.lg, width: '100%', maxWidth: contentMaxWidth, alignSelf: 'center' },
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: spacing.lg },
  appName: { color: colors.text, fontSize: fonts.hero - 8, fontWeight: '900', letterSpacing: -0.5 },
  appSub: { color: colors.textFaint, fontSize: fonts.small, marginTop: 2 },
  refreshBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  refreshText: { color: colors.text, fontSize: 22 },
  warnCard: { borderColor: colors.orange, backgroundColor: '#2a2013' },
  warnText: { color: colors.orange, fontSize: fonts.small, lineHeight: 19 },
  more: { color: colors.accent, fontSize: fonts.small, fontWeight: '700' },
  sep: { height: 1, backgroundColor: colors.borderSoft, marginVertical: spacing.sm },
  emptyText: { color: colors.textDim, fontSize: fonts.small },
  hintCard: { borderColor: colors.border, backgroundColor: colors.bgElevated },
  hintTitle: { color: colors.text, fontSize: fonts.body, fontWeight: '700' },
  hintText: { color: colors.textDim, fontSize: fonts.small, marginTop: 4 },
});
