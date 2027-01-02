/** What opens over the form: the learner's own page drawn from the draft, the follow-up's rules, and Maple's suggestions. */
import { useMemo, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TextInput, View } from 'react-native';

import { Modal } from '@/components/ui/Modal';
import { PageEdges } from '@/components/ui/PageEdges';
import { WindowArea } from '@/components/ui/WindowArea';
import { Maple, Space } from '@/constants/maple';
import type { ActivityActions } from '@/features/learner/activity/activity-page';
import { ActivityPage } from '@/features/learner/activity/ActivityPage';
import { ui } from '@/features/learner/activity/page-style';
import { PageButton } from '@/features/learner/activity/parts';
import { CheckRow, Drawer, Inner, Part, Problem, SelectBox } from '@/features/teacher/marking/marking-parts';
import { toast } from '@/lib/toast';

import { addPrompt, CATEGORIES, FOLLOW_UP_PURPOSES, FOLLOW_UP_RULES, type FollowUp, STEPS, type Suggestion, toggled } from './form-page';
import { previewOf } from './preview';
import type { FormState } from './useActivityForm';

const nothing = async () => undefined;

/** The learner's page itself, working, with nothing it does kept: handing Part 1 in opens Part 2, as it will for them. */
function Preview({ s }: { s: FormState }) {
  const { draft, source } = s;
  const [partOneIn, setPartOneIn] = useState(false);
  const view = useMemo(() => previewOf(draft, source.lists, source.art, partOneIn), [draft, source.lists, source.art, partOneIn]);
  const actions = useMemo<ActivityActions>(
    () => ({ save: nothing, handIn: async () => setPartOneIn(true), savePartTwo: nothing, handInPartTwo: nothing, reflect: nothing, post: nothing, attach: async () => toast('A learner adds a photo or a document here. Nothing is added in the preview.'), removeFile: nothing, openFile: null, reportProblem: null, reportResource: null, openedStudy: () => undefined, teacherHref: '' }),
    [],
  );
  return (
    <Modal visible animationType="fade" onRequestClose={() => s.setDrawer(null)}>
      <WindowArea>
        <PageEdges style={styles.preview} edges={['top', 'right', 'bottom', 'left']} accessibilityViewIsModal>
          <View style={styles.previewBar}>
            <Text style={[ui.strong, ui.grow]}>Preview as learner. Nothing you do here is kept.</Text>
            <PageButton look="quiet" icon="close" label="Close preview" onPress={() => s.setDrawer(null)} />
          </View>
          <ActivityPage view={view} actions={actions} startTab="activity" />
        </PageEdges>
      </WindowArea>
    </Modal>
  );
}

const RECEIVERS: readonly { readonly key: FollowUp['receivers']; readonly label: string; readonly detail: string }[] = [
  { key: 'manual', label: 'I choose the learners', detail: 'You pick them on the marking page.' },
  { key: 'performance', label: 'Learners whose marked work meets a rule', detail: 'Maple lists them for you to confirm.' },
  { key: 'recommended', label: 'Learners Maple recommends', detail: 'From all their assessed work on this topic, with the reason for each.' },
];

