/**
 * Timing-Tower der Pitwall – Spaltenaufbau wie die Web-Tabelle:
 * P (+Platzgewinn) · # · Fahrer · Lücke · Int · Letzte · Beste · S1 S2 S3 ·
 * Mini-Sektoren · Reifen · Status. Am iPhone horizontal wischbar.
 */

import React from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';

import {
  badgeColors,
  CLS_COLOR,
  MINI_COLOR,
  miniCls,
  tyreColor,
  tyreLetter,
} from '../../lib/pitwall/format';
import type { PDriver, PitwallState } from '../../lib/pitwall/types';
import { colors, fonts, radius } from '../../theme';

const W = {
  pos: 40,
  num: 30,
  drv: 118,
  gap: 62,
  int: 62,
  last: 76,
  best: 76,
  sec: 58,
  mini: 40,
  tyre: 46,
  status: 66,
};

function clsColor(cls: string): string | undefined {
  return CLS_COLOR[cls];
}

function GainBadge({ d }: { d: PDriver }) {
  if (!d.grid || !d.pos || d.grid === d.pos) return null;
  const g = d.grid - d.pos;
  return (
    <Text style={[styles.gain, { color: g > 0 ? colors.green : colors.red }]}>
      {g > 0 ? '▲' : '▼'}
      {Math.abs(g)}
    </Text>
  );
}

function MiniDots({ mini }: { mini: number[] }) {
  if (!mini.length) return <View style={{ width: W.mini }} />;
  return (
    <View style={[styles.miniWrap, { width: W.mini }]}>
      {mini.slice(0, 10).map((m, i) => (
        <View key={i} style={[styles.miniBar, { backgroundColor: MINI_COLOR[miniCls(m)] || '#262c44' }]} />
      ))}
    </View>
  );
}

function Row({ d, sel, onOpen }: { d: PDriver; sel: boolean; onOpen: (n: number) => void }) {
  const out = ['DNF', 'STOP', 'OUT'].includes(d.status);
  const badge = badgeColors(d.status);
  return (
    <TouchableOpacity
      onPress={() => onOpen(d.num)}
      activeOpacity={0.6}
      style={[styles.row, sel ? styles.rowSel : null, out ? { opacity: 0.55 } : null]}
    >
      <View style={[styles.cell, { width: W.pos }]}>
        <Text style={styles.pos}>{d.pos ?? ''}</Text>
        <GainBadge d={d} />
      </View>
      <View style={[styles.cell, { width: W.num, borderLeftWidth: 3, borderLeftColor: d.color }]}>
        <Text style={styles.num}>{d.num}</Text>
      </View>
      <View style={[styles.cellCol, { width: W.drv }]}>
        <View style={styles.drvLine}>
          <Text style={styles.tla}>{d.tla || `#${d.num}`}</Text>
          {!!d.penalty && <Text style={styles.pen}>{d.penalty}</Text>}
        </View>
        <Text style={styles.team} numberOfLines={1}>
          {d.team}
        </Text>
      </View>
      <Text style={[styles.cellText, { width: W.gap }]}>{d.gap || ''}</Text>
      <Text style={[styles.cellText, { width: W.int }]}>{d.interval || ''}</Text>
      <Text style={[styles.cellText, { width: W.last, color: clsColor(d.lastCls) || colors.text }]}>
        {d.last || ''}
      </Text>
      <Text style={[styles.cellText, { width: W.best, color: clsColor(d.bestCls) || colors.text, fontWeight: d.fastest ? '800' : '500' }]}>
        {d.best || ''}
        {d.fastest ? '★' : ''}
      </Text>
      {(d.sectors ?? []).map((s, i) => (
        <Text key={i} style={[styles.cellText, { width: W.sec, color: clsColor(s.cls) || '#c6cbdd' }]}>
          {s.v || '–'}
        </Text>
      ))}
      <MiniDots mini={d.sectors[0]?.mini ?? []} />
      <View style={[styles.cell, { width: W.tyre }]}>
        {d.tyre?.compound ? (
          <View style={styles.tyreWrap}>
            <View style={[styles.tyreDot, { backgroundColor: tyreColor(d.tyre.compound) }]}>
              <Text style={[styles.tyreLetter, { color: tyreColor(d.tyre.compound) === '#ececec' || tyreColor(d.tyre.compound) === '#ffd500' || tyreColor(d.tyre.compound) === '#3ee06f' ? '#111' : '#fff' }]}>
                {tyreLetter(d.tyre.compound)}
              </Text>
            </View>
            <Text style={styles.tyreAge}>{d.tyre.age}</Text>
          </View>
        ) : null}
      </View>
      <View style={[styles.cell, { width: W.status }]}>
        {badge ? (
          <View style={[styles.badge, { backgroundColor: badge.bg }]}>
            <Text style={[styles.badgeText, { color: badge.fg }]}>{d.status}</Text>
          </View>
        ) : null}
      </View>
    </TouchableOpacity>
  );
}

