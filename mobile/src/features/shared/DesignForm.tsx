import { type ComponentProps, createContext, type ReactNode, useContext } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { type PressAction, usePressOnce } from '@/components/ui/press-once';
import { Maple } from '@/constants/maple';

/** The designed pages' form pieces: white cards, pill choices, labelled inputs and a blue button. */
export const FORM = { ink: Maple.navy, body: Maple.body, blue: Maple.blue, line: Maple.blueSelected } as const;

export function FormCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.card}>
      <Text style={styles.cardTitle}>{title}</Text>
      {children}
    </View>
  );
}

export function FormLabel({ children }: { children: string }) {
  return <Text style={styles.label}>{children}</Text>;
}

export function Choices({ children, multiple = false }: { children: ReactNode; multiple?: boolean }) {
  return (
    <View style={styles.choices} accessibilityRole={multiple ? undefined : 'radiogroup'}>
      {children}
    </View>
  );
}

/** A pill choice: one of a set (a radio), or with `multiple` one of many that can be ticked together (a checkbox). */
export function Choice({ label, on, onPress, multiple = false }: { label: string; on: boolean; onPress: () => void; multiple?: boolean }) {
  return (
    <Pressable style={[styles.choice, on && styles.choiceOn]} onPress={onPress} accessibilityRole={multiple ? 'checkbox' : 'radio'} accessibilityState={{ checked: on }}>
      <Text style={[styles.choiceText, on && styles.choiceTextOn]}>{label}</Text>
    </Pressable>
  );
}

/** Whether a field sits in a FormRow. Only there does it take a share of the width: in a column that share would be empty height. */
const InRow = createContext(false);

export function Input({ label, ...props }: { label: string } & ComponentProps<typeof TextInput>) {
  const inRow = useContext(InRow);
  return (
    <View style={inRow ? styles.fieldInRow : styles.field}>
      <FormLabel>{label}</FormLabel>
      <TextInput style={styles.input} placeholderTextColor={Maple.faint} accessibilityLabel={label} {...props} />
    </View>
  );
}

/** A few lines of free text, with an optional hint under the label. */
export function TextArea({ label, hint, ...props }: { label: string; hint?: string } & ComponentProps<typeof TextInput>) {
  const inRow = useContext(InRow);
  return (
    <View style={inRow ? styles.fieldInRow : styles.field}>
      <FormLabel>{label}</FormLabel>
      {hint ? <Text style={styles.hint}>{hint}</Text> : null}
      <TextInput style={[styles.input, styles.area]} placeholderTextColor={Maple.faint} accessibilityLabel={label} multiline textAlignVertical="top" {...props} />
    </View>
  );
}

export function FormRow({ children }: { children: ReactNode }) {
  return (
    <InRow.Provider value>
      <View style={styles.pair}>{children}</View>
    </InRow.Provider>
  );
}

export function FormMessage({ text, good = false }: { text: string | null | undefined; good?: boolean }) {
  if (!text) return null;
  return (
    <Text style={good ? styles.good : styles.error} accessibilityLiveRegion="polite">
      {text}
    </Text>
  );
}

/** The form's main button. An action that returns a promise keeps it busy, and ignores further presses, until it settles. */
export function PrimaryButton({ label, busy = false, onPress }: { label: string; busy?: boolean; onPress: PressAction }) {
  const { press, running } = usePressOnce(onPress);
  const working = busy || running;
  return (
    <Pressable
      style={[styles.primary, working && styles.busy]}
      onPress={press}
      disabled={working}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: working, busy: working }}>
      {working ? <ActivityIndicator color={Maple.surface} /> : <Text style={styles.primaryText}>{label}</Text>}
    </Pressable>
  );
}

export function OutlineButton({ label, onPress, accessibilityLabel }: { label: string; onPress: PressAction; accessibilityLabel?: string }) {
  const { press, running } = usePressOnce(onPress);
  return (
    <Pressable
      style={[styles.outline, running && styles.busy]}
      onPress={press}
      disabled={running}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: running, busy: running }}>
      <Text style={styles.outlineText}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { gap: 10, padding: 16, borderRadius: 12, borderWidth: 1, borderColor: FORM.line, backgroundColor: Maple.surface },
  cardTitle: { fontSize: 16, fontWeight: '800', color: FORM.ink },
  label: { fontSize: 12.5, fontWeight: '600', color: FORM.ink },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  // A long label (a learning outcome, say) wraps inside the form on a phone instead of running past its edge.
  choice: { maxWidth: '100%', paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999, borderWidth: 1, borderColor: Maple.blueLine },
  choiceOn: { borderColor: FORM.blue, backgroundColor: Maple.blueSelected },
  choiceText: { fontSize: 13, color: FORM.ink },
  choiceTextOn: { color: FORM.blue, fontWeight: '700' },
  pair: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  field: { gap: 4 },
  fieldInRow: { flexGrow: 1, flexBasis: 200, gap: 4 },
  input: { height: 42, paddingVertical: 0, paddingHorizontal: 12, borderRadius: 8, borderWidth: 1, borderColor: Maple.blueLine, fontSize: 14, color: FORM.ink, backgroundColor: Maple.surface },
  area: { height: 96, paddingVertical: 10 },
  hint: { fontSize: 12, color: Maple.faint },
  error: { fontSize: 12.5, color: Maple.errorText },
  good: { fontSize: 12.5, color: Maple.successText },
  primary: { height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 8, backgroundColor: FORM.blue },
  busy: { opacity: 0.7 },
  primaryText: { fontSize: 14, fontWeight: '700', color: Maple.surface },
  outline: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 7, borderWidth: 1, borderColor: Maple.blueLine },
  outlineText: { fontSize: 12.5, fontWeight: '700', color: FORM.blue },
});
