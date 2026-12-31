/** The narrow column: what goes with the open tab. It changes as the teacher writes. */
import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Tap } from '@/components/ui';
import { ControlHeight, Maple, MarkTile, Radii, Space } from '@/constants/maple';
import { ui } from '@/features/learner/activity/page-style';
import { LinkButton } from '@/features/learner/activity/parts';
import { duration } from '@/features/learner/exam/past-papers';
import { Bar, CheckRow, Pill, SelectBox } from '@/features/teacher/marking/marking-parts';
import type { IconName } from '@/lib/icons';

import { changeWords, DIFFICULTIES, FOLLOW_UP_PURPOSES, labelOf, partMarks, type Suggesting, thinkingOf, totalMarks, weights } from './form-page';
import { FormCard, Toggle } from './form-parts';
import { paperOf, type PaperPart, questionsSay } from './paper-page';
import type { FormState } from './useActivityForm';

function SideCard({ title, icon, aside, children }: { title: string; icon: IconName; aside?: ReactNode; children: ReactNode }) {
  return (
    <View style={ui.card}>
      <View style={ui.between}>
        <View style={[ui.titleRow, ui.grow]}>
          <Icon name={icon} size={26} color={Maple.navy} />
          <Text style={ui.title} accessibilityRole="header">
            {title}
          </Text>
        </View>
        {aside}
      </View>
      {children}
    </View>
  );
}

function PartTwoCard({ s }: { s: FormState }) {
  const { partTwo } = s.draft;
  const marks = partMarks(s.draft, 'two');
  return (
    <SideCard title="Part 2 · Changed conditions" icon="squarePen" aside={<Toggle label="Include Part 2" on={partTwo.on} onChange={(on) => s.changePartTwo({ on })} />}>
      {partTwo.on ? (
        <>
          <Text style={ui.text}>{changeWords(partTwo.change) || partTwo.intro || 'Write what changes on the Part 2 tab.'}</Text>
          <View style={[ui.row, ui.line, styles.lined]}>
            <Icon name="clock" size={22} color={Maple.navy} />
            <Text style={ui.text}>Unlock after Part 1 submission</Text>
          </View>
          <View style={ui.wrap}>
            <Pill label="Independent" tone="info" />
            <Pill label={`${marks} ${marks === 1 ? 'mark' : 'marks'}`} tone="good" />
          </View>
        </>
      ) : (
        <Text style={ui.text}>This activity has one part.</Text>
      )}
    </SideCard>
  );
}

function FollowUpCard({ s }: { s: FormState }) {
  const { followUp } = s.draft;
  const tasks = s.source.lists.followUpTasks;
  return (
    <SideCard title="Follow-up task" icon="target">
      {tasks.length > 0 ? <SelectBox label="Follow-up task" value={followUp.task} options={tasks} onChange={(task) => s.changeFollowUp({ task })} /> : <Text style={ui.text}>You have no follow-up task on this topic yet.</Text>}
      <CheckRow label="Mark as follow-up task" checked={followUp.on} onChange={(on) => s.changeFollowUp({ on })} />
      {followUp.on ? (
        <>
          <SelectBox showLabel label="Purpose" value={followUp.purpose} options={FOLLOW_UP_PURPOSES} onChange={(purpose) => s.changeFollowUp({ purpose })} />
          <LinkButton label="Edit follow-up rules" onPress={() => s.setDrawer('rules')} />
        </>
      ) : null}
    </SideCard>
  );
}

const ASKS: readonly { readonly what: Suggesting; readonly label: string; readonly icon: IconName }[] = [
  { what: 'prompts', label: 'Suggest prompts', icon: 'chat' },
  { what: 'review', label: 'Review activity', icon: 'layers' },
];

function AssistantCard({ s }: { s: FormState }) {
  return (
    <View style={[ui.card, styles.assistant]}>
      <View style={[ui.titleRow, styles.assistantHead]}>
        <Icon name="sparkle" size={26} color={MarkTile.purple.fg} />
        <Text style={ui.title} accessibilityRole="header">
          AI Teaching Assistant
        </Text>
      </View>
      <View style={styles.assistantBody}>
        {s.source.actions.suggest ? (
          ASKS.map((a) => (
            <Tap key={a.what} onPress={() => s.ask(a.what)} label={a.label} style={styles.ask} hoverStyle={styles.askHover}>
              <Icon name={a.icon} size={24} color={Maple.navy} />
              <Text style={[ui.strong, ui.grow]}>{a.label}</Text>
              <Icon name="chevronRight" size={20} color={Maple.navy} />
            </Tap>
          ))
        ) : (
          <Text style={ui.text}>No AI service is connected to Maple yet. The checks on Review & publish work without one.</Text>
        )}
      </View>
    </View>
  );
}

type Facts = readonly (readonly [IconName, string])[];

function SummaryCard({ s }: { s: FormState }) {
  const { draft, source } = s;
  const { lists } = source;
  const marks = totalMarks(draft);
  const facts: Facts = [
    ['clipboard', labelOf(lists.types, draft.type)],
    ['clock', draft.minutes ? `${draft.minutes} minutes` : ''],
    ['award', marks > 0 ? `${marks} marks` : ''],
    ['rise', labelOf(DIFFICULTIES, draft.difficulty)],
    ['target', draft.outcomes.length > 0 ? `${draft.outcomes.length} of ${lists.outcomes.length} outcomes of this topic` : ''],
    ['calendar', draft.settings.due ? `Due ${draft.settings.due}` : ''],
  ];
  return <GlanceCard facts={facts} />;
}

