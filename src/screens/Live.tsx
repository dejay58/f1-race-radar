/**
 * Live = F1-Pitwall am iPhone: 1:1-Nachbau der Web-Pitwall
 * (ki.dronepix.at/F1Pitwall) – Timing-Tower mit Mini-Sektoren, Reifen und
 * Status-Badges, Streckenkarte, Wetter, Race Control, Team-Funk mit Audio,
 * Strategie, Tempo, Verlauf, WM, Countdown und Status. Datenquelle ist der
 * offizielle Feed direkt vom iPhone (autark); das Webspace-Backup springt
 * nur ein, wenn die direkte Verbindung scheitert.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import * as Updates from 'expo-updates';

import {
  CardShell,
  MapCard,
  NextCard,
  RaceControlCard,
  RadioCard,
  StatusCard,
  StrategyCard,
  TempoCard,
  VerlaufCard,
  WeatherCard,
  WmCard,
} from '../components/pitwall/Cards';
import { DriverModal } from '../components/pitwall/DriverModal';
import { TimingTower } from '../components/pitwall/TimingTower';
import { Button, Card, Chip, Toggle } from '../components/ui';
import { liveClient } from '../lib/liveTiming';
import { pitwallEngine } from '../lib/pitwall/engine';
import { flaggenMeldung } from '../lib/notifications';
import { playFlagSound } from '../lib/pitwall/flagSound';
import { fmtClock } from '../lib/pitwall/format';
import { cardColumns, cardWidth, contentWidth, orientationOf, sheetSize } from '../lib/pitwall/layout';
import { normalizeMapCars } from '../lib/pitwall/map';
import { fetchTrackWeather, loadCachedWeather, saveCachedWeather } from '../lib/pitwall/meteo';
import { buildSchedule, loadStandings } from '../lib/pitwall/schedule';
import type { PWeather, PRadio, PitwallState } from '../lib/pitwall/types';
import type { AppState } from '../state/useAppState';
import { colors, fonts, radius, spacing } from '../theme';
import type { Session } from '../lib/types';

/** Saison für den WM-Stand: die nächste kommende Session, sonst Kalenderjahr. */
function seasonFor(sessions: Session[], now: number): number {
  return sessions.find((s) => s.startUtc > now)?.season ?? new Date(now).getUTCFullYear();
}

/** Session, deren Streckenwetter der Open-Meteo-Fallback zeigen soll. */
function meteoTarget(sessions: Session[], now: number): Session | null {
  const withCoords = sessions.filter((s) => s.lat != null && s.lon != null);
  return (
    withCoords.find((s) => s.startUtc <= now && now <= s.startUtc + 4 * 3600 * 1000) ??
    withCoords.filter((s) => s.startUtc > now - 3600 * 1000).sort((a, b) => a.startUtc - b.startUtc)[0] ??
    null
  );
}

// eslint-disable-next-line @typescript-eslint/no-var-requires
const DEMO_JSON = require('../../assets/pitwall-demo.json');

const ORDER_KEY = 'pitwallSideOrderV1';
const RADIO_KEY = 'radioArchiveV1';
const DEFAULT_ORDER = ['weather', 'rc', 'radio', 'strat', 'tempo', 'verlauf', 'wm', 'next', 'status'];

const MODE_LABEL: Record<string, string> = {
  live: 'LIVE',
  demo: 'DEMO',
  idle: 'BEREIT',
  error: 'FEHLER',
  backup: 'BACKUP',
};

