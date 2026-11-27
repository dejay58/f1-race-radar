/**
 * Fahrer-Details wie im Web-Modal: Kennzahl-Kacheln, Speedtraps, Sektoren
 * der letzten Runde, Telemetrie-Balken und Stint-Historie.
 */

import React from 'react';
import { Image, Modal, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';

import { CLS_COLOR, contrastText, tyreColor, tyreLetter } from '../../lib/pitwall/format';
import type { PDriver } from '../../lib/pitwall/types';
import { colors, fonts, radius, spacing } from '../../theme';

function DCell({ k, v, cls }: { k: string; v: string; cls?: string }) {
  return (
    <View style={styles.cell}>
      <Text style={styles.cellK}>{k}</Text>
      <Text style={[styles.cellV, cls ? { color: CLS_COLOR[cls], fontWeight: '700' } : null]}>{v}</Text>
    </View>
  );
}

function Bar({ label, value, max, unit, brake }: { label: string; value: string; max: number; unit: string; brake?: boolean }) {
  const n = parseFloat(value);
  const pct = Number.isFinite(n) ? Math.min(100, Math.round((n / max) * 100)) : 0;
  return (
    <View style={styles.teleRow}>
      <Text style={styles.teleV}>{value}</Text>
      <Text style={styles.teleU}>{unit}</Text>
      <View style={styles.barBox}>
        <View style={[styles.barFill, { width: `${pct}%`, backgroundColor: brake ? colors.red : colors.accent }]} />
      </View>
      <Text style={styles.teleL}>{label}</Text>
    </View>
  );
}

export function DriverModal({
  d,
  onClose,
  sheet,
}: {
  d: PDriver | null;
  onClose: () => void;
  /**
   * Querformat: schmalere, zentrierte Karte statt Vollbreite – sonst wäre das
   * Modal breiter als hoch und die Zeilen würden unnötig lang. Werte liefert
   * sheetSize() aus src/lib/pitwall/layout.ts.
   */
  sheet?: { width: number; maxHeight: number; centered: boolean };
}) {
  const wide = !!sheet?.centered;
  return (
    <Modal visible={!!d} transparent animationType="slide" onRequestClose={onClose}>
      <View style={[styles.backdrop, wide && styles.backdropWide]}>
        <View style={[styles.sheet, wide ? styles.sheetWide : null, wide && sheet ? { width: sheet.width, maxHeight: sheet.maxHeight } : null]}>
          <View style={styles.head}>
            <Text style={styles.headTitle}>Fahrer {d?.num ?? ''}</Text>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
              <Text style={styles.closeText}>✕</Text>
            </TouchableOpacity>
          </View>
          <ScrollView showsVerticalScrollIndicator={false}>
            {d && (
              <View style={styles.body}>
                <View style={styles.hero}>
                  <Text style={[styles.heroNum, { color: d.color }]}>{d.num}</Text>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.heroTla}>{d.tla}</Text>
                    <Text style={styles.heroName}>{d.fullName || d.name}</Text>
                    <View style={[styles.heroTeam, { backgroundColor: d.color }]}>
                      <Text style={[styles.heroTeamText, { color: contrastText(d.color) }]}>{d.team}</Text>
                    </View>
                  </View>
                  {!!d.headshot && (
                    <Image source={{ uri: d.headshot }} style={styles.heroImg} resizeMode="contain" />
                  )}
                </View>

                <View style={styles.grid}>
                  <DCell k="Position" v={d.pos != null ? String(d.pos) : '–'} />
                  <DCell k="Startplatz" v={d.grid != null ? String(d.grid) : '–'} />
                  <DCell k="Lücke" v={d.gap || '–'} />
                  <DCell k="Bestzeit" v={d.best || '–'} cls={d.bestCls} />
                  <DCell k="Letzte Runde" v={d.last || '–'} cls={d.lastCls} />
                  <DCell
                    k="Reifen"
                    v={d.tyre?.compound ? `${d.tyre.compound} · ${d.tyre.age} Runden` : '–'}
                  />
                  <DCell k="Status" v={d.status || 'On Track'} />
                </View>

                {Object.keys(d.speeds ?? {}).length > 0 && (
                  <>
                    <Text style={styles.sec}>GESCHWINDIGKEITSFALLEN</Text>
                    <View style={styles.grid}>
                      {Object.keys(d.speeds ?? {}).map((k) => (
                        <DCell key={k} k={k} v={`${d.speeds[k]} km/h`} />
                      ))}
                    </View>
                  </>
                )}

                {(d.sectors ?? []).some((s) => s.v) && (
                  <>
                    <Text style={styles.sec}>SEKTOREN (LETZTE RUNDE)</Text>
                    <View style={styles.grid}>
                      {(d.sectors ?? []).map((s, i) => (
                        <DCell key={i} k={`Sektor ${i + 1}`} v={s.v || '–'} cls={s.cls} />
                      ))}
                    </View>
                  </>
                )}

                {d.telemetry && (
                  <>
                    <Text style={styles.sec}>TELEMETRIE (LIVE)</Text>
                    <Bar label="km/h" value={String(d.telemetry.speed)} max={360} unit="km/h" />
                    <Bar label="Gas" value={`${d.telemetry.throttle}%`} max={100} unit="%" />
                    <Bar label="Bremse" value={`${d.telemetry.brake}%`} max={100} unit="%" brake />
                    <View style={styles.teleRow}>
                      <Text style={styles.teleV}>{d.telemetry.gear}</Text>
                      <Text style={styles.teleU}>Gang</Text>
                    </View>
                    <View style={styles.teleRow}>
                      <Text style={styles.teleV}>{d.telemetry.rpm ? `${(d.telemetry.rpm / 1000).toFixed(1)}k` : '–'}</Text>
                      <Text style={styles.teleU}>U/min</Text>
                    </View>
                    <View style={styles.teleRow}>
                      <Text style={styles.teleV}>{d.telemetry.drsOn ? 'AN' : String(d.telemetry.drs)}</Text>
                      <Text style={styles.teleU}>DRS</Text>
                    </View>
                  </>
                )}

                {(d.stints ?? []).length > 0 && (
                  <>
                    <Text style={styles.sec}>STINTS</Text>
                    <View style={styles.stints}>
                      {(d.stints ?? []).map((s, i) => (
                        <View key={`${s.n}-${i}`} style={[styles.stintChip, { backgroundColor: tyreColor(s.compound) }]}>
                          <Text style={[styles.stintText, { color: contrastText(tyreColor(s.compound)) }]}>
                            {tyreLetter(s.compound)} · Stint {s.n} · {s.age} R
                          </Text>
                        </View>
                      ))}
                    </View>
                  </>
                )}
                <View style={{ height: spacing.lg }} />
              </View>
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.65)', justifyContent: 'flex-end' },
  backdropWide: { justifyContent: 'center', alignItems: 'center', padding: spacing.md },
  sheetWide: { borderRadius: radius.lg, borderWidth: 1 },
  sheet: {
    backgroundColor: colors.bg,
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    maxHeight: '86%',
    borderWidth: 1,
    borderColor: colors.borderSoft,
  },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderSoft,
  },
  headTitle: { color: colors.text, fontWeight: '800', fontSize: fonts.subtitle },
  closeBtn: { paddingHorizontal: 10, paddingVertical: 4 },
  closeText: { color: colors.textDim, fontSize: 16 },
  body: { padding: spacing.lg },
  hero: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: spacing.lg },
  heroNum: { fontSize: 40, fontWeight: '900', fontVariant: ['tabular-nums'] },
  heroTla: { color: colors.text, fontSize: fonts.subtitle, fontWeight: '900', letterSpacing: 1 },
  heroName: { color: colors.textDim, fontSize: fonts.small, marginBottom: 4 },
  heroTeam: { alignSelf: 'flex-start', borderRadius: 6, paddingHorizontal: 8, paddingVertical: 3 },
  heroTeamText: { fontSize: 11, fontWeight: '800' },
  heroImg: { width: 56, height: 56 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: spacing.md },
  cell: { width: '47%', backgroundColor: colors.bgElevated, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 7 },
  cellK: { color: colors.textFaint, fontSize: 10, textTransform: 'uppercase', letterSpacing: 0.6 },
  cellV: { color: colors.text, fontSize: fonts.body, fontWeight: '700', fontVariant: ['tabular-nums'] },
  sec: { color: colors.textFaint, fontSize: 10, fontWeight: '800', letterSpacing: 1, marginBottom: 6, marginTop: 4 },
  teleRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 3 },
  teleV: { color: colors.text, fontWeight: '800', fontSize: fonts.body, width: 52, fontVariant: ['tabular-nums'] },
  teleU: { color: colors.textFaint, fontSize: 10, width: 40 },
  barBox: { flex: 1, height: 8, backgroundColor: colors.bgElevated, borderRadius: 4, overflow: 'hidden' },
  barFill: { height: 8, borderRadius: 4 },
  teleL: { color: colors.textFaint, fontSize: 10, width: 40, textAlign: 'right' },
  stints: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  stintChip: { borderRadius: 8, paddingHorizontal: 8, paddingVertical: 4 },
  stintText: { fontSize: 11, fontWeight: '800' },
});
