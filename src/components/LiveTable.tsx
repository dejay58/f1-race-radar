/**
 * Live-Tabelle – für das iPhone-Format auf zwei Zeilen pro Fahrer aufgebaut:
 *   Zeile 1: Position · Kürzel · Name · Abstand
 *   Zeile 2: Sektoren · Reifen · Runde · letzte/beste Runde · Status
 */

import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import type { LiveRow, LiveSnapshot } from '../lib/liveTiming';
import { colors, fonts, radius, sectorColor, spacing, trackStatusInfo, tyreColor, tyreShort } from '../theme';
import { Chip, StatusDot } from './ui';

function teamColorHex(row: LiveRow): string {
  const c = String(row.teamColour ?? '').replace('#', '');
  if (/^[0-9a-fA-F]{6}$/.test(c)) return `#${c}`;
  return colors.textFaint;
}

function statusTags(row: LiveRow): Array<{ label: string; color: string }> {
  const tags: Array<{ label: string; color: string }> = [];
  if (row.retired) tags.push({ label: 'AUS', color: colors.red });
  else if (row.stopped) tags.push({ label: 'GESTOPPT', color: colors.red });
  if (row.inPit) tags.push({ label: 'BOX', color: colors.yellow });
  if (row.knockedOut) tags.push({ label: 'Q-K.O.', color: colors.orange });
  if (row.bestLapValid === false) tags.push({ label: 'ZEIT GESTRICHEN', color: colors.purple });
  return tags;
}

export function LiveRowCard({ row }: { row: LiveRow }) {
  const accent = teamColorHex(row);
  const tags = statusTags(row);
  const leader = String(row.position ?? '').trim() === '1';
  const intervalValue =
    row.interval && typeof row.interval === 'object' && 'Value' in row.interval
      ? (row.interval as { Value?: string | number | null }).Value
      : null;

  return (
    <View style={[styles.row, leader ? styles.rowLeader : null]}>
      <View style={[styles.posBar, { backgroundColor: accent }]} />
      <View style={styles.posCol}>
        <Text style={[styles.pos, leader ? styles.posLeader : null]}>{row.position ?? '–'}</Text>
      </View>

      <View style={styles.main}>
        <View style={styles.line1}>
          <Text style={styles.code}>{row.code || `#${row.number}`}</Text>
          <Text style={styles.name} numberOfLines={1}>
            {row.name}
          </Text>
          {tags.map((t) => (
            <Chip key={t.label} label={t.label} color={t.color} small />
          ))}
        </View>

        <View style={styles.line2}>
          {row.sectors.map((s) => (
            <Text key={s.index} style={[styles.sector, { color: sectorColor(s.personalBest, s.value) }]}>
              {s.index}:{s.value ? String(s.value).replace(/^0:/, '') : '–'}
            </Text>
          ))}
          <View style={[styles.tyre, { borderColor: tyreColor(row.tyre?.compound) }]}>
            <Text style={[styles.tyreText, { color: tyreColor(row.tyre?.compound) }]}>
              {tyreShort(row.tyre?.compound)}
            </Text>
            {row.tyre?.tyresAge != null && (
              <Text style={styles.tyreAge}>{row.tyre.tyresAge}</Text>
            )}
          </View>
        </View>

        <View style={styles.line3}>
          <Text style={styles.meta}>Rd {row.laps ?? '–'}</Text>
          {!!row.lastLap && <Text style={styles.meta}>Letzte {String(row.lastLap).replace(/^0:/, '')}</Text>}
          {!!row.bestLap && <Text style={[styles.meta, styles.best]}>Best {String(row.bestLap).replace(/^0:/, '')}</Text>}
          {!!row.speeds?.st && <Text style={styles.meta}>{row.speeds.st} km/h</Text>}
        </View>
      </View>

      <View style={styles.gapCol}>
        {leader ? (
          <Text style={styles.leader}>FÜHRT</Text>
        ) : (
          <>
            <Text style={styles.gap}>{row.gapToLeader ? `+${row.gapToLeader}` : '–'}</Text>
            {!!intervalValue && <Text style={styles.interval}>+{intervalValue}</Text>}
          </>
        )}
      </View>
    </View>
  );
}

