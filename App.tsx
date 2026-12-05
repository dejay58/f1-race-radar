/**
 * F1 Race Radar – iPhone-App
 *
 * Vier Bereiche: Übersicht · Termine · Live-Timing · Einstellungen.
 * Die Navigation ist bewusst ohne Zusatzbibliothek gebaut (weniger Abhängigkeiten
 * = weniger Fehlerquellen beim Bauen für TestFlight).
 */

import * as Notifications from 'expo-notifications';
import { StatusBar } from 'expo-status-bar';
import * as Updates from 'expo-updates';
import React, { useEffect, useRef, useState } from 'react';
import { AppState as GeraeteZustand, Platform, Pressable, SafeAreaView, StyleSheet, Text, View } from 'react-native';

import { Loader } from './src/components/ui';
import { EinstellungenScreen } from './src/screens/Einstellungen';
import { LiveScreen } from './src/screens/Live';
import { TermineScreen } from './src/screens/Termine';
import { UebersichtScreen } from './src/screens/Uebersicht';
import {
  dauerbetriebHintergrund,
  dauerbetriebInfo,
  dauerbetriebStarten,
  dauerbetriebStoppen,
} from './src/lib/dauerbetrieb';
import { liveClient } from './src/lib/liveTiming';
import { flaggenAusgabePruefen, standardHaken } from './src/lib/flaggenAusgabe';
import { configureNotifications } from './src/lib/notifications';
import { useAppState } from './src/state/useAppState';
import { colors, fonts, spacing } from './src/theme';

type TabKey = 'uebersicht' | 'termine' | 'live' | 'einstellungen';

const TABS: Array<{ key: TabKey; label: string; icon: string }> = [
  { key: 'uebersicht', label: 'Übersicht', icon: '🏁' },
  { key: 'termine', label: 'Termine', icon: '📅' },
  { key: 'live', label: 'Live', icon: '⚡' },
  { key: 'einstellungen', label: 'Mehr', icon: '⚙️' },
];

