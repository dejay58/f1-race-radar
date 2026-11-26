/** Rennwochenende-Karte und einzelne Session-Zeile (mit Erinnerungsschalter). */

import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { KIND_ICON } from '../lib/broadcasters';
import { countdown, fmtTime, fmtWeekdayLong, toVienna, WEEKDAY_SHORT } from '../lib/time';
import type { RaceWeekend, Session } from '../lib/types';
import { colors, fonts, radius, spacing } from '../theme';
import { Card, Chip } from './ui';

export function SessionRow({
  session,
  now,
  onToggleReminder,
  onOpenLive,
}: {
  session: Session;
  now: number;
  onToggleReminder?: (session: Session) => void;
  onOpenLive?: (session: Session) => void;
}) {
  const past = session.startUtc < now;
  const soon = !past && session.startUtc - now < 3 * 3600 * 1000;
  const cd = countdown(session.startUtc, now);
  const canRemind = session.kind !== 'practice' || session.reminderEnabled;

  return (
    <View style={[styles.row, past ? styles.rowPast : null]}>
      <View style={styles.timeCol}>
        <Text style={[styles.time, past ? styles.dim : null]}>{fmtTime(session.startUtc)}</Text>
        <Text style={styles.day}>{WEEKDAY_SHORT[toVienna(session.startUtc).weekday]}</Text>
      </View>

      <Pressable style={styles.midCol} onPress={() => onOpenLive?.(session)} disabled={!onOpenLive}>
        <View style={styles.titleRow}>
          <Text style={styles.icon}>{KIND_ICON[session.kind]}</Text>
          <Text style={[styles.title, past ? styles.dim : null]} numberOfLines={1}>
            {session.label}
          </Text>
          {soon && !past && <Chip label="BALD" color={colors.accent} filled small />}
        </View>
        <View style={styles.metaRow}>
          {!past && (
            <Text style={[styles.meta, soon ? styles.metaHot : null]}>{cd.text}</Text>
          )}
          {!!session.broadcaster && (
            <Text style={styles.meta}>· 📺 {session.broadcaster}{session.broadcasterConfirmed ? ' ✓' : ''}</Text>
          )}
          {session.reminderEnabled && session.leadMinutes != null && session.leadMinutes > 0 && (
            <Text style={styles.meta}>· {session.leadMinutes} min vorher</Text>
          )}
        </View>
      </Pressable>

      {onToggleReminder && (
        <Pressable
          onPress={() => onToggleReminder(session)}
          hitSlop={8}
          style={[styles.bell, session.reminderEnabled ? styles.bellOn : null]}
        >
          <Text style={[styles.bellText, session.reminderEnabled ? styles.bellTextOn : null]}>
            {canRemind ? (session.reminderEnabled ? '🔔' : '🔕') : '—'}
          </Text>
        </Pressable>
      )}
    </View>
  );
}