export function LiveScreen({ state }: { state: AppState }) {
  const [pw, setPw] = useState<PitwallState>(() => pitwallEngine.state());
  const [selNum, setSelNum] = useState<number | null>(null);
  const [sortMode, setSortMode] = useState(false);
  const [order, setOrder] = useState<string[]>(DEFAULT_ORDER);
  const [demo, setDemo] = useState(false);
  /** „Timing groß": Kacheln weg, Tabelle bekommt den ganzen Bildschirm */
  const [focusTower, setFocusTower] = useState(false);
  const [tick, setTick] = useState(0);
  const [archive, setArchive] = useState<PRadio[]>([]);
  const [standings, setStandings] = useState<{ wm: any[]; wmTeams: any[]; fetched: string }>({
    wm: [],
    wmTeams: [],
    fetched: '',
  });
  const [meteo, setMeteo] = useState<PWeather | null>(null);
  const demoRef = useRef(false);
  /** War zuletzt der Backup-Spiegel die Quelle? (für den Rückschwenk auf live) */
  const wasBackupRef = useRef(false);
  /** Live-Fenster aktiv? – als Ref, damit die Abbau-Logik den aktuellen Wert sieht */
  const autoWinRef = useRef(state.liveAutoWindow.active);
  autoWinRef.current = state.liveAutoWindow.active;
  const clockBase = useRef<number | null>(null);
  const clockBaseAt = useRef(0);

  /* Dem Diagnose-Beacon die Kennung des laufenden Funk-Updates melden,
     damit im Log auf dem Webspace steht, WAS auf dem Gerät läuft. */
  useEffect(() => {
    try {
      liveClient.diagUpdateId = Updates.updateId ? String(Updates.updateId).slice(0, 8) : 'embedded';
      liveClient.diagEnabled = true; // Blackbox scharf schalten (Anwenderwunsch)
    } catch {
      /* Beacon bleibt ohne Kennung – Verbindung geht vor */
    }
  }, []);

  /* Reihenfolge der Kacheln laden */
  useEffect(() => {
    void (async () => {
      try {
        const raw = await AsyncStorage.getItem(ORDER_KEY);
        if (raw) {
          const saved = JSON.parse(raw);
          if (Array.isArray(saved) && saved.length === DEFAULT_ORDER.length && DEFAULT_ORDER.every((i) => saved.includes(i))) {
            setOrder(saved);
          }
        }
      } catch {
        /* Standard behalten */
      }
    })();
  }, []);

  /* Engine an den Feed-Klienten koppeln */
  useEffect(() => {
    const offEngine = pitwallEngine.subscribe(setPw);
    const offLive = liveClient.subscribe((snap) => {
      if (demoRef.current) return;
      if (liveClient.pitwallSnapshot) {
        wasBackupRef.current = true;
        pitwallEngine.ingestSnapshot(liveClient.pitwallSnapshot, 'backup');
        return;
      }
      // Rückschwenk auf den offiziellen Feed: den gemerkten Backup-Zustand
      // freigeben. Ohne das überschrieb der Spiegel die Live-Daten für den Rest
      // der Session, weil die Engine einen Backup-Stand nicht selbst verwirft.
      if (wasBackupRef.current) {
        wasBackupRef.current = false;
        pitwallEngine.clearSnapshot();
      }
      pitwallEngine.sync(liveClient.topics, {
        connected: snap.connection.connected,
        status: snap.connection.status,
        mode: snap.connection.mode,
        lastMessageAt: snap.connection.lastMessageAt,
        detail: snap.connection.detail,
        error: '',
      });
    });
    return () => {
      offEngine();
      offLive();
    };
  }, []);

  /*
   * Offener Live-Tab = Daten holen. Vorher begann die Verbindung erst im
   * automatischen Fenster (20 min vor Sessionbeginn) – wer früher hineinsah,
   * blickte auf eine leere Tabelle und wartete. Beim Verlassen wird nur
   * getrennt, wenn kein Session-Fenster läuft (dann würde die App-Logik selbst
   * weiterlaufen lassen).
   */
  useEffect(() => {
    liveClient.keepAlive = true;
    // Ausweichroute scharf schalten, falls die Einstellung erst nach dem
    // Verbindungsaufbau aus dem Gerätespeicher kam.
    liveClient.syncBackupRoute();
    if (!demoRef.current && !liveClient.connected && !liveClient.connecting) {
      state.setLiveConnected(true);
    }
    return () => {
      liveClient.keepAlive = false;
      if (!autoWinRef.current) state.setLiveConnected(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* 1-Hz-Tick für Countdown, Sessions-Uhr und Daten-Alter */
  useEffect(() => {
    const t = setInterval(() => setTick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, []);

  /* Flaggen-Ton bei JEDEM Wechsel des Streckenzustands – auch bei Grün. */
  useEffect(() => {
    // Die Schlange ganz leeren: Es können mehrere Wechsel in einem Datenpaket
    // stecken. Gespielt wird der LETZTE, denn überlappende Signale würden
    // einander abbrechen und der letzte Stand ist der gültige.
    const anstehend: string[] = [];
    let cls = pitwallEngine.consumeFlagSound();
    while (cls) {
      anstehend.push(cls);
      cls = pitwallEngine.consumeFlagSound();
    }
    if (anstehend.length > 0) {
      const letzter = anstehend[anstehend.length - 1];
      // GERÄTENACHWEIS: ohne diese Zeile war nicht unterscheidbar, ob die App
      // keinen Wechsel gesehen hat oder den Ton nur nicht spielte. Befund
      // 04.12.2026: bei der roten Flagge am Ende von FP1 kam beides nicht –
      // die App hatte schlicht keine Daten (beide Transportwege tot).
      liveClient.diag(
        `flagge: wechsel=${anstehend.join('>')} ton=${state.settings.flagSounds ? letzter : 'stumm (Schalter aus)'}`,
        true,
      );
      if (state.settings.flagSounds) {
        void playFlagSound(letzter).then(
          () => liveClient.diag(`ton-gespielt: ${letzter}`, true),
          (e: any) => liveClient.diag(`ton-ko: ${letzter} ${String(e?.message ?? e).slice(0, 60)}`, true),
        );
        void flaggenMeldung(letzter).then((ok) =>
          liveClient.diag(`meldung: ${letzter} ${ok ? 'zugestellt' : 'nicht zugestellt'}`, true),
        );
      }
    }
  }, [tick, pw, state.settings.flagSounds]);

  /* Zeitplan + WM-Stand (autark, mit Gerätespeicher-Cache) */
  useEffect(() => {
    const season = seasonFor(state.sessions, Date.now());
    void loadStandings(season).then(setStandings).catch(() => undefined);
    const t = setInterval(() => {
      void loadStandings(seasonFor(state.sessions, Date.now()))
        .then(setStandings)
        .catch(() => undefined);
    }, 30 * 60 * 1000);
    return () => clearInterval(t);
  }, [state.sessions]);

  const schedule = useMemo(() => {
    const base = buildSchedule(state.sessions, Date.now());
    return { ...base, wm: standings.wm, wmTeams: standings.wmTeams, wmFetched: standings.fetched };
  }, [state.sessions, standings, tick > 0 ? Math.floor(tick / 30) : 0]);

  /* Wetter-Fallback: Open-Meteo an der Strecke, bis der F1-Feed selbst sendet */
  const meteoTargetRef = useRef<string | null>(null);
  useEffect(() => {
    let alive = true;
    const load = () => {
      if (pw.weather) return; // offizielle F1-Daten haben Vorrang
      const target = meteoTarget(state.sessions, Date.now());
      if (!target) return;
      // Anderes Rennwochenende -> alte Werte nicht weiteranzeigen
      if (meteoTargetRef.current !== target.uid) {
        meteoTargetRef.current = target.uid;
        setMeteo(null);
        // Letzter Stand dieser Session aus dem Gerätespeicher: die Kachel ist
        // sofort gefüllt, der Netzabruf überschreibt sie still.
        void loadCachedWeather(target.uid).then((w) => {
          if (alive && w) setMeteo((prev) => prev ?? w);
        });
      }
      void fetchTrackWeather(target.lat as number, target.lon as number).then((w) => {
        if (alive && w) {
          setMeteo(w);
          void saveCachedWeather(target.uid, w);
        }
      });
    };
    load();
    const t = setInterval(load, 10 * 60 * 1000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [pw.weather, state.sessions]);

  /* Pull-to-refresh: WM-Stand und Streckenwetter sofort frisch holen */
  const [refreshing, setRefreshing] = useState(false);
  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      const now = Date.now();
      const jobs: Array<Promise<unknown>> = [
        loadStandings(seasonFor(state.sessions, now), true)
          .then(setStandings)
          .catch(() => undefined),
      ];
      if (!pw.weather) {
        const target = meteoTarget(state.sessions, now);
        if (target) {
          jobs.push(
            fetchTrackWeather(target.lat as number, target.lon as number).then((w) => {
              if (w) setMeteo(w);
            }),
          );
        }
      }
      await Promise.all(jobs);
    } finally {
      setRefreshing(false);
    }
  }, [state.sessions, pw.weather]);

  /* Team-Funk-Archiv wie im Web: Clips überleben Session-Kürzungen */
  const sessionKey = `${pw.session.meeting}|${pw.session.type}|${pw.session.startDate}`;
  useEffect(() => {
    void (async () => {
      try {
        const raw = await AsyncStorage.getItem(RADIO_KEY);
        const saved = raw ? JSON.parse(raw) : null;
        if (saved && saved.key === sessionKey && Array.isArray(saved.clips)) setArchive(saved.clips);
        else setArchive([]);
      } catch {
        setArchive([]);
      }
    })();
  }, [sessionKey]);

  const radio = useMemo(() => {
    const seen = new Set(pw.radio.map((c) => `${c.time}|${c.url}`));
    const merged = [...pw.radio];
    for (const c of archive) {
      const k = `${c.time}|${c.url}`;
      if (!seen.has(k)) {
        seen.add(k);
        merged.push(c);
      }
    }
    merged.sort((a, b) => String(b.time).localeCompare(String(a.time)));
    return merged.slice(0, 200);
  }, [pw.radio, archive]);

  useEffect(() => {
    if (!radio.length) return;
    void AsyncStorage.setItem(RADIO_KEY, JSON.stringify({ key: sessionKey, clips: radio })).catch(() => undefined);
  }, [radio, sessionKey]);

  const view: PitwallState = useMemo(
    () => ({
      ...pw,
      radio,
      schedule,
      weather: pw.weather ? { ...pw.weather, source: 'f1' as const } : meteo,
    }),
    [pw, radio, schedule, meteo],
  );

  /**
   * Anzahl der Autos, die die Karte **wirklich zeichnen kann** – nicht die rohe
   * Länge. Sonst steht in der Kopfzeile „23 Autos · live", während die Karte
   * darunter meldet, dass die Koordinaten unbrauchbar sind.
   */
  const mapCarCount = useMemo(() => normalizeMapCars(view.cars).length, [view.cars]);

  /* Sessions-Uhr mit lokalem Mitlauf-Takt (wie Web: >2,5 s Abweichung = Reset) */
  const server = view.session.clockRemaining;
  if (server != null) {
    const local = clockBase.current != null ? Math.max(0, clockBase.current - (Date.now() - clockBaseAt.current) / 1000) : null;
    if (local == null || Math.abs(local - server) > 2.5) {
      clockBase.current = server;
      clockBaseAt.current = Date.now();
    }
  } else {
    clockBase.current = null;
  }
  const clockText =
    clockBase.current != null ? fmtClock(Math.max(0, clockBase.current - (Date.now() - clockBaseAt.current) / 1000)) : fmtClock(null);

  const s = view.session;
  const raceDone = s.flag.cls === 'chequered' || ['Finished', 'Finalised', 'Ends'].includes(s.status);
  const titleParts = [s.meeting, s.name && s.name !== s.meeting ? s.name : s.type, s.circuit && s.circuit !== s.meeting ? s.circuit : '']
    .filter(Boolean)
    .join(' · ');

  /* Ausrichtung: Querformat nutzt die Breite (mehr Spalten, Kacheln nebeneinander) */
  const win = useWindowDimensions();
  const orientation = orientationOf(win.width, win.height);
  const wide = orientation === 'landscape';
  const avail = contentWidth(win.width, spacing.md);
  const cols = cardColumns(avail, orientation, focusTower);
  const colW = cardWidth(avail, cols, spacing.sm);
  const sheet = sheetSize(win.width, win.height, orientation);

  const selDriver = view.drivers.find((d) => d.num === selNum) ?? null;

  const move = (id: string, dir: -1 | 1) => {
    setOrder((prev) => {
      const idx = prev.indexOf(id);
      const to = idx + dir;
      if (idx < 0 || to < 0 || to >= prev.length) return prev;
      const next = [...prev];
      next[idx] = next[to];
      next[to] = id;
      void AsyncStorage.setItem(ORDER_KEY, JSON.stringify(next)).catch(() => undefined);
      return next;
    });
  };

  const cards: Record<string, React.ReactNode> = {
    weather: (
      <CardShell
        key="weather"
        id="weather"
        title="Wetter"
        sub={
          view.weather
            ? view.mode === 'backup'
              ? 'über Backup-Spiegel'
              : view.weather.source === 'f1'
                ? 'F1 offiziell'
                : 'Open-Meteo · bis F1 sendet'
            : ''
        }
        sortMode={sortMode}
        onUp={() => move('weather', -1)}
        onDown={() => move('weather', 1)}
      >
        <WeatherCard s={view} />
      </CardShell>
    ),
    rc: (
      <CardShell key="rc" id="rc" title="Race Control" sortMode={sortMode} onUp={() => move('rc', -1)} onDown={() => move('rc', 1)}>
        <RaceControlCard s={view} />
      </CardShell>
    ),
    radio: (
      <CardShell key="radio" id="radio" title="Team-Funk" sub={radio.length ? `${radio.length} Clips` : ''} sortMode={sortMode} onUp={() => move('radio', -1)} onDown={() => move('radio', 1)}>
        <RadioCard s={view} />
      </CardShell>
    ),
    strat: (
      <CardShell key="strat" id="strat" title="Strategie" sortMode={sortMode} onUp={() => move('strat', -1)} onDown={() => move('strat', 1)}>
        <StrategyCard s={view} />
      </CardShell>
    ),
    tempo: (
      <CardShell key="tempo" id="tempo" title="Tempo" sortMode={sortMode} onUp={() => move('tempo', -1)} onDown={() => move('tempo', 1)}>
        <TempoCard s={view} />
      </CardShell>
    ),
    verlauf: (
      <CardShell key="verlauf" id="verlauf" title="Verlauf" sortMode={sortMode} onUp={() => move('verlauf', -1)} onDown={() => move('verlauf', 1)}>
        <VerlaufCard s={view} />
      </CardShell>
    ),
    wm: (
      <CardShell key="wm" id="wm" title="WM-Stand" sortMode={sortMode} onUp={() => move('wm', -1)} onDown={() => move('wm', 1)}>
        <WmCard s={view} />
      </CardShell>
    ),
    next: (
      <CardShell key="next" id="next" title="Nächstes Event" sortMode={sortMode} onUp={() => move('next', -1)} onDown={() => move('next', 1)}>
        <NextCard s={view} tick={tick} />
      </CardShell>
    ),
    status: (
      <CardShell key="status" id="status" title="Verbindung" sortMode={sortMode} onUp={() => move('status', -1)} onDown={() => move('status', 1)}>
        <StatusCard s={view} />
        <LiveDiagnose />
      </CardShell>
    ),
    settings: demo ? null : (
      <Card key="settings">
        <Toggle
          label="Automatisch verbinden"
          hint="Öffnet die Verbindung, sobald eine Session läuft"
          value={state.settings.liveAutoConnect}
          onChange={(v) => void state.updateSettings({ liveAutoConnect: v })}
        />
        <Toggle
          label="Backup über Webspace"
          hint="Nur falls die direkte Verbindung scheitert: fertiger Pitwall-Stand von ki.dronepix.at"
          value={state.settings.useFallbackServer}
          onChange={(v) => void state.updateSettings({ useFallbackServer: v })}
        />
        <Toggle
          label="Flaggen-Töne"
          hint="Gelb / Safety Car / VSC / Rot als Signalton beim Wechsel"
          value={state.settings.flagSounds}
          onChange={(v) => void state.updateSettings({ flagSounds: v })}
        />
        <View style={styles.btnRow}>
          <View style={{ flex: 1 }}>
            <Button
              label={state.live.connection.connected ? 'Verbindung trennen' : 'Jetzt verbinden'}
              variant={state.live.connection.connected ? 'ghost' : 'primary'}
              onPress={() => state.setLiveConnected(!state.live.connection.connected)}
            />
          </View>
        </View>
      </Card>
    ),
    info: (
      <Card key="info" style={styles.infoCard}>
        <Text style={styles.infoTitle}>Vollständig autark</Text>
        <Text style={styles.infoText}>
          Alle Daten kommen direkt vom offiziellen F1-Feed auf das iPhone – Timing, Sektoren,
          Reifen, GPS-Positionen, Telemetrie, Wetter, Rennleitung und Team-Funk. Kein Server zu
          Hause nötig. Scheitert die direkte Verbindung (z. B. Hotel-WLAN mit Filtersoftware),
          springt automatisch der fertige Pitwall-Stand vom Webspace als Backup ein.
        </Text>
        <Text style={styles.infoText}>
          Hinweis: iOS friert JavaScript im Hintergrund ein. Für lückenlose Zeiten die App während
          der Session geöffnet lassen – die Erinnerungen laufen unabhängig davon im System.
        </Text>
      </Card>
    ),
  };

  /* Kacheln + die zwei festen Karten dahinter; im Fokus-Modus bleibt nur die Tabelle */
  const gridIds = [...order, 'settings', 'info'];

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => void onRefresh()}
          tintColor={colors.accent}
          colors={[colors.accent]}
        />
      }
    >
      {/* Kopfzeile wie Web: Modus-Pill · Session · Uhr · Runde · Q-Phase */}
      <View style={[styles.header, wide && styles.headerWide]}>
        <View style={styles.headerRow}>
          <View style={[styles.pill, { backgroundColor: view.mode === 'live' ? colors.accent : view.mode === 'error' ? colors.red : colors.bgElevated }]}>
            <Text style={styles.pillText}>{MODE_LABEL[view.mode] ?? view.mode}</Text>
          </View>
          <Text style={styles.title} numberOfLines={1}>
            {titleParts || 'Keine Session'}
            {s.statusDE ? `  ·  ${s.statusDE}` : ''}
          </Text>
          {/* Querformat: Flagge wandert als Pille in die Kopfzeile – spart Höhe für die Tabelle */}
          {wide && (
            <View style={[styles.flagPill, { backgroundColor: flagBg(s.flag.cls) }]}>
              <Text style={[styles.flagPillText, { color: flagFg(s.flag.cls) }]}>
                {s.flag.label || '–'}
              </Text>
            </View>
          )}
        </View>
        <View style={styles.headerRow2}>
          <Text style={[styles.clock, wide && styles.clockWide]}>{clockText}</Text>
          {!!s.lap.current && (
            <Text style={[styles.lapPill, { color: raceDone ? colors.red : colors.green }]}>
              R {s.lap.current}
              {s.lap.total ? `/${s.lap.total}` : ''}
            </Text>
          )}
          {s.qualiPart != null && <Text style={styles.qPill}>Q{s.qualiPart}</Text>}
          <Text style={styles.feedState} numberOfLines={1}>
            {view.feed.state}
          </Text>
        </View>
      </View>

      {/* Flaggen-Banner (Hochformat; im Querformat oben als Pille) */}
      {!wide && (
        <View style={[styles.flagBar, { backgroundColor: flagBg(s.flag.cls) }]}>
          <Text style={[styles.flagText, { color: flagFg(s.flag.cls) }]}>{s.flag.label || '–'}</Text>
        </View>
      )}

      <View style={[styles.chipRow, wide && styles.chipRowWide]}>
        <Chip
          label={demo ? 'Demo: AN' : 'Demo ansehen'}
          color={demo ? colors.accent : colors.textDim}
          filled={demo}
          onPress={() => {
            const next = !demo;
            setDemo(next);
            demoRef.current = next;
            if (next) pitwallEngine.ingestSnapshot(DEMO_JSON, 'demo');
            else {
              pitwallEngine.clearSnapshot();
              pitwallEngine.sync(liveClient.topics, {
                connected: state.live.connection.connected,
                status: state.live.connection.status,
                mode: state.live.connection.mode,
                lastMessageAt: state.live.connection.lastMessageAt,
                detail: state.live.connection.detail,
                error: '',
              });
            }
          }}
        />
        <Chip label={sortMode ? 'Sortieren: FERTIG' : 'Kacheln sortieren'} color={sortMode ? colors.accent : colors.textDim} filled={sortMode} onPress={() => setSortMode(!sortMode)} />
        <Chip
          label={focusTower ? 'Timing groß: AN' : 'Timing groß'}
          color={focusTower ? colors.accent : colors.textDim}
          filled={focusTower}
          onPress={() => setFocusTower(!focusTower)}
        />
        <Chip label={`${view.drivers.length} Fahrer`} color={colors.textDim} small />
        {wide && <Chip label={cols > 1 ? `${cols} Spalten` : '1 Spalte'} color={colors.textFaint} small />}
      </View>

      <View style={{ height: wide ? spacing.xs : spacing.sm }} />
      <TimingTower
        state={view}
        selNum={selNum}
        onOpen={(n) => setSelNum(n)}
        layout={orientation}
        availWidth={avail}
        focus={focusTower}
      />

      {!focusTower && (
        <>
          <View style={{ height: spacing.md }} />

          <CardShell id="map" title="Streckenkarte" sub={mapCarCount ? `${mapCarCount} Autos · live` : ''}>
            <MapCard s={view} />
          </CardShell>

          {cols > 1 ? (
            <View style={styles.gridRow}>
              {gridIds
                .filter((id) => cards[id])
                .map((id) => (
                  <View key={`g-${id}`} style={{ width: colW }}>
                    {cards[id]}
                  </View>
                ))}
            </View>
          ) : (
            gridIds.filter((id) => cards[id]).map((id) => cards[id])
          )}
        </>
      )}

      {focusTower && (
        <Text style={styles.focusHint}>
          „Timing groß“ ist aktiv – die Kacheln sind ausgeblendet, die Tabelle hat den ganzen
          Bildschirm. Chip nochmal antippen bringt sie zurück.
        </Text>
      )}

      <View style={{ height: spacing.xl }} />
      <DriverModal d={selDriver} onClose={() => setSelNum(null)} sheet={sheet} />
    </ScrollView>
  );
}

/**
 * Diagnosezeilen direkt aus dem Feed-Klienten. Absichtlich sichtbar: Wenn die
 * Tabelle leer bleibt, steht hier in einem Satz, WORAN es liegt (Feed weist ab,
 * Spiegel offline, noch im Aufbau) – per Screenshot meldbar, ohne raten zu müssen.
 */
function LiveDiagnose() {
  const c = liveClient;
  const lines = [
    `Zustand: ${c.status} · Route: ${c.mode === 'fallback' ? 'Spiegel' : c.transport === 'poll' ? 'direkt (Polling)' : 'direkt'} · Backup: ${c.backupMode}`,
    `Versuche: ${c.attempts} · Meldungen: ${c.messages} · Kanäle: ${Object.keys(c.topics).length}`,
    `Feed-Fehler: ${c.lastError || '–'}`,
    `Spiegel: ${!c.fallbackUrl ? 'ausgeschaltet' : c.mirrorDown ? 'offline/nicht nutzbar' : 'eingeschaltet'}`,
  ];
  return (
    <View style={styles.diagBox}>
      {lines.map((l, i) => (
        <Text key={i} style={styles.diagLine} numberOfLines={2}>
          {l}
        </Text>
      ))}
      <View style={{ height: spacing.sm }} />
      {/*
        Bewusst ohne `await`: reconnectNow() läuft, bis die Verbindung steht –
        das kann dauern. Der Fortschritt steht ohnehin in den Zeilen darüber
        (Zustand/Versuche), die bei jeder Aktualisierung neu gelesen werden.
      */}
      <Button
        label="Jetzt neu verbinden"
        variant="ghost"
        onPress={() => void liveClient.reconnectNow('Neuverbindung von Hand')}
      />
      <Text style={styles.diagLine} numberOfLines={3}>
        Hilft nach einem Netzwechsel (WLAN ↔ Mobilfunk): Wird der Feed mit 403
        abgewiesen, liegt das am Netz, nicht am Gerät.
      </Text>
    </View>
  );
}

function flagBg(cls: string): string {
  switch (cls) {
    case 'green':
      return '#00a33f';
    case 'yellow':
      return '#ffd500';
    case 'sc':
      return '#ff8c00';
    case 'vsc':
      return '#ff6a00';
    case 'red':
      return '#e10600';
    case 'chequered':
      return '#101010';
    default:
      return '#1b2033';
  }
}

function flagFg(cls: string): string {
  return cls === 'yellow' || cls === 'sc' || cls === 'vsc' ? '#141414' : '#ffffff';
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: spacing.md },
  header: {
    backgroundColor: colors.card,
    borderColor: colors.borderSoft,
    borderWidth: 1,
    borderRadius: radius.md,
    padding: spacing.md,
    gap: 6,
  },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  pill: { borderRadius: 6, paddingHorizontal: 8, paddingVertical: 3 },
  pillText: { color: '#fff', fontSize: 10, fontWeight: '900', letterSpacing: 1 },
  title: { color: colors.text, fontSize: fonts.small, fontWeight: '600', flexShrink: 1 },
  headerRow2: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  clock: { color: colors.text, fontSize: 22, fontWeight: '900', fontVariant: ['tabular-nums'] },
  lapPill: { fontSize: 12, fontWeight: '800', fontVariant: ['tabular-nums'] },
  qPill: {
    color: colors.text,
    backgroundColor: colors.bgElevated,
    fontSize: 11,
    fontWeight: '800',
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
    overflow: 'hidden',
  },
  feedState: { color: colors.textFaint, fontSize: 10.5, flexShrink: 1 },
  flagBar: {
    borderRadius: radius.md,
    paddingVertical: 8,
    paddingHorizontal: spacing.md,
    marginTop: spacing.sm,
    alignItems: 'center',
  },
  flagText: { fontSize: 12, fontWeight: '900', letterSpacing: 1 },
  headerWide: { paddingVertical: spacing.sm, gap: 4 },
  clockWide: { fontSize: 19 },
  flagPill: { borderRadius: 6, paddingHorizontal: 8, paddingVertical: 3 },
  flagPillText: { fontSize: 10.5, fontWeight: '900', letterSpacing: 1 },
  chipRowWide: { marginTop: spacing.sm, gap: spacing.xs },
  // Kacheln nebeneinander im Querformat: nur Spaltenabstand, die Höhe kommt
  // vom marginBottom der Kachel selbst (sonst doppelter Zeilenabstand).
  gridRow: { flexDirection: 'row', flexWrap: 'wrap', columnGap: spacing.sm, alignItems: 'flex-start' },
  focusHint: {
    color: colors.textFaint,
    fontSize: fonts.tiny,
    lineHeight: 17,
    marginTop: spacing.md,
    textAlign: 'center',
  },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.md },
  btnRow: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.md },
  diagBox: {
    marginTop: spacing.sm,
    paddingTop: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.borderSoft,
    gap: 2,
  },
  diagLine: { color: colors.textFaint, fontSize: 10.5, lineHeight: 14 },
  infoCard: { backgroundColor: colors.bgElevated, borderColor: colors.border },
  infoTitle: { color: colors.text, fontSize: fonts.body, fontWeight: '700', marginBottom: spacing.sm },
  infoText: { color: colors.textDim, fontSize: fonts.small, lineHeight: 20, marginBottom: spacing.sm },
});
