/** Großer Countdown bis zur nächsten Session – tickt sekündlich. */

import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { colors, fonts, spacing } from '../theme';
import { countdown, fmtFull, minutesUntil } from '../lib/time';
import type { Session } from '../lib/types';

const pad = (n: number): string => (n < 10 ? `0${n}` : String(n));

function splitRemainder(targetUtcMs: number, nowMs: number) {
  const ms = Math.max(0, targetUtcMs - nowMs);
  const totalSeconds = Math.floor(ms / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return { days, hours, minutes, seconds };
}

export function Countdown({ session }: { session: Session | null }) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  if (!session) {
    return (
      <View style={styles.box}>
        <Text style={styles.headline}>Saisonpause</Text>
        <Text style={styles.sub}>Kein anstehender Termin im Kalender.</Text>
      </View>
    );
  }

  const { days, hours, minutes, seconds } = splitRemainder(session.startUtc, now);
  const running = session.startUtc <= now;
  const mins = minutesUntil(session.startUtc, now);

  return (
    <View style={styles.box}>
      <Text style={styles.label}>
        {running ? 'LÄUFT SEIT' : 'NÄCHSTE SESSION'}
      </Text>
      <Text style={styles.headline} numberOfLines={1}>
        {session.label}
      </Text>
      <Text style={styles.gp} numberOfLines={1}>
        {session.raceNameDe} · {session.locality || session.countryDe}
      </Text>

      <View style={styles.timerRow}>
        <TimeCell value={running ? '0' : String(days)} unit={running ? '' : 'Tage'} />
        <TimeCell value={pad(running ? hours : hours)} unit="Std" />
        <TimeCell value={pad(running ? minutes : minutes)} unit="Min" />
        <TimeCell value={pad(running ? seconds : seconds)} unit="Sek" highlight={!running} />
      </View>

      <Text style={styles.sub}>
        {fmtFull(session.startUtc)} Uhr
        {running ? ' · Session läuft' : mins <= 60 ? ` · ${countdown(session.startUtc, now).text}` : ''}
        {session.broadcaster ? ` · 📺 ${session.broadcaster}` : ''}
      </Text>
    </View>
  );
}

function TimeCell({
  value,
  unit,
  highlight,
}: {
  value: string;
  unit: string;
  highlight?: boolean;
}) {
  return (
    <View style={styles.cell}>
      <Text style={[styles.cellValue, highlight ? styles.cellValueHot : null]}>{value}</Text>
      {!!unit && <Text style={styles.cellUnit}>{unit}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    backgroundColor: colors.card,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.borderSoft,
    padding: spacing.lg,
    marginBottom: spacing.lg,
  },
  label: {
    color: colors.accent,
    fontSize: fonts.tiny,
    fontWeight: '800',
    letterSpacing: 1.6,
    marginBottom: spacing.xs,
  },
  headline: { color: colors.text, fontSize: fonts.title, fontWeight: '800' },
  gp: { color: colors.textDim, fontSize: fonts.body, marginTop: 2 },
  timerRow: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.lg },
  cell: {
    flex: 1,
    backgroundColor: colors.bgElevated,
    borderRadius: 10,
    paddingVertical: spacing.sm + 2,
    alignItems: 'center',
  },
  cellValue: {
    color: colors.text,
    fontSize: 26,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  cellValueHot: { color: colors.accent },
  cellUnit: { color: colors.textFaint, fontSize: fonts.tiny, marginTop: 2 },
  sub: { color: colors.textDim, fontSize: fonts.small, marginTop: spacing.md },
});
