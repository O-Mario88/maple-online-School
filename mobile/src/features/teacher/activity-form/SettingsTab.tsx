/** The Assignment settings tab: why the activity is set, who gets it and when, and what may follow it. */
import { Text, View } from 'react-native';

import { ui } from '@/features/learner/activity/page-style';
import { LinkButton, TextBox } from '@/features/learner/activity/parts';
import { SelectBox } from '@/features/teacher/marking/marking-parts';

import { labelOf, PURPOSES, type Settings, toggled } from './form-page';
import { FormCard, Half, Pair, Segments, TickGrid, Toggle } from './form-parts';
import type { FormState } from './useActivityForm';

const TO: readonly { readonly key: Settings['to']; readonly label: string }[] = [
  { key: 'class', label: 'Whole class' },
  { key: 'squads', label: 'Study Squads' },
  { key: 'learners', label: 'Chosen learners' },
];
const DISCUSSION: readonly { readonly key: Settings['discussion']; readonly label: string }[] = [
  { key: 'after_hand_in', label: 'After handing in' },
  { key: 'open', label: 'While they work' },
  { key: 'closed', label: 'Not for this activity' },
];

export function SettingsTab({ s, phone }: { s: FormState; phone: boolean }) {
  const { settings, followUp } = s.draft;
  const { lists } = s.source;
  const set = s.changeSettings;
  const choices = settings.to === 'squads' ? lists.squads : lists.learners;
  return (
    <>
      <FormCard title="Assign to" icon="people">
        <Segments label="Assign to" value={settings.to} options={TO} wrap={phone} onChange={(to) => set({ to, chosen: [] })} />
        {settings.to === 'class' ? (
          <Text style={ui.text}>{`Everyone in ${labelOf(lists.classes, s.draft.classId) || 'the class'}: ${lists.learners.length} learners.`}</Text>
        ) : (
          <TickGrid label={settings.to === 'squads' ? 'Squads' : 'Learners'} options={choices} chosen={settings.chosen} onToggle={(key) => set({ chosen: toggled(settings.chosen, key) })} />
        )}
      </FormCard>
      <FormCard title="Dates and purpose" icon="calendar">
        <Pair>
          <Half>
            <TextBox label="Opens" value={settings.opens} placeholder="DD/MM/YYYY" maxLength={10} onChangeText={(opens) => set({ opens })} />
          </Half>
          <Half>
            <TextBox label="Due" value={settings.due} placeholder="DD/MM/YYYY" maxLength={10} onChangeText={(due) => set({ due })} />
          </Half>
        </Pair>
        <Pair>
          <Half>
            <SelectBox showLabel label="Purpose" value={settings.purpose} options={PURPOSES} onChange={(purpose) => set({ purpose })} />
          </Half>
          <Half>
            <SelectBox showLabel label="Squads may discuss it" value={settings.discussion} options={DISCUSSION} onChange={(discussion) => set({ discussion })} />
          </Half>
        </Pair>
      </FormCard>
      <FormCard title="Follow-up" icon="target" aside={<Toggle label="Use a follow-up task" on={followUp.on} onChange={(on) => s.changeFollowUp({ on })} />} note="A new problem on the same outcomes, for learners whose marked work shows they need it.">
        {followUp.on ? (
          <View>
            <Text style={ui.strong}>{labelOf(lists.followUpTasks, followUp.task) || 'No task chosen'}</Text>
            <LinkButton label="Edit follow-up rules" onPress={() => s.setDrawer('rules')} />
          </View>
        ) : null}
      </FormCard>
    </>
  );
}
