/** Code the learner writes for the work, with what it should print when the teacher gave that. */
import { Platform, StyleSheet, Text, TextInput, View } from 'react-native';

import { Maple, Radii, Space, TypeScale } from '@/constants/maple';

import type { Workspace } from '../useWorkspace';
import { card } from '../work-style';
import { WorkButton } from '../WorkButton';

export const LANGUAGES = ['Python 3', 'JavaScript', 'Java', 'C++', 'SQL', 'HTML'] as const;
const MONO = Platform.select({ ios: 'Menlo', android: 'monospace', default: 'ui-monospace, Menlo, Consolas, monospace' });
const LINE = 22;
const LEAST_LINES = 12;

export function CodeText({ code }: { code: string }) {
  return (
    <View style={styles.box}>
      <Text style={styles.code} selectable>
        {code}
      </Text>
    </View>
  );
}

export function CodePane({ s }: { s: Workspace }) {
  const { work, typed } = s;
  const lines = typed.code.split('\n').length;
  const shown = Math.max(LEAST_LINES, lines + 1);
  return (
    <View style={styles.pane}>
      <View style={styles.languages} accessibilityRole="radiogroup" accessibilityLabel="Language">
        {LANGUAGES.map((l) => (
          <WorkButton key={l} label={l} look={typed.code_language === l ? 'smallMain' : 'small'} disabled={!work.editable && typed.code_language !== l} onPress={() => (work.editable ? s.type({ code_language: l }) : undefined)} says={`Language: ${l}${typed.code_language === l ? ', chosen' : ''}`} />
        ))}
      </View>
      <View style={[styles.box, styles.typing]}>
        <Text style={[styles.code, styles.gutter]} accessible={false} importantForAccessibility="no">
          {Array.from({ length: shown }, (_, i) => i + 1).join('\n')}
        </Text>
        <TextInput
          style={[styles.code, styles.input, { height: shown * LINE }]}
          value={typed.code}
          onChangeText={(code) => s.type({ code })}
          editable={work.editable}
          multiline
          scrollEnabled={false}
          autoCapitalize="none"
          autoCorrect={false}
          spellCheck={false}
          placeholder="Write your code here"
          placeholderTextColor={Maple.muted}
          accessibilityLabel="Your code"
        />
      </View>
      {work.expected_output ? (
        <View style={card.note}>
          <Text style={card.name}>Expected output</Text>
          <Text style={styles.code}>{work.expected_output}</Text>
          {work.expected_output_hint ? <Text style={card.text}>{work.expected_output_hint}</Text> : null}
        </View>
      ) : null}
      <Text style={card.quiet}>Maple keeps your code with your work. Run it on a computer to check what it prints.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pane: { gap: Space.sm, padding: Space.sm },
  languages: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.xs },
  box: { padding: Space.sm, borderRadius: Radii.control, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.subtle },
  typing: { flexDirection: 'row', gap: Space.sm },
  code: { ...TypeScale.meta, fontFamily: MONO, lineHeight: LINE, color: Maple.navy },
  gutter: { minWidth: 24, textAlign: 'right', color: Maple.muted },
  input: { flex: 1, minWidth: 0, padding: 0, textAlignVertical: 'top', ...Platform.select({ web: { outlineStyle: 'none' } as object, default: {} }) },
});
