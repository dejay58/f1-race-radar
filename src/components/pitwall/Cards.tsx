/**
 * Sidebar-Kacheln der Pitwall – dieselben Kacheln wie die Web-Version:
 * Wetter, Race Control, Team-Funk (mit Audio), Strategie, Tempo, Verlauf
 * (Flaggen-Zeitlinie + Wetter-Sparkline), WM, nächstes Event, Status, Karte.
 */

import { createAudioPlayer, type AudioPlayer } from 'expo-audio';
import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Svg, { Circle, Polyline, Rect, Text as SvgText } from 'react-native-svg';

import {
  ageStr,
  CLS_COLOR,
  contrastText,
  fmtDur,
  lapSec,
  tyreColor,
  tyreLetter,
  windArrow,
} from '../../lib/pitwall/format';
import type { PitwallState } from '../../lib/pitwall/types';
import { fmtDayShort, fmtFull, fmtTime } from '../../lib/time';
import { colors, fonts, radius, spacing } from '../../theme';

export function CardShell({
  id,
  title,
  sub,
  sortMode,
  onUp,
  onDown,
  children,
}: {
  id: string;
  title: string;
  sub?: string;
  sortMode?: boolean;
  onUp?: () => void;
  onDown?: () => void;
  children: React.ReactNode;
}) {
  return (
    <View style={styles.card} key={id}>
      <View style={styles.cardHead}>
        <Text style={styles.cardTitle}>{title}</Text>
        {!!sub && <Text style={styles.cardSub}>{sub}</Text>}
        {sortMode && (
          <View style={styles.sortBtns}>
            <TouchableOpacity onPress={onUp} style={styles.sortBtn}>
              <Text style={styles.sortBtnText}>↑</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={onDown} style={styles.sortBtn}>
              <Text style={styles.sortBtnText}>↓</Text>
            </TouchableOpacity>
          </View>
        )}
      </View>
      {children}
    </View>
  );
}

/* ---------------- Wetter ---------------- */

export function WeatherCard({ s }: { s: PitwallState }) {
  const w = s.weather;
  return (
    <View style={[styles.grid, !w && { opacity: 0.55 }]}>
      <Cell k="Luft" v={w ? `${w.air}°` : '–'} />
      <Cell k="Strecke" v={w && w.track != null ? `${w.track}°` : '–'} />
      <Cell k="Feuchte" v={w ? `${w.humidity}%` : '–'} />
      <Cell k="Wind" v={w ? `${Math.round(w.windSpeed)} km/h ${windArrow(w.windDir)}` : '–'} />
      <Cell k="Regen" v={w ? (w.rainfall > 0 ? `🌧 ${w.rainfall}` : 'trocken') : '–'} rain={!!w && w.rainfall > 0} />
      <Cell k="Druck" v={w ? `${Math.round(w.pressure)} hPa` : '–'} />
      {w?.source === 'meteo' && (
        <Text style={styles.emptyNote}>
          Streckenwetter von Open-Meteo – die Asphalttemperatur sendet die F1 erst, sobald eine
          Session läuft; dann übernimmt automatisch der offizielle Wert.
        </Text>
      )}
    </View>
  );
}

function Cell({ k, v, rain }: { k: string; v: string; rain?: boolean }) {
  return (
    <View style={styles.cellBox}>
      <Text style={styles.cellK}>{k}</Text>
      <Text style={[styles.cellV, rain && { color: colors.blue }]} numberOfLines={1}>
        {v}
      </Text>
    </View>
  );
}

/* ---------------- Race Control ---------------- */