export function WeekendCard({
  weekend,
  now,
  expanded,
  onToggleExpand,
  onToggleReminder,
  onOpenLive,
}: {
  weekend: RaceWeekend;
  now: number;
  expanded: boolean;
  onToggleExpand: () => void;
  onToggleReminder?: (session: Session) => void;
  onOpenLive?: (session: Session) => void;
}) {
  const start = weekend.sessions[0];
  const end = weekend.sessions[weekend.sessions.length - 1];
  const race = weekend.sessions.find((s) => s.kind === 'race') ?? end;
  const finished = race.startUtc < now;
  const t = toVienna(weekend.raceStartUtc);

  return (
    <Card active={!finished} style={finished ? styles.cardDone : null}>
      <Pressable onPress={onToggleExpand}>
        <View style={styles.header}>
          <View style={{ flex: 1 }}>
            <Text style={styles.round}>
              Lauf {weekend.round}/{weekend.season}
              {weekend.hasSprint ? ' · Sprint-Wochenende' : ''}
            </Text>
            <Text style={styles.raceName} numberOfLines={1}>
              {weekend.raceNameDe}
            </Text>
            <Text style={styles.place} numberOfLines={1}>
              {weekend.circuit || weekend.locality}
              {weekend.locality ? ` · ${weekend.locality}` : ''}
            </Text>
          </View>
          <View style={styles.headerRight}>
            {!!weekend.broadcaster && (
              <Chip
                label={weekend.broadcaster}
                color={weekend.broadcaster === 'ORF 1' ? colors.green : colors.blue}
                filled
                small
              />
            )}
            <Text style={styles.date}>{`${fmtWeekdayLong(weekend.raceStartUtc)} ${pad(t.day)}.${pad(t.month)}.`}</Text>
            <Text style={styles.raceTime}>🏁 {fmtTime(weekend.raceStartUtc)} Uhr</Text>
          </View>
        </View>
      </Pressable>

      {expanded && (
        <View style={styles.list}>
          {weekend.sessions.map((s) => (
            <SessionRow
              key={s.uid}
              session={s}
              now={now}
              onToggleReminder={onToggleReminder}
              onOpenLive={onOpenLive}
            />
          ))}
          <Text style={styles.hint}>
            {start ? `${fmtTime(start.startUtc)} Uhr Start des Wochenendes` : ''}
          </Text>
        </View>
      )}
    </Card>
  );
}

const pad = (n: number): string => (n < 10 ? `0${n}` : String(n));

/** Schaltet die Erinnerung einer einzelnen Session um (nur für diese Sitzung). */
export function useReminderToggles(initial: Record<string, boolean> = {}) {
  const [overrides, setOverrides] = useState<Record<string, boolean>>(initial);
  useEffect(() => {
    setOverrides(initial);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(initial)]);
  const toggle = (session: Session) =>
    setOverrides((prev) => ({ ...prev, [session.uid]: !(prev[session.uid] ?? session.reminderEnabled) }));
  return { overrides, toggle, setOverrides };
}

const styles = StyleSheet.create({
  cardDone: { opacity: 0.55 },
  header: { flexDirection: 'row', gap: spacing.md, alignItems: 'flex-start' },
  round: {
    color: colors.textFaint,
    fontSize: fonts.tiny,
    fontWeight: '700',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },
  raceName: { color: colors.text, fontSize: fonts.subtitle, fontWeight: '800', marginTop: 2 },
  place: { color: colors.textDim, fontSize: fonts.small, marginTop: 2 },
  headerRight: { alignItems: 'flex-end', gap: 3 },
  date: { color: colors.textDim, fontSize: fonts.small, fontWeight: '600', marginTop: 4 },
  raceTime: { color: colors.text, fontSize: fonts.small, fontVariant: ['tabular-nums'] },
  list: { marginTop: spacing.md, borderTopWidth: 1, borderTopColor: colors.borderSoft, paddingTop: spacing.sm },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.sm,
    gap: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderSoft,
  },
  rowPast: { opacity: 0.5 },
  timeCol: { width: 46, alignItems: 'flex-start' },
  time: { color: colors.text, fontSize: fonts.body, fontWeight: '800', fontVariant: ['tabular-nums'] },
  day: { color: colors.textFaint, fontSize: fonts.tiny },
  midCol: { flex: 1 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  icon: { fontSize: fonts.small },
  title: { color: colors.text, fontSize: fonts.body, fontWeight: '600', flexShrink: 1 },
  metaRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 4, marginTop: 2 },
  meta: { color: colors.textDim, fontSize: fonts.tiny },
  metaHot: { color: colors.accent, fontWeight: '700' },
  dim: { color: colors.textDim },
  bell: {
    width: 34,
    height: 34,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.bgElevated,
    borderWidth: 1,
    borderColor: colors.borderSoft,
  },
  bellOn: { backgroundColor: colors.accentSoft, borderColor: colors.accent },
  bellText: { fontSize: fonts.body },
  bellTextOn: { fontSize: fonts.body },
  hint: { color: colors.textFaint, fontSize: fonts.tiny, marginTop: spacing.sm },
});