export function LiveHeader({ snap }: { snap: LiveSnapshot }) {
  const status = trackStatusInfo(snap.trackStatus);
  const isLive = snap.connection.connected;
  const dotColor = isLive ? colors.green : snap.connection.status === 'verbinde' ? colors.yellow : colors.textFaint;
  const secs = snap.connection.lastMessageAt ? Math.round((Date.now() - snap.connection.lastMessageAt) / 1000) : null;

  return (
    <View style={styles.header}>
      <View style={styles.headerRow}>
        <StatusDot color={dotColor} pulse={isLive} />
        <Text style={styles.headerStatus}>
          {snap.connection.status === 'live'
            ? snap.connection.mode === 'fallback'
              ? 'LIVE (über eigenen Server)'
              : 'LIVE'
            : snap.connection.status === 'verbinde'
              ? 'VERBINDE…'
              : snap.connection.status === 'blockiert'
                ? 'BLOCKIERT'
                : snap.connection.status === 'fehler'
                  ? 'FEHLER'
                  : 'AUS'}
          {isLive && secs != null ? ` · vor ${secs} s` : ''}
        </Text>
        <Chip label={status.label} color={status.color} filled small />
        {!!snap.lap.current && (
          <Text style={styles.lap}>
            Runde {snap.lap.current}/{snap.lap.total ?? '?'}
          </Text>
        )}
      </View>

      {!!snap.session.name || !!snap.session.circuit ? (
        <Text style={styles.sessionName} numberOfLines={1}>
          {[snap.session.name, snap.session.circuit, snap.session.country].filter(Boolean).join(' · ')}
        </Text>
      ) : null}

      <View style={styles.weatherRow}>
        {!!snap.clock.remaining && <Text style={styles.weather}>⏱ Rest {snap.clock.remaining}</Text>}
        {snap.weather.airTemp != null && <Text style={styles.weather}>Luft {snap.weather.airTemp}°C</Text>}
        {snap.weather.trackTemp != null && <Text style={styles.weather}>Asphalt {snap.weather.trackTemp}°C</Text>}
        {snap.weather.humidity != null && <Text style={styles.weather}>💧 {snap.weather.humidity}%</Text>}
        {snap.weather.windSpeed != null && <Text style={styles.weather}>🌬 {snap.weather.windSpeed} m/s</Text>}
        {snap.weather.rainfall ? <Text style={[styles.weather, { color: colors.blue }]}>🌧 Regen</Text> : null}
      </View>

      {!!snap.connection.detail && (
        <Text style={styles.detail} numberOfLines={2}>
          {snap.connection.detail}
        </Text>
      )}
    </View>
  );
}

export function LiveTable({ snap }: { snap: LiveSnapshot }) {
  if (!snap.rows.length) {
    return (
      <View style={styles.empty}>
        <Text style={styles.emptyTitle}>Keine Live-Daten</Text>
        <Text style={styles.emptyText}>
          Sobald eine Session läuft, verbindet sich die App direkt vom iPhone mit dem
          offiziellen Timing-Feed. Außerhalb einer Session gibt es nichts zu zeigen.
        </Text>
      </View>
    );
  }

  return (
    <View>
      {snap.rows.map((row) => (
        <LiveRowCard key={row.number} row={row} />
      ))}
    </View>
  );
}

export function RaceControlList({ snap }: { snap: LiveSnapshot }) {
  if (!snap.raceControl.length) return null;
  return (
    <ScrollView style={styles.rcBox} nestedScrollEnabled horizontal={false}>
      {snap.raceControl.slice(0, 12).map((m, i) => (
        <View key={`${m.time}-${i}`} style={styles.rcRow}>
          {!!m.flag && <Chip label={String(m.flag)} color={m.flag === 'CLEAR' ? colors.green : colors.yellow} small />}
          <Text style={styles.rcCategory}>{String(m.category ?? '')}</Text>
          <Text style={styles.rcMessage} numberOfLines={2}>
            {m.driverNumber ? `#${m.driverNumber} · ` : ''}
            {String(m.message ?? '')}
          </Text>
        </View>
      ))}
    </ScrollView>
  );
}

