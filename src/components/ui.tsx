/** Kleine, wiederverwendbare Bausteine der Oberfläche. */

import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import { colors, fonts, radius, spacing } from '../theme';

export function Card({
  children,
  style,
  onPress,
  active,
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  onPress?: () => void;
  active?: boolean;
}) {
  const base = [styles.card, active ? styles.cardActive : null, style];
  if (onPress) {
    return (
      <Pressable
        onPress={onPress}
        style={({ pressed }) => [base, pressed ? styles.pressed : null]}
      >
        {children}
      </Pressable>
    );
  }
  return <View style={base}>{children}</View>;
}

export function Chip({
  label,
  color = colors.textDim,
  filled,
  onPress,
  small,
}: {
  label: string;
  color?: string;
  filled?: boolean;
  onPress?: () => void;
  small?: boolean;
}) {
  const content = (
    <View
      style={[
        styles.chip,
        small ? styles.chipSmall : null,
        filled ? { backgroundColor: color, borderColor: color } : { borderColor: color },
      ]}
    >
      <Text
        style={[
          styles.chipText,
          small ? styles.chipTextSmall : null,
          { color: filled ? colors.white : color },
        ]}
      >
        {label}
      </Text>
    </View>
  );
  if (onPress) {
    return <Pressable onPress={onPress}>{content}</Pressable>;
  }
  return content;
}

export function StatusDot({ color, pulse }: { color: string; pulse?: boolean }) {
  return (
    <View style={[styles.dot, { backgroundColor: color }, pulse ? styles.dotPulse : null]} />
  );
}

export function SectionTitle({ children, right }: { children: React.ReactNode; right?: React.ReactNode }) {
  return (
    <View style={styles.sectionRow}>
      <Text style={styles.sectionTitle}>{children}</Text>
      {right}
    </View>
  );
}

export function Button({
  label,
  onPress,
  variant = 'primary',
  disabled,
}: {
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'ghost' | 'danger';
  disabled?: boolean;
}) {
  const bg =
    variant === 'primary' ? colors.accent : variant === 'danger' ? '#4a1d1d' : colors.card;
  const border = variant === 'ghost' ? colors.border : bg;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: bg, borderColor: border },
        pressed ? styles.pressed : null,
        disabled ? styles.disabled : null,
      ]}
    >
      <Text style={[styles.buttonText, { color: variant === 'ghost' ? colors.text : colors.white }]}>
        {label}
      </Text>
    </Pressable>
  );
}

export function Loader({ label }: { label?: string }) {
  return (
    <View style={styles.loader}>
      <ActivityIndicator color={colors.accent} />
      {!!label && <Text style={styles.loaderText}>{label}</Text>}
    </View>
  );
}

export function KeyValue({ k, v, mono }: { k: string; v: string; mono?: boolean }) {
  return (
    <View style={styles.kvRow}>
      <Text style={styles.kvKey}>{k}</Text>
      <Text style={[styles.kvValue, mono ? styles.mono : null]} numberOfLines={2}>
        {v}
      </Text>
    </View>
  );
}

export function Toggle({
  label,
  hint,
  value,
  onChange,
}: {
  label: string;
  hint?: string;
  value: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <Pressable style={styles.toggleRow} onPress={() => onChange(!value)}>
      <View style={{ flex: 1 }}>
        <Text style={styles.toggleLabel}>{label}</Text>
        {!!hint && <Text style={styles.toggleHint}>{hint}</Text>}
      </View>
      <View style={[styles.switch, value ? styles.switchOn : null]}>
        <View style={[styles.knob, value ? styles.knobOn : null]} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.card,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderSoft,
    padding: spacing.lg,
    marginBottom: spacing.md,
  },
  cardActive: { backgroundColor: colors.cardActive, borderColor: colors.border },
  pressed: { opacity: 0.75 },
  disabled: { opacity: 0.4 },
  chip: {
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: 4,
    alignSelf: 'flex-start',
  },
  chipSmall: { paddingHorizontal: spacing.sm, paddingVertical: 2 },
  chipText: { fontSize: fonts.small, fontWeight: '600', letterSpacing: 0.2 },
  chipTextSmall: { fontSize: fonts.tiny },
  dot: { width: 9, height: 9, borderRadius: 5 },
  dotPulse: { opacity: 0.85 },
  sectionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.sm,
  },
  sectionTitle: {
    color: colors.textDim,
    fontSize: fonts.small,
    fontWeight: '700',
    letterSpacing: 1,
    textTransform: 'uppercase',
  },
  button: {
    borderRadius: radius.sm,
    borderWidth: 1,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonText: { fontSize: fonts.body, fontWeight: '700' },
  loader: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.md },
  loaderText: { color: colors.textDim, fontSize: fonts.small },
  kvRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 3, gap: spacing.md },
  kvKey: { color: colors.textDim, fontSize: fonts.small, flexShrink: 0 },
  kvValue: { color: colors.text, fontSize: fonts.small, textAlign: 'right', flexShrink: 1 },
  mono: { fontVariant: ['tabular-nums'] },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.md,
    gap: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderSoft,
  },
  toggleLabel: { color: colors.text, fontSize: fonts.body, fontWeight: '600' },
  toggleHint: { color: colors.textFaint, fontSize: fonts.tiny, marginTop: 2 },
  switch: {
    width: 46,
    height: 27,
    borderRadius: 14,
    backgroundColor: '#2b3542',
    padding: 3,
    justifyContent: 'center',
  },
  switchOn: { backgroundColor: colors.accent },
  knob: {
    width: 21,
    height: 21,
    borderRadius: 11,
    backgroundColor: colors.white,
  },
  knobOn: { alignSelf: 'flex-end' },
});
