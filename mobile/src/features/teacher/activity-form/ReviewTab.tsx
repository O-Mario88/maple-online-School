/** Review & publish: what is in place, what still stops the activity from being published, and the two ways to finish. */
import { StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Maple, Space } from '@/constants/maple';
import { ui } from '@/features/learner/activity/page-style';
import { Done, LinkButton, PageButton } from '@/features/learner/activity/parts';
import { Problem } from '@/features/teacher/marking/marking-parts';

import { type Check, checklist, problemsOf, tabName } from './form-page';
import { FormCard } from './form-parts';
import { paperChecks, paperProblems } from './paper-page';
import type { FormState } from './useActivityForm';

function CheckLine({ c, onOpen }: { c: Check; onOpen: () => void }) {
  return (
    <View style={styles.line}>
      {c.state === 'done' ? <Done size={20} /> : <Icon name={c.state === 'todo' ? 'alert' : 'bulb'} size={20} color={c.state === 'todo' ? Maple.errorText : Maple.warningText} />}
      <View style={ui.grow}>
        <Text style={ui.strong}>{c.name}</Text>
        <Text style={ui.quiet}>{c.says}</Text>
      </View>
      {c.state === 'done' ? null : <LinkButton plain label="Open" says={`Open ${tabName(c.tab)} for ${c.name}`} onPress={onOpen} />}
    </View>
  );
}

export function ReviewTab({ s }: { s: FormState }) {
  const { paper } = s.source;
  const problems = paper ? paperProblems(s.draft, paper) : problemsOf(s.draft);
  const checks = paper ? paperChecks(s.draft, paper) : checklist(s.draft);
  const published = s.source.status === 'published';
  return (
    <FormCard title="Review & publish" icon="clipboardCheck" note={problems.length > 0 ? `${problems.length === 1 ? 'One thing is' : `${problems.length} things are`} missing before you can publish.` : published ? 'This activity is published.' : 'Everything needed is in place.'}>
      <View>
        {checks.map((c) => (
          <CheckLine key={c.name} c={c} onOpen={() => s.setTab(c.tab)} />
        ))}
      </View>
      <Problem says={s.problem} />
      {s.said ? (
        <Text style={styles.said} accessibilityLiveRegion="polite">
          {s.said}
        </Text>
      ) : null}
      <View style={[ui.wrap, styles.buttons]}>
        {paper ? null : <PageButton look="quiet" icon="save" label="Save as template" onPress={s.template} />}
        <PageButton label={published ? 'Publish changes' : 'Publish activity'} icon="send" disabled={problems.length > 0} onPress={s.publish} />
      </View>
    </FormCard>
  );
}

const styles = StyleSheet.create({
  line: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, minHeight: 56, paddingVertical: Space.xs, borderBottomWidth: 1, borderBottomColor: Maple.border },
  said: { ...ui.strong, color: Maple.successText },
  buttons: { justifyContent: 'flex-end', gap: Space.sm },
});
