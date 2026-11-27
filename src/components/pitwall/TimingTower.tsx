/**
 * Timing-Tower der Pitwall – Spaltenaufbau wie die Web-Tabelle:
 * P (+Platzgewinn) · # · Fahrer · Lücke · Int · Letzte · Beste · S1 S2 S3 ·
 * Mini-Sektoren · Reifen · Status. Am iPhone horizontal wischbar.
 *
 * Im Querformat (und bei „Timing groß") kommen dieselben Daten größer heraus:
 * Breiten, Schriften, Zeilenhöhe und Mini-Balken steuert src/lib/pitwall/layout.ts,
 * bei sehr viel Breite zusätzlich die Geschwindigkeitsfallen als eigene Spalten.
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
import { SPEED_TRAPS, towerMetrics, type Orientation, type TowerMetrics } from '../../lib/pitwall/layout';
import type { PDriver, PitwallState } from '../../lib/pitwall/types';
import { colors, fonts, radius } from '../../theme';

function clsColor(cls: string): string | undefined {
  return CLS_COLOR[cls];
}

function GainBadge({ d, m }: { d: PDriver; m: TowerMetrics }) {
  if (!d.grid || !d.pos || d.grid === d.pos) return null;
  const g = d.grid - d.pos;
  return (
    <Text style={[styles.gain, { color: g > 0 ? colors.green : colors.red, fontSize: m.font.gain }]}>
      {g > 0 ? '▲' : '▼'}
      {Math.abs(g)}
    </Text>
  );
}

function MiniDots({ mini, m }: { mini: number[]; m: TowerMetrics }) {
  if (!mini.length) return <View style={{ width: m.columns.mini }} />;
  return (
    <View style={[styles.miniWrap, { width: m.columns.mini }]}>
      {mini.slice(0, m.miniBars).map((v, i) => (
        <View
          key={i}
          style={[
            styles.miniBar,
            { width: m.miniBar.w, height: m.miniBar.h, backgroundColor: MINI_COLOR[miniCls(v)] || '#262c44' },
          ]}
        />
      ))}
    </View>
  );
}

/** Beste gemessene Geschwindigkeit je Falle – fehlt sie, gilt der aktuelle Wert. */
function speedOf(d: PDriver, trap: string): string {
  const best = d.bestSpeeds && d.bestSpeeds[trap];
  if (best != null && best !== '') return String(best);
  const now = d.speeds && d.speeds[trap];
  return now != null && now !== '' ? String(now) : '';
}

