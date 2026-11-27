/**
 * Zentraler Zustand der App.
 *
 * Ablauf beim Start:
 *   1. Gespeicherter Kalender aus dem Gerätespeicher -> sofort etwas sichtbar
 *   2. Kalender von der API holen (Hintergrund)
 *   3. TV-Programm vom Webspace holen und einarbeiten (optional)
 *   4. Erinnerungen als lokale Mitteilungen einplanen
 *   5. Live-Timing automatisch verbinden, wenn ein Session-Fenster läuft
 *
 * Kein Schritt braucht den Server zu Hause.
 */

import Constants from 'expo-constants';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState as RNAppState } from 'react-native';

import { fmtFull, SESSION_DURATION_MIN } from '../lib/time';
import { allSessions, loadCalendar, nextSession, nextWeekend, upcomingWeekends, type CalendarPayload } from '../lib/calendar';
import { applyTvToCalendar, fetchTvFeed } from '../lib/tv';
import { configureNotifications, countScheduled, syncReminders, type SyncResult } from '../lib/notifications';
import { liveClient, type LiveSnapshot } from '../lib/liveTiming';
import { decorate } from '../lib/decorate';
import { storage } from '../lib/storage';
import { DEFAULT_SETTINGS, type Session, type Settings } from '../lib/types';

const TV_URL =
  (Constants.expoConfig?.extra as any)?.tvProgrammeUrl ?? 'https://radarf1.dronepix.at/epg.php';
const FALLBACK_LIVE_URL =
  (Constants.expoConfig?.extra as any)?.fallbackLiveUrl ??
  'https://ki.dronepix.at/F1Pitwall/api/state';

export interface AppState {
  ready: boolean;
  loading: boolean;
  error: string | null;
  payload: CalendarPayload | null;
  settings: Settings;
  updateSettings: (patch: Partial<Settings>) => Promise<void>;
  reminderInfo: SyncResult | null;
  scheduledCount: number;
  tvInfo: { confirmed: number; listings: number; fetchedAt: string | null; error: string | null };
  live: LiveSnapshot;
  next: Session | null;
  weekend: ReturnType<typeof nextWeekend>;
  weekends: ReturnType<typeof upcomingWeekends>;
  sessions: Session[];
  refresh: () => Promise<void>;
  setLiveConnected: (on: boolean) => void;
  liveAutoWindow: { active: boolean; session: Session | null; reason: string };
}