export function RaceControlCard({ s }: { s: PitwallState }) {
  if (!s.raceControl.length) return <Text style={styles.emptyNote}>Keine Meldungen</Text>;
  return (
    <View>
      {s.raceControl.slice(0, 15).map((m, i) => {
        const meta = [m.local, m.lap ? `R${m.lap}` : '', m.sector ? `Sektor ${m.sector}` : '', m.num ? `#${m.num}` : '']
          .filter(Boolean)
          .join(' · ');
        return (
          <View key={`${m.utc}-${i}`} style={[styles.rcRow, m.cls ? { borderLeftWidth: 3, borderLeftColor: CLS_COLOR[m.cls] || colors.yellow } : null]}>
            <View style={styles.rcMetaRow}>
              <Text style={styles.rcMeta}>{meta}</Text>
              {!!m.cat && <Text style={styles.rcMeta}>{m.cat}</Text>}
            </View>
            <Text style={styles.rcMsg}>
              {m.flag && m.flag !== 'CLEAR' && m.flag !== 'GREEN' ? `${m.flag}  ` : ''}
              {m.msg}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

/* ---------------- Team-Funk (mit Audio-Wiedergabe) ---------------- */

let activePlayer: AudioPlayer | null = null;

export function RadioCard({ s }: { s: PitwallState }) {
  const [playing, setPlaying] = useState<string | null>(null);
  const playerRef = useRef<AudioPlayer | null>(null);
  useEffect(
    () => () => {
      try {
        playerRef.current?.remove();
      } catch {
        /* ignorieren */
      }
    },
    [],
  );
  if (!s.radio.length) return <Text style={styles.emptyNote}>Keine Funksprüche in dieser Session</Text>;

  const toggle = (url: string) => {
    try {
      if (playing === url) {
        playerRef.current?.pause();
        playerRef.current?.remove();
        playerRef.current = null;
        activePlayer = null;
        setPlaying(null);
        return;
      }
      if (activePlayer) {
        try {
          activePlayer.pause();
          activePlayer.remove();
        } catch {
          /* ignorieren */
        }
      }
      const p = createAudioPlayer(url);
      playerRef.current = p;
      activePlayer = p;
      p.play();
      setPlaying(url);
    } catch {
      setPlaying(null);
    }
  };

  return (
    <View>
      {s.radio.slice(0, 12).map((r) => (
        <View key={`${r.time}-${r.num}`} style={styles.radioRow}>
          <TouchableOpacity onPress={() => toggle(r.url)} style={styles.playBtn}>
            <Text style={styles.playText}>{playing === r.url ? '⏸' : '▶'}</Text>
          </TouchableOpacity>
          <Text style={styles.radioTla}>{r.tla || `#${r.num}`}</Text>
          <Text style={styles.radioLabel}>Team Radio</Text>
          <Text style={styles.radioTime}>{fmtTime(Date.parse(r.time))}</Text>
        </View>
      ))}
    </View>
  );
}

/* ---------------- Strategie (Stints) ---------------- */

export function StrategyCard({ s }: { s: PitwallState }) {
  const drs = s.drivers.filter((d) => (d.stints ?? []).length);
  if (!drs.length) return <Text style={styles.emptyNote}>Keine Stint-Daten</Text>;
  const total = Math.max(1, ...drs.map((d) => (d.stints ?? []).reduce((a, x) => a + (x.age || 0), 0)));
  return (
    <View>
      {drs.map((d) => {
        const sum = (d.stints ?? []).reduce((a, x) => a + (x.age || 0), 0) || 1;
        const stops = Math.max(0, (d.stints ?? []).length - 1);
        return (
          <View key={d.num} style={styles.stRow}>
            <Text style={styles.stTla}>{d.tla || `#${d.num}`}</Text>
            <View style={[styles.stBar, { maxWidth: `${Math.round((100 * sum) / total)}%` }]}>
              {(d.stints ?? []).map((st, i) => (
                <View
                  key={i}
                  style={[styles.stSeg, { backgroundColor: tyreColor(st.compound), flexGrow: Math.max(1, st.age) }]}
                />
              ))}
            </View>
            <Text style={styles.stStops}>{stops}</Text>
          </View>
        );
      })}
      <Text style={styles.hint}>Balken = Runden je Reifen-Satz · Zahl = Boxenstopps</Text>
    </View>
  );
}

/* ---------------- Tempo (Top-5) ---------------- */

export function TempoCard({ s }: { s: PitwallState }) {
  const byLap = s.drivers
    .map((d) => ({ d, t: lapSec(d.best) }))
    .filter((x) => x.t != null)
    .sort((a, b) => (a.t as number) - (b.t as number))
    .slice(0, 5);
  const sp = s.drivers
    .map((d) => {
      const raw =
        d.bestSpeeds?.ST || d.speeds?.ST || d.speeds?.STI || d.speeds?.TR || d.bestSpeeds?.FL || d.speeds?.FL || '';
      const n = parseInt(raw, 10);
      return { d, n: Number.isFinite(n) ? n : null };
    })
    .filter((x) => x.n != null)
    .sort((a, b) => (b.n as number) - (a.n as number))
    .slice(0, 5);

  const col = (title: string, rows: Array<{ d: any; text: string }>) => (
    <View style={{ flex: 1 }}>
      <Text style={styles.tpHead}>{title}</Text>
      {rows.length ? (
        rows.map((r, i) => (
          <View key={i} style={styles.tpRow}>
            <Text style={styles.tpI}>{i + 1}</Text>
            <View style={[styles.tpTlaBox, { borderLeftColor: r.d.color }]}>
              <Text style={styles.tpTla}>{r.d.tla || r.d.num}</Text>
            </View>
            <Text style={styles.tpVal}>{r.text}</Text>
          </View>
        ))
      ) : (
        <Text style={styles.emptyNote}>–</Text>
      )}
    </View>
  );

  return (
    <View style={{ flexDirection: 'row', gap: 12 }}>
      {col('Schnellste Runden', byLap.map((r) => ({ d: r.d, text: r.d.best })))}
      {col('Speed-Trap (ST)', sp.map((r) => ({ d: r.d, text: `${r.n} km/h` })))}
    </View>
  );
}

/* ---------------- Verlauf (Flaggen + Wetter) ---------------- */

export function VerlaufCard({ s }: { s: PitwallState }) {
  const phases = s.flagTimeline.filter((p) => p.cls && p.cls !== 'idle');
  const hist = s.weatherHist;
  const W = 300;
  const H = 34;

  let timeline: React.ReactNode = <Text style={styles.emptyNote}>Noch keine besonderen Phasen</Text>;
  if (phases.length) {
    const t0 = Math.min(...phases.map((p) => p.from));
    const t1 = Math.max(...phases.map((p) => p.to || Math.floor(Date.now() / 1000)), t0 + 60);
    timeline = (
      <Svg width="100%" height={H} viewBox={`0 0 100 18`} preserveAspectRatio="none">
        <Rect x={0} y={2} width={100} height={14} rx={3} fill="#262c44" />
        {phases.map((p, i) => {
          const x = (100 * (p.from - t0)) / (t1 - t0);
          const w = Math.max(0.8, (100 * ((p.to || Math.floor(Date.now() / 1000)) - p.from)) / (t1 - t0));
          const fill = p.cls === 'yellow' ? '#ffd500' : p.cls === 'sc' ? '#ff8c00' : p.cls === 'vsc' ? '#ff6a00' : '#e10600';
          return <Rect key={i} x={x} y={2} width={w} height={14} rx={3} fill={fill} />;
        })}
      </Svg>
    );
  }

  let spark: React.ReactNode = <Text style={styles.emptyNote}>Sammle Verlaufsdaten …</Text>;
  if (hist.length >= 2) {
    const vals = hist.flatMap((h) => [h.air, h.track]);
    const mn = Math.min(...vals);
    const mx = Math.max(...vals);
    const rg = Math.max(1, mx - mn);
    const pts = (get: (h: any) => number) =>
      hist
        .map((h, i) => `${((i / (hist.length - 1)) * 100).toFixed(2)},${(18 - ((get(h) - mn) / rg) * 16).toFixed(2)}`)
        .join(' ');
    const last = hist[hist.length - 1];
    spark = (
      <View>
        <Svg width="100%" height={40} viewBox="0 0 100 20" preserveAspectRatio="none">
          <Polyline points={pts((h: any) => h.track)} fill="none" stroke="#ff8c00" strokeWidth={0.8} />
          <Polyline points={pts((h: any) => h.air)} fill="none" stroke="#3aa0ff" strokeWidth={0.8} />
        </Svg>
        <View style={styles.vfLegend}>
          <Text style={styles.vfLegendText}>
            <Text style={{ color: '#ff8c00' }}>●</Text> Strecke {last.track.toFixed(1)}°
          </Text>
          <Text style={styles.vfLegendText}>
            <Text style={{ color: '#3aa0ff' }}>●</Text> Luft {last.air.toFixed(1)}°
          </Text>
        </View>
      </View>
    );
  }

  return (
    <View style={{ gap: 8 }}>
      <Text style={styles.miniHead}>Flaggen-Phasen</Text>
      {timeline}
      <Text style={styles.miniHead}>Temperatur-Verlauf</Text>
      {spark}
    </View>
  );
}

/* ---------------- WM ---------------- */

export function WmCard({ s }: { s: PitwallState }) {
  const drivers = s.schedule.wm;
  const teams = s.schedule.wmTeams;
  if (!drivers.length && !teams.length) return <Text style={styles.emptyNote}>WM-Daten nicht erreichbar (kein Internet?)</Text>;
  const rows = (arr: any[]) =>
    arr.map((e, i) => (
      <View key={i} style={styles.wmRow}>
        <Text style={styles.wmP}>{e.position}</Text>
        <Text style={styles.wmN} numberOfLines={1}>
          {e.code || e.name || '–'}
        </Text>
        <Text style={styles.wmPts}>{e.points || ''}</Text>
      </View>
    ));
  const fetchedMs = Date.parse(String(s.schedule.wmFetched ?? ''));
  return (
    <View>
      {!!s.schedule.wmFetched && Number.isFinite(fetchedMs) && (
        <Text style={styles.hint}>Stand {fmtTime(fetchedMs)} Wiener Zeit</Text>
      )}
      <View style={{ flexDirection: 'row', gap: 12 }}>
        <View style={{ flex: 1 }}>
          <Text style={styles.tpHead}>FAHRER</Text>
          {rows(drivers)}
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.tpHead}>KONSTRUKTEURE</Text>
          {rows(teams)}
        </View>
      </View>
    </View>
  );
}

/* ---------------- Nächstes Event ---------------- */

export function NextCard({ s, tick }: { s: PitwallState; tick: number }) {
  void tick;
  const sc = s.schedule;
  if (sc.error && !sc.next) {
    return (
      <View>
        <Text style={styles.nextName}>Zeitplan nicht verfügbar</Text>
        <Text style={styles.hint}>{sc.error}</Text>
      </View>
    );
  }
  if (!sc.next) {
    return (
      <View>
        <Text style={styles.nextName}>Kein kommendes Event</Text>
        <Text style={styles.hint}>Saison beendet oder kein Termin gefunden</Text>
      </View>
    );
  }
  const n = sc.next;
  const d = new Date(n.utc);
  const diff = d.getTime() - Date.now();
  const cd = diff <= 0 ? (s.session.status === 'Started' ? 'LÄUFT' : 'STARTET JETZT') : fmtDur(diff / 1000);
  const hot = diff > 0 && diff < 30 * 60 * 1000 && s.mode !== 'live';
  return (
    <View style={{ gap: 6 }}>
      <Text style={[styles.countdown, hot && { color: colors.accent }]}>{cd}</Text>
      {hot && <Text style={styles.hint}>Erinnerung ist eingerichtet – Telefon bleibt dabei automatisch informiert.</Text>}
      <Text style={styles.nextName}>
        {n.kind} · {n.raceName}
      </Text>
      <Text style={styles.hint}>
        {fmtFull(d.getTime())} Wiener Zeit · {n.circuit || ''}
      </Text>
      {sc.weekend.length > 0 && (
        <View style={{ gap: 3, marginTop: 4 }}>
          {sc.weekend.map((w, i) => {
            const wd = Date.parse(w.utc);
            const isNext = n.utc === w.utc;
            return (
              <View key={i} style={styles.wkRow}>
                <Text style={[styles.wkKind, isNext && { color: colors.accent, fontWeight: '800' }]}>{w.kind}</Text>
                <Text style={styles.wkTime}>
                  {fmtDayShort(wd)} {fmtTime(wd)}
                </Text>
              </View>
            );
          })}
        </View>
      )}
    </View>
  );
}

/* ---------------- Status ---------------- */

export function StatusCard({ s }: { s: PitwallState }) {
  const f = s.feed;
  return (
    <View style={{ gap: 4 }}>
      <KV k="Feed" v={s.mode === 'demo' ? 'Demo-Daten' : f.state || '–'} ok={s.mode === 'live' || s.mode === 'demo'} err={s.mode === 'error'} />
      <KV k="Letzte Daten" v={s.mode === 'demo' ? 'Demo' : ageStr(f.lastData)} />
      <KV k="GPS-Positionen" v={f.hasPosition ? '✓ verfügbar' : s.mode === 'live' ? 'nicht verfügbar' : '–'} ok={f.hasPosition} />
      <KV k="Telemetrie" v={f.hasTelemetry ? '✓ verfügbar' : s.mode === 'live' ? 'nicht verfügbar' : '–'} ok={f.hasTelemetry} />
      <KV k="Version" v={`v${s.stats.version}`} />
    </View>
  );
}

function KV({ k, v, ok, err }: { k: string; v: string; ok?: boolean; err?: boolean }) {
  return (
    <View style={styles.kvRow}>
      <Text style={styles.kvK}>{k}</Text>
      <Text style={[styles.kvV, ok && { color: colors.green }, err && { color: colors.red }]} numberOfLines={2}>
        {v}
      </Text>
    </View>
  );
}

/* ---------------- Streckenkarte ---------------- */

export function MapCard({ s }: { s: PitwallState }) {
  const trail = s.trail;
  const cars = s.cars;
  const W = 320;
  const H = 200;
  if (!trail.length && !cars.length) {
    return (
      <Text style={styles.emptyNote}>
        {s.mode === 'live' && !s.feed.hasPosition
          ? 'GPS-Streckenkarte erscheint, sobald der Feed Positionen liefert.'
          : s.mode === 'demo'
            ? 'Keine Positionsdaten in den Demo-Daten'
            : 'Streckenkarte erscheint, sobald Autos auf der Strecke sind …'}
      </Text>
    );
  }
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  const add = (x: number, y: number) => {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  };
  for (const p of trail) add(p[0], p[1]);
  for (const c of cars) add(c.x, c.y);
  if (!(maxX > minX)) return null;
  let dx = Math.max(maxX - minX, 1);
  let dy = Math.max(maxY - minY, 1);
  const pad = Math.max(dx, dy) * 0.1;
  minX -= pad;
  maxX += pad;
  minY -= pad;
  maxY += pad;
  dx = maxX - minX;
  dy = maxY - minY;
  const scale = Math.min(W / dx, H / dy);
  const ox = (W - dx * scale) / 2;
  const oy = (H - dy * scale) / 2;
  const px = (x: number) => ox + (x - minX) * scale;
  const py = (y: number) => H - (oy + (y - minY) * scale);
  const path = trail.length > 1 ? trail.map((p, i) => `${i ? 'L' : 'M'}${px(p[0]).toFixed(1)},${py(p[1]).toFixed(1)}`).join(' ') : '';
  const r = 9;
  return (
    <View>
      <Svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`}>
        {path ? <Polyline points={trail.map((p) => `${px(p[0]).toFixed(1)},${py(p[1]).toFixed(1)}`).join(' ')} fill="none" stroke="rgba(120,130,170,0.75)" strokeWidth={5} strokeLinejoin="round" strokeLinecap="round" /> : null}
        {cars.map((c) => (
          <Circle key={c.n} cx={px(c.x)} cy={py(c.y)} r={r} fill={c.color} stroke="rgba(0,0,0,0.65)" strokeWidth={1.5} />
        ))}
        {cars.map((c) => (
          <SvgText key={`t${c.n}`} x={px(c.x)} y={py(c.y) + 3.5} fontSize={9} fontWeight="800" textAnchor="middle" fill={contrastText(c.color)}>
            {c.n}
          </SvgText>
        ))}
      </Svg>
      <Text style={styles.hint}>{cars.length ? `${cars.length} Autos · live` : 'Pfad'}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.card,
    borderColor: colors.borderSoft,
    borderWidth: 1,
    borderRadius: radius.md,
    padding: spacing.md,
    marginBottom: spacing.md,
  },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 },
  cardTitle: { color: colors.text, fontWeight: '800', fontSize: fonts.body, letterSpacing: 0.6, textTransform: 'uppercase' },
  cardSub: { color: colors.textFaint, fontSize: fonts.tiny, flexShrink: 1 },
  sortBtns: { flexDirection: 'row', gap: 6, marginLeft: 'auto' },
  sortBtn: { backgroundColor: colors.bgElevated, borderRadius: 6, paddingHorizontal: 10, paddingVertical: 4 },
  sortBtnText: { color: colors.text, fontSize: 14, fontWeight: '800' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  cellBox: { width: '47%', backgroundColor: colors.bgElevated, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 7 },
  cellK: { color: colors.textFaint, fontSize: 10, textTransform: 'uppercase', letterSpacing: 0.6 },
  cellV: { color: colors.text, fontSize: fonts.body, fontWeight: '700', fontVariant: ['tabular-nums'] },
  emptyNote: { color: colors.textFaint, fontSize: fonts.small, paddingVertical: 6 },
  rcRow: { paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: colors.borderSoft, paddingLeft: 6 },
  rcMetaRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  rcMeta: { color: colors.textFaint, fontSize: 10 },
  rcMsg: { color: colors.text, fontSize: fonts.small, lineHeight: 18 },
  radioRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6 },
  playBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  playText: { color: '#fff', fontSize: 12 },
  radioTla: { color: colors.text, fontWeight: '800', fontSize: fonts.body, width: 40 },
  radioLabel: { color: colors.textFaint, fontSize: 11, flex: 1 },
  radioTime: { color: colors.textFaint, fontSize: 11, fontVariant: ['tabular-nums'] },
  stRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 3 },
  stTla: { color: colors.text, fontWeight: '800', fontSize: 11, width: 34 },
  stBar: { flexDirection: 'row', flex: 1, height: 12, borderRadius: 4, overflow: 'hidden', gap: 1 },
  stSeg: { height: 12, borderRadius: 3 },
  stStops: { color: colors.textFaint, fontSize: 11, width: 14, textAlign: 'right', fontVariant: ['tabular-nums'] },
  hint: { color: colors.textFaint, fontSize: 10.5, marginTop: 4 },
  tpHead: { color: colors.textFaint, fontSize: 10, fontWeight: '700', letterSpacing: 0.8, marginBottom: 4 },
  tpRow: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 2 },
  tpI: { color: colors.textFaint, fontSize: 10, width: 10 },
  tpTlaBox: { borderLeftWidth: 3, paddingLeft: 5 },
  tpTla: { color: colors.text, fontWeight: '800', fontSize: 11 },
  tpVal: { color: colors.text, fontSize: 11, marginLeft: 'auto', fontVariant: ['tabular-nums'] },
  miniHead: { color: colors.textFaint, fontSize: 10, fontWeight: '700', letterSpacing: 0.8 },
  vfLegend: { flexDirection: 'row', gap: 14, marginTop: 2 },
  vfLegendText: { color: colors.textDim, fontSize: 10.5 },
  wmRow: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 2 },
  wmP: { color: colors.textFaint, fontSize: 10.5, width: 16, textAlign: 'right', fontWeight: '700', fontVariant: ['tabular-nums'] },
  wmN: { color: colors.text, fontSize: 11, flex: 1 },
  wmPts: { color: '#ffd500', fontSize: 10.5, fontWeight: '800', fontVariant: ['tabular-nums'] },
  countdown: { color: colors.text, fontSize: 30, fontWeight: '900', fontVariant: ['tabular-nums'] },
  nextName: { color: colors.text, fontSize: fonts.body, fontWeight: '700' },
  wkRow: { flexDirection: 'row', justifyContent: 'space-between' },
  wkKind: { color: colors.textDim, fontSize: 11 },
  wkTime: { color: colors.textFaint, fontSize: 11, fontVariant: ['tabular-nums'] },
  kvRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 10, paddingVertical: 2 },
  kvK: { color: colors.textFaint, fontSize: 11 },
  kvV: { color: colors.text, fontSize: 11, flexShrink: 1, textAlign: 'right' },
});