function Row({ d, sel, onOpen, m }: { d: PDriver; sel: boolean; onOpen: (n: number) => void; m: TowerMetrics }) {
  const out = ['DNF', 'STOP', 'OUT'].includes(d.status);
  const badge = badgeColors(d.status);
  const c = m.columns;
  const tyreCol = d.tyre?.compound ? tyreColor(d.tyre.compound) : '';
  const darkTyre = tyreCol === '#ececec' || tyreCol === '#ffd500' || tyreCol === '#3ee06f';
  return (
    <TouchableOpacity
      onPress={() => onOpen(d.num)}
      activeOpacity={0.6}
      style={[styles.row, { minHeight: m.rowHeight }, sel ? styles.rowSel : null, out ? { opacity: 0.55 } : null]}
    >
      <View style={[styles.cell, { width: c.pos }]}>
        <Text style={[styles.pos, { fontSize: m.font.pos }]}>{d.pos ?? ''}</Text>
        <GainBadge d={d} m={m} />
      </View>
      <View style={[styles.cell, { width: c.num, borderLeftWidth: 3, borderLeftColor: d.color }]}>
        <Text style={[styles.num, { fontSize: m.font.cell - 0.5 }]}>{d.num}</Text>
      </View>
      <View style={[styles.cellCol, { width: c.drv }]}>
        <View style={styles.drvLine}>
          <Text style={[styles.tla, { fontSize: m.font.tla }]}>{d.tla || `#${d.num}`}</Text>
          {!!d.penalty && <Text style={[styles.pen, { fontSize: m.font.gain + 0.5 }]}>{d.penalty}</Text>}
        </View>
        {m.showTeam && (
          <Text style={[styles.team, { fontSize: m.font.team }]} numberOfLines={1}>
            {d.team}
          </Text>
        )}
      </View>
      <Text style={[styles.cellText, { width: c.gap, fontSize: m.font.cell }]}>{d.gap || ''}</Text>
      <Text style={[styles.cellText, { width: c.int, fontSize: m.font.cell }]}>{d.interval || ''}</Text>
      <Text style={[styles.cellText, { width: c.last, fontSize: m.font.cell, color: clsColor(d.lastCls) || colors.text }]}>
        {d.last || ''}
      </Text>
      <Text
        style={[
          styles.cellText,
          {
            width: c.best,
            fontSize: m.font.cell,
            color: clsColor(d.bestCls) || colors.text,
            fontWeight: d.fastest ? '800' : '500',
          },
        ]}
      >
        {d.best || ''}
        {d.fastest ? '★' : ''}
      </Text>
      {(d.sectors ?? []).map((s, i) => (
        <Text key={i} style={[styles.cellText, { width: c.sec, fontSize: m.font.cell, color: clsColor(s.cls) || '#c6cbdd' }]}>
          {s.v || '–'}
        </Text>
      ))}
      <MiniDots mini={d.sectors?.[0]?.mini ?? []} m={m} />
      <View style={[styles.cell, { width: c.tyre }]}>
        {d.tyre?.compound ? (
          <View style={styles.tyreWrap}>
            <View
              style={[
                styles.tyreDot,
                { width: m.tyreDot, height: m.tyreDot, borderRadius: m.tyreDot / 2, backgroundColor: tyreCol },
              ]}
            >
              <Text style={[styles.tyreLetter, { color: darkTyre ? '#111' : '#fff', fontSize: m.font.gain + 0.5 }]}>
                {tyreLetter(d.tyre.compound)}
              </Text>
            </View>
            <Text style={[styles.tyreAge, { fontSize: m.font.tyre }]}>{d.tyre.age}</Text>
          </View>
        ) : null}
      </View>
      {m.showSpeeds &&
        SPEED_TRAPS.map((trap) => (
          <Text key={trap} style={[styles.cellText, { width: c.speed, fontSize: m.font.cell, color: '#c6cbdd' }]}>
            {speedOf(d, trap)}
          </Text>
        ))}
      <View style={[styles.cell, { width: c.status }]}>
        {badge ? (
          <View style={[styles.badge, { backgroundColor: badge.bg }]}>
            <Text style={[styles.badgeText, { color: badge.fg, fontSize: m.font.gain }]}>{d.status}</Text>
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
  layout = 'portrait',
  availWidth = 0,
  focus = false,
}: {
  state: PitwallState;
  selNum: number | null;
  onOpen: (n: number) => void;
  layout?: Orientation;
  availWidth?: number;
  focus?: boolean;
}) {
  const sectors = state.drivers.reduce((n, d) => Math.max(n, (d.sectors ?? []).length), 0) || 3;
  const m = towerMetrics(layout, { availWidth, focus, sectors });
  const c = m.columns;
  const head = (label: string, w: number, key?: string) => (
    <Text key={key ?? label} style={[styles.th, { width: w, fontSize: m.font.th }]}>
      {label}
    </Text>
  );
  const footHint = m.fits
    ? ''
    : layout === 'landscape'
      ? ' · nach links wischen für weitere Spalten'
      : ' · Querformat zeigt mehr Spalten auf einmal';
  return (
    <View style={styles.box}>
      {m.showHead && (
        <View style={styles.head}>
          <Text style={[styles.headTitle, layout === 'landscape' ? { fontSize: fonts.body + 1 } : null]}>TIMING</Text>
          <Text style={styles.headSub} numberOfLines={1}>
            {[state.session.circuit, state.weather?.track != null ? `Strecke ${state.weather.track}°C` : '']
              .filter(Boolean)
              .join(' · ')}
          </Text>
        </View>
      )}
      {m.showLegend && (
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
      )}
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
              {head('P', c.pos)}
              {head('#', c.num)}
              {head('Fahrer', c.drv)}
              {head('Lücke', c.gap)}
              {head('Int.', c.int)}
              {head('Letzte', c.last)}
              {head('Beste', c.best)}
              {Array.from({ length: sectors }, (_, i) => head(`S${i + 1}`, c.sec, `s${i + 1}`))}
              {head('Mini', c.mini)}
              {head('Reifen', c.tyre)}
              {m.showSpeeds && SPEED_TRAPS.map((t) => head(t, c.speed, `sp-${t}`))}
              {head('Status', c.status)}
            </View>
            {state.drivers.map((d) => (
              <Row key={d.num} d={d} sel={selNum === d.num} onOpen={onOpen} m={m} />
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
              : 'Tipp auf eine Zeile = Fahrer-Details · Feed: ' + state.feed.state + footHint}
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
    borderBottomWidth: 1,
    borderBottomColor: colors.borderSoft,
  },
  rowSel: { backgroundColor: colors.cardActive },
  cell: { alignItems: 'center', justifyContent: 'center', flexDirection: 'row' },
  cellCol: { paddingHorizontal: 4, justifyContent: 'center' },
  cellText: {
    color: colors.text,
    fontVariant: ['tabular-nums'],
    textAlign: 'right',
    paddingRight: 6,
  },
  pos: { color: colors.text, fontWeight: '800', fontVariant: ['tabular-nums'] },
  gain: { fontWeight: '800', marginLeft: 2 },
  num: { color: '#aab1c9', fontVariant: ['tabular-nums'] },
  drvLine: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  tla: { color: colors.text, fontWeight: '800', letterSpacing: 0.5 },
  pen: { color: colors.yellow, fontWeight: '800' },
  team: { color: colors.textFaint },
  miniWrap: { flexDirection: 'row', gap: 1.5, alignItems: 'center', justifyContent: 'center' },
  miniBar: { borderRadius: 1.5 },
  tyreWrap: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  tyreDot: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: '#ffffff55',
  },
  tyreLetter: { fontWeight: '900' },
  tyreAge: { color: '#aab1c9', fontVariant: ['tabular-nums'] },
  badge: { borderRadius: 5, paddingHorizontal: 5, paddingVertical: 2 },
  badgeText: { fontWeight: '900', letterSpacing: 0.7 },
  foot: {
    color: colors.textFaint,
    fontSize: 10.5,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderTopWidth: 1,
    borderTopColor: colors.borderSoft,
  },
});