export function useAppState(): AppState {
  const [ready, setReady] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [payload, setPayload] = useState<CalendarPayload | null>(null);
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [reminderInfo, setReminderInfo] = useState<SyncResult | null>(null);
  const [scheduledCount, setScheduledCount] = useState(0);
  const [tvInfo, setTvInfo] = useState<AppState['tvInfo']>({
    confirmed: 0,
    listings: 0,
    fetchedAt: null,
    error: null,
  });
  const [live, setLive] = useState<LiveSnapshot>(() => liveClient.snapshot());
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  /**
   * Uhr-Ticker: „Nächste Session", das Live-Fenster und die Countdowns hängen
   * an der aktuellen Zeit. Ohne Ticker altern sie, solange die App offen bleibt
   * – die Live-Verbindung würde dann z. B. nicht automatisch aufgehen.
   */
  const [clock, setClock] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setClock(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);

  // Live-Zustand abonnieren
  useEffect(() => liveClient.subscribe(setLive), []);

  // Mitteilungsverhalten einmalig festlegen
  useEffect(() => {
    configureNotifications();
  }, []);

  const syncRemindersNow = useCallback(async (data: CalendarPayload | null, cfg: Settings) => {
    if (!data) return;
    const info = await syncReminders(data, cfg);
    setReminderInfo(info);
    setScheduledCount(await countScheduled());
  }, []);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const fresh = await loadCalendar();
      if (fresh.errors.length > 0 && fresh.weekends.length === 0) {
        const cached = await storage.loadCalendar();
        if (cached) {
          setPayload(cached);
          setError(
            `Kalender nicht erreichbar – gespeicherter Stand vom ${fmtFull(cached.fetchedAtUtc)} (Wiener Zeit)`,
          );
          setLoading(false);
          setReady(true);
          void syncRemindersNow(cached, settingsRef.current);
          return;
        }
        setError(fresh.errors.join(' | '));
        setLoading(false);
        setReady(true);
        return;
      }

      // SOFORT sichtbar: Der Kalender steht, damit das Live-Fenster öffnen und
      // die Verbindung zum F1-Feed starten kann. TV-Programm und Erinnerungen
      // laufen im Hintergrund nach – sie blockierten vorher den Start und der
      // Live-Tab blieb mehrere Sekunden leer.
      setPayload(fresh);
      setLoading(false);
      setReady(true);
      void storage.saveCalendar(fresh).catch(() => undefined);
      void syncRemindersNow(fresh, settingsRef.current);

      // TV-Programm einarbeiten (optional – Fehler sind hier unkritisch).
      // applyTvToCalendar schreibt in den Kalender hinein, deshalb wird der
      // Zustand danach einmal neu angestoßen.
      void (async () => {
        try {
          const feed = await fetchTvFeed(TV_URL);
          const confirmed = applyTvToCalendar(fresh, feed);
          setTvInfo({
            confirmed,
            listings: feed.listings.length,
            fetchedAt: feed.generatedAtUtc,
            error: null,
          });
          setPayload({ ...fresh });
          void storage.saveCalendar(fresh).catch(() => undefined);
        } catch (e: any) {
          setTvInfo((prev) => ({
            ...prev,
            error: `TV-Programm nicht abrufbar (${String(e?.message ?? e).slice(0, 40)})`,
          }));
        }
      })();
    } catch (e: any) {
      setError(String(e?.message ?? e));
      setLoading(false);
      setReady(true);
    }
  }, [syncRemindersNow]);

  // Erster Start: Cache zeigen, dann nachladen
  useEffect(() => {
    (async () => {
      const [cached, cfg] = await Promise.all([storage.loadCalendar(), storage.loadSettings()]);
      setSettings(cfg);
      if (cached) {
        setPayload(cached);
        setReady(true);
        void syncRemindersNow(cached, cfg);
      }
      await refresh();
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const updateSettings = useCallback(
    async (patch: Partial<Settings>) => {
      const next = { ...settingsRef.current, ...patch };
      setSettings(next);
      settingsRef.current = next;
      await storage.saveSettings(next);
      await syncRemindersNow(payload, next);
    },
    [payload, syncRemindersNow],
  );

  /** Läuft gerade (oder gleich) eine Session, für die Live-Daten sinnvoll sind? */
  const liveAutoWindow = useMemo(() => {
    const now = clock;
    const cfg = settings;
    if (!payload) return { active: false, session: null, reason: 'kein Kalender geladen' };
    for (const session of allSessions(payload)) {
      const lead = cfg.liveLeadMin * 60_000;
      const duration = (SESSION_DURATION_MIN[session.kind] ?? 120) * 60_000;
      const trail = cfg.liveTrailMin * 60_000;
      if (now >= session.startUtc - lead && now <= session.startUtc + duration + trail) {
        return {
          active: true,
          session,
          reason: now < session.startUtc ? `beginnt in Kürze (${session.label})` : `läuft (${session.label})`,
        };
      }
    }
    return { active: false, session: null, reason: 'außerhalb eines Session-Fensters' };
  }, [
    payload,
    clock,
    live.connection.status,
    settings.liveAutoConnect,
    settings.liveLeadMin,
    settings.liveTrailMin,
  ]); // eslint-disable-line react-hooks/exhaustive-deps

  // Ausweichroute: URL folgt der Einstellung – sofort und unabhängig vom
  // Kalenderstand, damit der Live-Tab sie auch beim Öffnen direkt nach dem
  // App-Start nutzen kann (früher erst nach dem ersten Fenster-Durchlauf).
  useEffect(() => {
    liveClient.fallbackUrl = settings.useFallbackServer ? FALLBACK_LIVE_URL : null;
    liveClient.syncBackupRoute();
  }, [settings.useFallbackServer]);

  // Automatisch verbinden / trennen
  useEffect(() => {
    if (!ready) return;
    liveClient.fallbackUrl = settings.useFallbackServer ? FALLBACK_LIVE_URL : null;
    // Damit ein veralteter Backup-Stand nicht als laufende Session durchgeht
    liveClient.expectedSessionName = liveAutoWindow.session?.raceName ?? null;
    if (settings.liveAutoConnect && liveAutoWindow.active && live.connection.status === 'aus') {
      void liveClient.start('automatisch');
    } else if (
      !liveAutoWindow.active &&
      live.connection.status !== 'aus' &&
      live.connection.mode === 'direct' &&
      // Der Live-Tab ist offen: nicht mitten beim Zuschauen trennen
      !liveClient.keepAlive
    ) {
      liveClient.stop('Fenster beendet');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    ready,
    liveAutoWindow.active,
    liveAutoWindow.session,
    settings.liveAutoConnect,
    settings.useFallbackServer,
  ]);

  // Nach dem Aufwachen aus dem Hintergrund: Erinnerungen prüfen + Live neu verbinden
  useEffect(() => {
    const sub = RNAppState.addEventListener('change', (state) => {
      if (state === 'active') {
        void syncRemindersNow(payload, settingsRef.current);
        if (liveAutoWindow.active && !liveClient.connected && settingsRef.current.liveAutoConnect) {
          void liveClient.start('nach Hintergrund');
        }
      }
    });
    return () => sub.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [payload, liveAutoWindow.active]);

  const setLiveConnected = useCallback((on: boolean) => {
    if (on) void liveClient.start('manuell');
    else liveClient.stop('manuell');
  }, []);

  const now = clock;
  /** Kalender mit den Einstellungen verrechnet (Vorlaufzeiten, Stummschaltungen) */
  const decorated = useMemo(
    () => (payload ? decorate(payload, settings) : null),
    [payload, settings],
  );
  const sessions = useMemo(() => (decorated ? allSessions(decorated) : []), [decorated]);

  return {
    ready,
    loading,
    error,
    payload: decorated,
    settings,
    updateSettings,
    reminderInfo,
    scheduledCount,
    tvInfo,
    live,
    next: decorated ? nextSession(decorated, now) : null,
    weekend: decorated ? nextWeekend(decorated, now) : null,
    weekends: decorated ? upcomingWeekends(decorated, 4, now) : [],
    sessions,
    refresh,
    setLiveConnected,
    liveAutoWindow,
  };
}