function RulesDrawer({ s }: { s: FormState }) {
  const { followUp } = s.draft;
  const set = s.changeFollowUp;
  const { followUpTasks } = s.source.lists;
  const task = followUpTasks.find((t) => t.key === followUp.task);
  return (
    <Drawer visible title="Follow-up rules" subtitle={task ? `${task.label} · ${task.meta}` : 'Choose the task first'} onClose={() => s.setDrawer(null)} footer={<PageButton label="Done" onPress={() => s.setDrawer(null)} />}>
      <Part title="The task">
        {followUpTasks.length > 0 ? <SelectBox showLabel label="Follow-up task" value={followUp.task} options={followUpTasks} onChange={(key) => set({ task: key })} /> : <Text style={ui.text}>You have no follow-up task on this topic yet.</Text>}
        <SelectBox showLabel label="Purpose" value={followUp.purpose} options={FOLLOW_UP_PURPOSES} onChange={(purpose) => set({ purpose })} />
        <SelectBox showLabel label="Category" value={followUp.category} options={CATEGORIES} onChange={(category) => set({ category })} />
      </Part>
      <Part title="Who receives it">
        <View accessibilityRole="radiogroup" accessibilityLabel="Who receives it">
          {RECEIVERS.map((r) => (
            <CheckRow key={r.key} radio label={r.label} detail={r.detail} checked={followUp.receivers === r.key} onChange={() => set({ receivers: r.key })} />
          ))}
        </View>
      </Part>
      {followUp.receivers === 'performance' ? (
        <Part title="Rules" note="A learner is listed when their marked work meets any of these.">
          <View style={ui.row}>
            <Text style={ui.text}>Scored below</Text>
            <TextInput value={followUp.below} onChangeText={(below) => set({ below })} accessibilityLabel="Scored below, percent" keyboardType="number-pad" maxLength={3} style={[ui.input, styles.percent]} />
            <Text style={ui.text}>%</Text>
          </View>
          <View>
            {FOLLOW_UP_RULES.map((r) => (
              <CheckRow key={r.key} label={r.label} detail={`Suggests: ${r.action}`} checked={followUp.rules.includes(r.key)} onChange={() => set({ rules: toggled(followUp.rules, r.key) })} />
            ))}
          </View>
        </Part>
      ) : null}
      <Part title="Afterwards">
        <CheckRow label="Check again later" detail="Adds a short retention check once the follow-up is done well." checked={followUp.retention} onChange={(retention) => set({ retention })} />
        <Text style={ui.quiet}>Once the work is marked, you see the names and how much work each learner already has. Nothing is sent until you confirm, and the first mark never changes.</Text>
      </Part>
    </Drawer>
  );
}

function SuggestionRow({ s, item }: { s: FormState; item: Suggestion }) {
  const [text, setText] = useState(item.text);
  const step = STEPS.find((x) => x.key === item.step);
  const use = () => {
    if (!step) return;
    s.changeGuidance({ steps: addPrompt(s.draft.guidance.steps, step.key, text) });
    s.setStep(step.key);
    s.settle(item.id);
  };
  return (
    <Inner>
      {step ? (
        <>
          <Text style={ui.quiet}>{step.label}</Text>
          <TextInput value={text} onChangeText={setText} accessibilityLabel={`Suggested prompt for ${step.label}`} maxLength={300} multiline style={ui.input} />
        </>
      ) : (
        <Text style={ui.strong}>{item.text}</Text>
      )}
      <Text style={ui.text}>{item.why}</Text>
      <View style={[ui.wrap, styles.buttons]}>
        <PageButton look="quiet" label="Dismiss" onPress={() => s.settle(item.id)} />
        {step ? <PageButton label="Use this prompt" disabled={!text.trim()} onPress={use} /> : null}
      </View>
    </Inner>
  );
}

function AssistantDrawer({ s }: { s: FormState }) {
  const a = s.assistant;
  if (!a) return null;
  const prompts = a.what === 'prompts';
  return (
    <Drawer visible title={prompts ? 'Suggested prompts' : 'Review of this activity'} subtitle="Suggestions only. You decide what is used." onClose={() => s.setDrawer(null)}>
      {a.waiting ? <ActivityIndicator color={Maple.blue} accessibilityLabel="Reading the activity" /> : null}
      <Problem says={a.problem} />
      {!a.waiting && !a.problem && a.items.length === 0 ? <Text style={ui.text}>Nothing more to suggest.</Text> : null}
      {a.items.map((item) => (
        <SuggestionRow key={item.id} s={s} item={item} />
      ))}
    </Drawer>
  );
}

export function FormDrawers({ s }: { s: FormState }) {
  if (s.drawer === 'preview') return <Preview s={s} />;
  if (s.drawer === 'rules') return <RulesDrawer s={s} />;
  if (s.drawer === 'assistant') return <AssistantDrawer s={s} />;
  return null;
}

const styles = StyleSheet.create({
  preview: { flex: 1, backgroundColor: Maple.canvas },
  previewBar: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, paddingHorizontal: Space.md, paddingVertical: Space.xs, backgroundColor: Maple.goldSoft },
  percent: { width: 72, textAlign: 'center' },
  buttons: { justifyContent: 'flex-end' },
});