export function TeamRadioList({ snap }: { snap: LiveSnapshot }) {
  if (!snap.teamRadio.length) return null;
  const codes = new Map(snap.rows.map((r) => [r.number, r.code]));
  return (
    <View>
      {snap.teamRadio.slice(0, 8).map((r, i) => (
        <View key={`${r.time}-${i}`} style={styles.radioRow}>
          <Text style={styles.radioCode}>{(r.driverNumber && codes.get(String(r.driverNumber))) || r.driverNumber || '?'}</Text>
          <Text style={styles.radioText}>📻 Funkspruch{r.recordingUrl ? ' (Audio verfügbar)' : ''}</Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    backgroundColor: colors.card,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderSoft,
    padding: spacing.lg,
    marginBottom: spacing.md,
  },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexWrap: 'wrap' },
  headerStatus: { color: colors.text, fontSize: fonts.body, fontWeight: '800', letterSpacing: 0.5 },
  lap: { color: colors.textDim, fontSize: fonts.small, marginLeft: 'auto' },
  sessionName: { color: colors.textDim, fontSize: fonts.small, marginTop: spacing.sm },
  weatherRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md, marginTop: spacing.sm },
  weather: { color: colors.textFaint, fontSize: fonts.tiny },
  detail: { color: colors.textFaint, fontSize: fonts.tiny, marginTop: spacing.sm, fontStyle: 'italic' },

  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: colors.card,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderSoft,
    marginBottom: spacing.sm,
    overflow: 'hidden',
    paddingRight: spacing.md,
  },
  rowLeader: { borderColor: colors.accent, backgroundColor: colors.cardActive },
  posBar: { width: 4, alignSelf: 'stretch' },
  posCol: { width: 40, alignItems: 'center', paddingTop: spacing.md },
  pos: { color: colors.text, fontSize: 20, fontWeight: '800', fontVariant: ['tabular-nums'] },
  posLeader: { color: colors.accent },
  main: { flex: 1, paddingVertical: spacing.sm + 2, gap: 3 },
  line1: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  code: { color: colors.text, fontSize: fonts.body, fontWeight: '800', letterSpacing: 0.5 },
  name: { color: colors.textDim, fontSize: fonts.small, flexShrink: 1 },
  line2: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  sector: { fontSize: fonts.tiny, fontVariant: ['tabular-nums'], fontWeight: '600' },
  tyre: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1.5,
    borderRadius: radius.pill,
    paddingHorizontal: 6,
    paddingVertical: 1,
    gap: 3,
  },
  tyreText: { fontSize: fonts.tiny, fontWeight: '800' },
  tyreAge: { color: colors.textFaint, fontSize: fonts.tiny },
  line3: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  meta: { color: colors.textFaint, fontSize: fonts.tiny, fontVariant: ['tabular-nums'] },
  best: { color: colors.purple, fontWeight: '700' },
  gapCol: { alignItems: 'flex-end', paddingTop: spacing.md, minWidth: 66 },
  gap: { color: colors.text, fontSize: fonts.small, fontWeight: '700', fontVariant: ['tabular-nums'] },
  interval: { color: colors.textFaint, fontSize: fonts.tiny, fontVariant: ['tabular-nums'] },
  leader: { color: colors.accent, fontSize: fonts.tiny, fontWeight: '800' },

  empty: { padding: spacing.xl, alignItems: 'center' },
  emptyTitle: { color: colors.text, fontSize: fonts.subtitle, fontWeight: '700', marginBottom: spacing.sm },
  emptyText: { color: colors.textDim, fontSize: fonts.small, textAlign: 'center', lineHeight: 20 },

  rcBox: { maxHeight: 220 },
  rcRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderSoft,
  },
  rcCategory: { color: colors.textFaint, fontSize: fonts.tiny, width: 78 },
  rcMessage: { color: colors.text, fontSize: fonts.small, flex: 1 },
  radioRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.sm },
  radioCode: { color: colors.text, fontSize: fonts.body, fontWeight: '800', width: 40 },
  radioText: { color: colors.textDim, fontSize: fonts.small },
});