export function TimingTower({
  state,
  selNum,
  onOpen,
}: {
  state: PitwallState;
  selNum: number | null;
  onOpen: (n: number) => void;
}) {
  const head = (label: string, w: number, key?: string) => (
    <Text key={key ?? label} style={[styles.th, { width: w }]}>
      {label}
    </Text>
  );
  return (
    <View style={styles.box}>
      <View style={styles.head}>
        <Text style={styles.headTitle}>TIMING</Text>
        <Text style={styles.headSub} numberOfLines={1}>
          {[state.session.circuit, state.weather?.track != null ? `Strecke ${state.weather.track}°C` : '']
            .filter(Boolean)
            .join(' · ')}
        </Text>
      </View>
      <View style={styles.legend}>
        <View style={styles.legendItem}>
          <View style={[styles.lg, { backgroundColor: CLS_COLOR.purple }]} />
          <Text style={styles.legendText}>Sessionbestzeit</Text>
        </View>
        <View style={styles.legendItem}>
          <View style={[styles.lg, { backgroundColor: CLS_COLOR.green }]} />
          <Text style={styles.legendText}>Pers. Bestzeit</Text>
        </View>
        <View style={styles.legendItem}>
          <View style={[styles.lg, { backgroundColor: CLS_COLOR.yellow }]} />
          <Text style={styles.legendText}>Verlangsamung</Text>
        </View>
      </View>
      {state.drivers.length === 0 ? (
        <View style={styles.empty}>
          <Text style={styles.emptyText}>
            {state.mode === 'error'
              ? 'Keine Live-Daten – der Feed meldet einen Fehler. Es wird automatisch neu verbunden …'
              : 'Keine Timing-Daten – Feed verbindet bzw. wartet auf die nächste Session …'}
          </Text>
        </View>
      ) : (
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <View>
            <View style={styles.rowHead}>
              {head('P', W.pos)}
              {head('#', W.num)}
              {head('Fahrer', W.drv)}
              {head('Lücke', W.gap)}
              {head('Int.', W.int)}
              {head('Letzte', W.last)}
              {head('Beste', W.best)}
              {head('S1', W.sec, 's1')}
              {head('S2', W.sec, 's2')}
              {head('S3', W.sec, 's3')}
              {head('Mini', W.mini)}
              {head('Reifen', W.tyre)}
              {head('Status', W.status)}
            </View>
            {state.drivers.map((d) => (
              <Row key={d.num} d={d} sel={selNum === d.num} onOpen={onOpen} />
            ))}
          </View>
        </ScrollView>
      )}
      <Text style={styles.foot}>
        {state.mode === 'error' && state.feed.error
          ? `Feed-Fehler: ${state.feed.error} – automatischer Neustart läuft.`
          : state.mode === 'demo'
            ? 'Demo-Modus: aufgezeichnete Daten – Live-Modus startet automatisch zur nächsten Session.'
            : state.mode === 'live' && !state.feed.hasPosition
              ? 'Streckenkarte momentan ohne GPS-Daten – sie erscheint, sobald der Feed Positionen liefert.'
              : 'Tipp auf eine Zeile = Fahrer-Details · Feed: ' + state.feed.state}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    backgroundColor: colors.card,
    borderColor: colors.borderSoft,
    borderWidth: 1,
    borderRadius: radius.md,
    overflow: 'hidden',
  },
  head: { flexDirection: 'row', alignItems: 'baseline', gap: 8, padding: 10, paddingBottom: 4 },
  headTitle: { color: colors.text, fontWeight: '900', fontSize: fonts.body, letterSpacing: 1 },
  headSub: { color: colors.textFaint, fontSize: fonts.tiny, flexShrink: 1 },
  legend: { flexDirection: 'row', gap: 12, paddingHorizontal: 10, paddingBottom: 8, flexWrap: 'wrap' },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  lg: { width: 8, height: 8, borderRadius: 2 },
  legendText: { color: colors.textFaint, fontSize: 10 },
  empty: { padding: 24, alignItems: 'center' },
  emptyText: { color: colors.textDim, fontSize: fonts.small, textAlign: 'center', lineHeight: 20 },
  rowHead: {
    flexDirection: 'row',
    borderBottomWidth: 1,
    borderBottomColor: colors.borderSoft,
    backgroundColor: colors.bgElevated,
  },
  th: {
    color: colors.textFaint,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
    paddingVertical: 6,
    paddingRight: 4,
    textAlign: 'right',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 40,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderSoft,
  },
  rowSel: { backgroundColor: colors.cardActive },
  cell: { alignItems: 'center', justifyContent: 'center', flexDirection: 'row' },
  cellCol: { paddingHorizontal: 4, justifyContent: 'center' },
  cellText: {
    color: colors.text,
    fontSize: 11.5,
    fontVariant: ['tabular-nums'],
    textAlign: 'right',
    paddingRight: 6,
  },
  pos: { color: colors.text, fontWeight: '800', fontSize: 13, fontVariant: ['tabular-nums'] },
  gain: { fontSize: 8.5, fontWeight: '800', marginLeft: 2 },
  num: { color: '#aab1c9', fontSize: 11, fontVariant: ['tabular-nums'] },
  drvLine: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  tla: { color: colors.text, fontWeight: '800', fontSize: 12, letterSpacing: 0.5 },
  pen: { color: colors.yellow, fontSize: 9, fontWeight: '800' },
  team: { color: colors.textFaint, fontSize: 9.5 },
  miniWrap: { flexDirection: 'row', gap: 1.5, alignItems: 'center', justifyContent: 'center' },
  miniBar: { width: 3.5, height: 13, borderRadius: 1.5 },
  tyreWrap: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  tyreDot: {
    width: 16,
    height: 16,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: '#ffffff55',
  },
  tyreLetter: { fontSize: 9, fontWeight: '900' },
  tyreAge: { color: '#aab1c9', fontSize: 11, fontVariant: ['tabular-nums'] },
  badge: { borderRadius: 5, paddingHorizontal: 5, paddingVertical: 2 },
  badgeText: { fontSize: 8.5, fontWeight: '900', letterSpacing: 0.7 },
  foot: {
    color: colors.textFaint,
    fontSize: 10.5,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderTopWidth: 1,
    borderTopColor: colors.borderSoft,
  },
});
