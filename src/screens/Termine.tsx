/** Alle Termine: nach Rennwochenenden gruppiert, mit Filter und Suchfeld. */

import React, { useMemo, useState } from 'react';
import { RefreshControl, ScrollView, SectionList, StyleSheet, Text, TextInput, View } from 'react-native';

import { SessionRow } from '../components/Sessions';
import { Card, Chip, SectionTitle } from '../components/ui';
import { fmtDayShort, fmtWeekdayLong, toVienna } from '../lib/time';
import type { Session } from '../lib/types';
import type { AppState } from '../state/useAppState';
import { colors, contentMaxWidth, fonts, radius, spacing } from '../theme';

type FilterKey = 'all' | 'race' | 'qualifying' | 'sprint' | 'practice' | 'future';

const FILTERS: Array<{ key: FilterKey; label: string }> = [
  { key: 'all', label: 'Alle' },
  { key: 'future', label: 'Kommende' },
  { key: 'race', label: '🏁 Rennen' },
  { key: 'qualifying', label: '⏱️ Qualifying' },
  { key: 'sprint', label: '⚡ Sprint' },
  { key: 'practice', label: '🛠️ Trainings' },
];

function matchesFilter(session: Session, filter: FilterKey, now: number): boolean {
  switch (filter) {
    case 'all':
      return true;
    case 'future':
      return session.startUtc >= now;
    case 'race':
      return session.kind === 'race';
    case 'qualifying':
      return session.kind === 'qualifying' || session.kind === 'sprint_qualifying';
    case 'sprint':
      return session.kind === 'sprint' || session.kind === 'sprint_qualifying';
    case 'practice':
      return session.kind === 'practice';
    default:
      return true;
  }
}

export function TermineScreen({
  state,
  onOpenLive,
}: {
  state: AppState;
  onOpenLive: () => void;
}) {
  const [filter, setFilter] = useState<FilterKey>('future');
  const [query, setQuery] = useState('');
  const [now, setNow] = useState(() => Date.now());

  const sections = useMemo(() => {
    const q = query.trim().toLowerCase();
    const out: Array<{ title: string; data: Session[]; key: string }> = [];
    for (const weekend of state.payload?.weekends ?? []) {
      const sessions = weekend.sessions.filter(
        (s) =>
          matchesFilter(s, filter, now) &&
          (!q ||
            `${weekend.raceNameDe} ${weekend.countryDe} ${weekend.locality} ${weekend.circuit} ${s.label}`
              .toLowerCase()
              .includes(q)),
      );
      if (sessions.length === 0) continue;
      const t = toVienna(weekend.raceStartUtc);
      out.push({
        key: weekend.uid,
        title: `${fmtWeekdayLong(weekend.raceStartUtc)} ${String(t.day).padStart(2, '0')}.${String(t.month).padStart(2, '0')}.${t.year} · ${weekend.raceNameDe}`,
        data: sessions,
      });
    }
    return out;
  }, [state.payload, filter, query, now]);

  const toggleReminder = (session: Session) => {
    const overrides = { ...(state.settings.reminderOverrides ?? {}) };
    // Effektiven Zustand umkehren. Bei Trainings, die global aus sind, muss ein
    // explizites true gespeichert werden, damit die Glocke sie einzeln einschaltet.
    const next = !session.reminderEnabled;
    if (next && session.kind !== 'practice') delete overrides[session.uid];
    else overrides[session.uid] = next;
    void state.updateSettings({ reminderOverrides: overrides });
  };

  const total = sections.reduce((sum, s) => sum + s.data.length, 0);

  return (
    <View style={styles.screen}>
      <View style={styles.head}>
        <Text style={styles.title}>Alle Termine</Text>
        <Text style={styles.sub}>
          {total} Sessions · {sections.length} Rennwochenenden · Zeiten in Wiener Zeit
        </Text>
        <TextInput
          style={styles.search}
          placeholder="Suchen: Land, Ort, Strecke …"
          placeholderTextColor={colors.textFaint}
          value={query}
          onChangeText={setQuery}
          autoCorrect={false}
          autoCapitalize="none"
        />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filters}>
          {FILTERS.map((f) => (
            <View key={f.key} style={{ marginRight: spacing.sm }}>
              <Chip
                label={f.label}
                color={filter === f.key ? colors.accent : colors.textDim}
                filled={filter === f.key}
                onPress={() => setFilter(f.key)}
              />
            </View>
          ))}
        </ScrollView>
      </View>

      <SectionList
        sections={sections}
        keyExtractor={(item) => item.uid}
        stickySectionHeadersEnabled
        refreshControl={
          <RefreshControl refreshing={state.loading} onRefresh={() => void state.refresh()} tintColor={colors.accent} colors={[colors.accent]} />
        }
        renderSectionHeader={({ section }) => (
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionText} numberOfLines={1}>
              {section.title}
            </Text>
          </View>
        )}
        renderItem={({ item }) => (
          <View style={styles.itemWrap}>
            <SessionRow
              session={item}
              now={now}
              onToggleReminder={toggleReminder}
              onOpenLive={() => onOpenLive()}
            />
          </View>
        )}
        ListEmptyComponent={
          <Card>
            <Text style={styles.empty}>Keine Termine für diese Auswahl.</Text>
            <Text style={styles.emptyHint}>
              {state.payload
                ? 'Anderen Filter wählen oder die Suche leeren.'
                : 'Kalender wird geladen – bitte kurz warten oder nach unten ziehen.'}
            </Text>
          </Card>
        }
        contentContainerStyle={{ paddingBottom: spacing.xl, width: '100%', maxWidth: contentMaxWidth, alignSelf: 'center' }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  head: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.lg,
    paddingBottom: spacing.sm,
    width: '100%',
    maxWidth: contentMaxWidth,
    alignSelf: 'center',
  },
  title: { color: colors.text, fontSize: fonts.title, fontWeight: '900' },
  sub: { color: colors.textFaint, fontSize: fonts.small, marginTop: 2, marginBottom: spacing.md },
  search: {
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
    color: colors.text,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
    fontSize: fonts.body,
    marginBottom: spacing.sm,
  },
  filters: { paddingVertical: spacing.xs },
  sectionHeader: {
    backgroundColor: colors.bg,
    paddingVertical: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.borderSoft,
    marginTop: spacing.sm,
  },
  sectionText: { color: colors.textDim, fontSize: fonts.small, fontWeight: '800', letterSpacing: 0.3 },
  itemWrap: {
    backgroundColor: colors.card,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.borderSoft,
    paddingHorizontal: spacing.md,
    marginBottom: spacing.sm - 2,
  },
  empty: { color: colors.text, fontSize: fonts.body, fontWeight: '700' },
  emptyHint: { color: colors.textDim, fontSize: fonts.small, marginTop: spacing.sm, lineHeight: 19 },
});