export default function App(): React.JSX.Element {
  const state = useAppState();
  const [tab, setTab] = useState<TabKey>('uebersicht');

  // Tippen auf eine Erinnerung -> Live-Timing öffnen
  useEffect(() => {
    configureNotifications();

    const openFromResponse = (response: Notifications.NotificationResponse | null) => {
      const data = response?.notification?.request?.content?.data as any;
      if (data?.goLive) setTab('live');
    };

    const sub = Notifications.addNotificationResponseReceivedListener(openFromResponse);
    void Notifications.getLastNotificationResponseAsync().then(openFromResponse).catch(() => {});
    return () => sub.remove();
  }, []);

  // Diagnose APP-WEIT scharf schalten. Bisher geschah das erst beim Öffnen des
  // Live-Tabs – lief die App in der Übersicht, blieb die Blackbox stumm und jede
  // Ursache am Gerät war eine Vermutung (genau so passiert am 29.11.2026).
  useEffect(() => {
    liveClient.diagUpdateId = Updates.updateId ? String(Updates.updateId).slice(0, 8) : 'embedded';
    liveClient.diagEnabled = true;
    liveClient.diag('app-start: dauer=' + (state.settings.dauerbetrieb ? 'an' : 'aus'), true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // U30 (05.12.2026) - DRITTER UND GROESSTER FEHLER DER TON-KETTE:
  // Ton und Mitteilung hingen AUSSCHLIESSLICH in `Live.tsx`, und dieser
  // Bildschirm wird nur eingehaengt, wenn der Live-Tab offen ist
  // (`{tab === 'live' && <LiveScreen .../>}`). Standard-Tab ist aber
  // 'uebersicht'. Lief die App in der Uebersicht, bei den Terminen oder in
  // den Einstellungen, kam bei einem Flaggenwechsel NIE etwas - genau der
  // Befund des Auftraggebers vom 04.12.2026. Deshalb jetzt APP-WEIT.
  const tonWunsch = useRef(state.settings.flagSounds);
  useEffect(() => {
    tonWunsch.current = state.settings.flagSounds;
  }, [state.settings.flagSounds]);
  const tabRef = useRef(tab);
  useEffect(() => {
    tabRef.current = tab;
  }, [tab]);

  // Der eigentliche Auslöser: sekündlich die Flaggen-Schlange leeren und Ton +
  // Mitteilung ausgeben. Läuft APP-WEIT, also auch in der Übersicht, bei den
  // Terminen und in den Einstellungen. Vor U30 saß das nur in `Live.tsx`.
  useEffect(() => {
    const haken = standardHaken(
      () => tonWunsch.current,
      () => tabRef.current,
    );
    const pruefen = () => {
      void flaggenAusgabePruefen(haken).catch((e: any) =>
        liveClient.diag('flaggen-ausgabe-ko: ' + String(e?.message ?? e).slice(0, 60), true),
      );
    };
    pruefen();
    const timer = setInterval(pruefen, 1000);
    return () => clearInterval(timer);
  }, []);

  // Dauerbetrieb, Hebel 2: Audio-Sitzung für den Hintergrund stellen. Wirkt
  // vollständig erst mit UIBackgroundModes in der Info.plist (nächster Build),
  // die Töne bei lautlosem Schalter gelten sofort.
  useEffect(() => {
    void dauerbetriebHintergrund().then(() => {
      liveClient.diag(
        'dauer-audio: ' + (dauerbetriebInfo().hintergrund ? 'gesetzt' : 'nicht gesetzt'),
        true,
      );
    });
  }, []);

  const dauerWunsch = state.settings.dauerbetrieb !== false;

  // Dauerbetrieb, Hebel 1: Bildschirm wach halten. Nur im Vordergrund – beim
  // Weggehen wird ausgeschaltet, sonst läuft der Akku leer.
  useEffect(() => {
    if (!dauerWunsch) {
      void dauerbetriebStoppen('schalter-aus').then(() => {
        liveClient.diag('dauer: ausgeschaltet (Schalter)', true);
      });
      return;
    }
    void dauerbetriebStarten('app-offen').then((i) => {
      liveClient.diag(
        'dauer: verfuegbar=' +
          (i.verfuegbar ? 1 : 0) +
          ' aktiv=' +
          (i.aktiv ? 1 : 0) +
          ' grund=' +
          i.grund +
          (i.meldung ? ' meldung=' + i.meldung : ''),
        true,
      );
    });
    const hoeren = GeraeteZustand.addEventListener('change', (z: string) => {
      if (z === 'active') void dauerbetriebStarten('vordergrund');
      else void dauerbetriebStoppen('hintergrund');
    });
    return () => hoeren.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dauerWunsch]);

  const liveActive = state.live.connection.connected || state.liveAutoWindow.active;

  if (!state.ready && state.loading) {
    return (
      <SafeAreaView style={styles.boot}>
        <StatusBar style="light" />
        <Text style={styles.bootTitle}>F1 Race Radar</Text>
        <Loader label="Kalender wird geladen …" />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.root}>
      <StatusBar style="light" />

      <View style={styles.body}>
        {tab === 'uebersicht' && (
          <UebersichtScreen state={state} onOpenLive={() => setTab('live')} onOpenCalendar={() => setTab('termine')} />
        )}
        {tab === 'termine' && <TermineScreen state={state} onOpenLive={() => setTab('live')} />}
        {tab === 'live' && <LiveScreen state={state} />}
        {tab === 'einstellungen' && <EinstellungenScreen state={state} />}
      </View>

      <View style={styles.tabBar}>
        {TABS.map((t) => {
          const active = tab === t.key;
          return (
            <Pressable key={t.key} style={styles.tab} onPress={() => setTab(t.key)}>
              <View style={styles.tabIconWrap}>
                <Text style={[styles.tabIcon, active ? styles.tabIconActive : null]}>{t.icon}</Text>
                {t.key === 'live' && liveActive && <View style={styles.liveBadge} />}
              </View>
              <Text style={[styles.tabLabel, active ? styles.tabLabelActive : null]}>{t.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  boot: { flex: 1, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center', gap: spacing.md },
  bootTitle: { color: colors.text, fontSize: fonts.title, fontWeight: '900' },
  body: { flex: 1 },
  tabBar: {
    flexDirection: 'row',
    backgroundColor: colors.bgElevated,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: spacing.sm,
    paddingBottom: Platform.OS === 'ios' ? spacing.xl : spacing.md,
  },
  tab: { flex: 1, alignItems: 'center', gap: 3 },
  tabIconWrap: { position: 'relative' },
  tabIcon: { fontSize: 20, opacity: 0.55 },
  tabIconActive: { opacity: 1 },
  tabLabel: { color: colors.textFaint, fontSize: fonts.tiny, fontWeight: '600' },
  tabLabelActive: { color: colors.accent },
  liveBadge: {
    position: 'absolute',
    top: -1,
    right: -6,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.green,
  },
});
