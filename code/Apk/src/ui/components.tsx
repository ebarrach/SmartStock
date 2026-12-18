import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { theme } from './theme';
const c = theme.colors;
/**
 * Renders children inside a standard SmartStock card.
 * @param props.children - Card content.
 * @returns Styled card element.
 */
export function Card({ children }: React.PropsWithChildren) {
  return <View style={styles.card}>{children}</View>;
}
/**
 * Renders a labelled, accessible action with optional icon and secondary style.
 * @param props.label - Visible and accessible action name.
 * @param props.onPress - Callback activated by the action.
 * @param props.disabled - Whether the action is unavailable.
 * @param props.secondary - Whether to use the secondary style.
 * @param props.icon - Optional decorative action icon.
 * @returns Pressable action element.
 */
export function Action({
  label,
  onPress,
  disabled = false,
  secondary = false,
  icon,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  secondary?: boolean;
  icon?: React.ReactNode;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      style={[
        styles.button,
        secondary && styles.secondary,
        disabled && { opacity: 0.45 },
      ]}
    >
      {icon}
      <Text
        style={{ color: secondary ? c.navigation : 'white', fontWeight: '700' }}
      >
        {label}
      </Text>
    </Pressable>
  );
}
/**
 * Renders a labelled controlled text input.
 * @param props.label - Visible and accessible field name.
 * @param props.value - Current text value.
 * @param props.onChangeText - Callback receiving the updated text.
 * @param props.numeric - Whether to request the numeric keyboard.
 * @returns Field label and accessible input.
 */
export function Field({
  label,
  value,
  onChangeText,
  numeric = false,
}: {
  label: string;
  value: string;
  onChangeText: (v: string) => void;
  numeric?: boolean;
}) {
  return (
    <View style={{ gap: 6 }}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        value={value}
        onChangeText={onChangeText}
        keyboardType={numeric ? 'numbers-and-punctuation' : 'default'}
        autoCapitalize="none"
        autoCorrect={false}
        style={styles.input}
      />
    </View>
  );
}
/**
 * Renders an informational message or an accessible error.
 * @param props.text - Message content.
 * @param props.error - Whether to mark the message as an error.
 * @returns Text element with the appropriate role.
 */
export function Message({
  text,
  error = false,
}: {
  text: string;
  error?: boolean;
}) {
  return (
    <Text
      accessibilityRole={error ? 'alert' : 'text'}
      style={{ color: error ? c.red : c.muted, lineHeight: 22 }}
    >
      {text}
    </Text>
  );
}
/**
 * Renders an activity indicator with a loading label.
 * @returns Loading-state component.
 */
export function Loading() {
  return (
    <View style={{ padding: 20, gap: 12 }}>
      <ActivityIndicator color={c.teal} />
      <Message text="Chargement…" />
    </View>
  );
}
/**
 * Renders text as a section heading.
 * @param props.children - Heading content.
 * @returns Accessible heading element.
 */
export function Title({ children }: React.PropsWithChildren) {
  return (
    <Text accessibilityRole="header" style={styles.title}>
      {children}
    </Text>
  );
}
export const styles = StyleSheet.create({
  card: {
    backgroundColor: c.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: c.border,
    padding: 20,
    gap: 14,
  },
  button: {
    flexDirection: 'row',
    gap: 8,
    alignSelf: 'flex-start',
    minHeight: 48,
    paddingHorizontal: 18,
    paddingVertical: 13,
    borderRadius: 10,
    backgroundColor: c.navigation,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondary: { backgroundColor: '#e7f6f2' },
  input: {
    minHeight: 48,
    borderWidth: 1,
    borderColor: c.border,
    borderRadius: 10,
    padding: 12,
    color: c.ink,
    backgroundColor: c.surface,
  },
  label: { color: c.ink, fontWeight: '600' },
  title: { color: c.ink, fontSize: 24, fontWeight: '700' },
});