/** The same card for a past paper, whose length and marks are its own. */
function PaperCard({ s, part }: { s: FormState; part: PaperPart }) {
  const paper = paperOf(part);
  const facts: Facts = [
    ['clipboard', labelOf(s.source.lists.types, s.draft.type)],
    ['clock', paper ? duration(paper.minutes) : ''],
    ['award', paper ? `${paper.marks} marks` : ''],
    ['doc', paper ? questionsSay(paper) : ''],
  ];
  return <GlanceCard facts={facts} />;
}

function GlanceCard({ facts }: { facts: Facts }) {
  return (
    <SideCard title="At a glance" icon="info">
      {facts
        .filter(([, says]) => says)
        .map(([icon, says]) => (
          <View key={icon} style={ui.row}>
            <Icon name={icon} size={20} color={Maple.secondary} />
            <Text style={ui.text}>{says}</Text>
          </View>
        ))}
    </SideCard>
  );
}

function CoverageCard({ s }: { s: FormState }) {
  const { draft, source } = s;
  const chosen = source.lists.outcomes.filter((o) => draft.outcomes.includes(o.key));
  return (
    <SideCard title="Outcomes covered" icon="target">
      {chosen.length === 0 ? <Text style={ui.text}>Choose the learning outcomes on Details.</Text> : null}
      {chosen.map((o) => {
        const tasks = draft.tasks.filter((t) => t.outcome === o.key).length;
        const marked = draft.criteria.some((c) => c.outcome === o.key);
        return (
          <View key={o.key}>
            <Text style={ui.strong}>{o.label}</Text>
            <Text style={ui.quiet}>{`${tasks} ${tasks === 1 ? 'task' : 'tasks'} · ${marked ? 'has its own criterion' : 'no criterion of its own'}`}</Text>
          </View>
        );
      })}
    </SideCard>
  );
}

function ThinkingCard({ s }: { s: FormState }) {
  const kinds = thinkingOf(s.draft.tasks.map((t) => t.text));
  return (
    <SideCard title="Thinking asked for" icon="bulb">
      {kinds.length === 0 ? <Text style={ui.text}>Start each task with what learners do: calculate, compare, recommend.</Text> : null}
      {kinds.map((k) => (
        <View key={k.name} style={styles.bar}>
          <Text style={[ui.text, styles.barName]}>{k.name}</Text>
          <Bar done={k.count} of={s.draft.tasks.length} />
          <Text style={ui.strong}>{String(k.count)}</Text>
        </View>
      ))}
      {kinds.length > 0 ? <Text style={ui.quiet}>Read from the first word of each task.</Text> : null}
    </SideCard>
  );
}

function WeightCard({ s }: { s: FormState }) {
  const total = totalMarks(s.draft);
  return (
    <SideCard title="How the marks are shared" icon="chart">
      {total === 0 ? <Text style={ui.text}>Give the criteria marks to see their share.</Text> : null}
      {weights(s.draft).map((w) => (
        <View key={w.id} style={ui.stackTight}>
          <View style={ui.between}>
            <Text style={ui.text}>{w.name}</Text>
            <Text style={ui.strong}>{`${w.percent}%`}</Text>
          </View>
          <View style={ui.row}>
            <Bar done={w.marks} of={total} />
          </View>
        </View>
      ))}
    </SideCard>
  );
}

export function FormSide({ s }: { s: FormState }) {
  const assistant = <AssistantCard s={s} />;
  if (s.source.paper)
    return (
      <>
        <PaperCard s={s} part={s.source.paper} />
        {assistant}
      </>
    );
  if (s.tab === 'details')
    return (
      <>
        <SummaryCard s={s} />
        <CoverageCard s={s} />
        {assistant}
      </>
    );
  if (s.tab === 'scenario')
    return (
      <>
        <ThinkingCard s={s} />
        <CoverageCard s={s} />
        {assistant}
      </>
    );
  if (s.tab === 'assessment')
    return (
      <>
        <WeightCard s={s} />
        <CoverageCard s={s} />
        {assistant}
      </>
    );
  if (s.tab === 'settings' || s.tab === 'review')
    return (
      <>
        <SummaryCard s={s} />
        {assistant}
      </>
    );
  return (
    <>
      {s.tab === 'guidance' ? <PartTwoCard s={s} /> : <FormCard title="Why Part 2" icon="bulb" note="Part 2 shows whether a learner can adapt straight away. A follow-up task shows whether they can still do it later, on their own." />}
      <FollowUpCard s={s} />
      {assistant}
    </>
  );
}

const styles = StyleSheet.create({
  lined: { paddingTop: Space.sm },
  assistant: { padding: 0, gap: 0, overflow: 'hidden' },
  assistantHead: { paddingHorizontal: Space.md, paddingVertical: Space.sm, backgroundColor: MarkTile.purple.bg },
  assistantBody: { gap: Space.sm, padding: Space.md },
  ask: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, minHeight: ControlHeight.large, paddingHorizontal: Space.md, borderRadius: Radii.controlLarge, borderWidth: 1, borderColor: Maple.borderStrong },
  askHover: { backgroundColor: Maple.blueSoft },
  bar: { flexDirection: 'row', alignItems: 'center', gap: Space.sm },
  barName: { width: 92 },
});
