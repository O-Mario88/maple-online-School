/**
 * Schedule follow-up: the learning gap, the kinds of follow-up, the resources, the dates, what will show improvement,
 * and who is told. The teacher may keep it as a draft, read it as the learner will, and then schedule it.
 */
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Tap } from '@/components/ui';
import { ControlHeight, Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { ui } from '@/features/learner/activity/page-style';
import { PageButton, TextBox } from '@/features/learner/activity/parts';
import { parseDay, shortDayMonth, typedDay } from '@/lib/format/dates';

import { FOLLOW_UP_KINDS, FOLLOW_UP_NOTICES, type FollowUpInput, type FollowUpPlanView, type LearnerWork, percentOf, planDaysProblem, REASSESSMENT_KIND, totalOf, workloadOf } from './marking-page';
import { CheckRow, DataTable, Drawer, Facts, Inner, Part, SelectBox } from './marking-parts';
import type { MarkingPageState } from './useMarkingPage';

const PRIORITIES = [
  { key: 'Normal', label: 'Normal' },
  { key: 'High', label: 'High' },
] as const;
const MESSAGE_LIMIT = 600;
const CRITERION_LIMIT = 160;
const MAX_CRITERIA = 8;

type DateKey = 'start' | 'deadline' | 'reassessment' | 'retention';
const DATES: readonly { readonly key: DateKey; readonly label: string }[] = [
  { key: 'start', label: 'Start date' },
  { key: 'deadline', label: 'Completion deadline' },
  { key: 'reassessment', label: 'Reassessment date' },
  { key: 'retention', label: 'Retention review' },
];

/** What the drawer opens with: a draft the teacher kept, or the plan proposed for this learner's gap. */
function startOf(plan: FollowUpPlanView, kept: FollowUpInput | null | undefined): FollowUpInput {
  if (kept) return kept;
  return {
    intervention: plan.gap.intervention,
    kinds: [...new Set(plan.resources.map((r) => r.kind))],
    priority: 'Normal',
    resources: plan.resources.map((r) => r.id),
    ...plan.schedule,
    compulsory: true,
    criteria: plan.criteria,
    toLearner: plan.toLearner,
    toParent: plan.toParent,
    notify: FOLLOW_UP_NOTICES.filter((n) => n.on).map((n) => n.key),
  };
}

/** The same with the recommended resources ticked, beside what a draft already had, and their kinds with them. */
function withPicked(start: FollowUpInput, drafted: boolean, plan: FollowUpPlanView, pick: readonly string[] | undefined): FollowUpInput {
  if (!pick) return start;
  const resources = [...new Set([...(drafted ? start.resources : []), ...pick])];
  const kinds = plan.resources.filter((r) => resources.includes(r.id)).map((r) => r.kind);
  // A reassessment day belongs to a reassessment, so without one the proposed day goes.
  const reassessment = kinds.includes(REASSESSMENT_KIND) ? start.reassessment : '';
  return { ...start, resources, reassessment, kinds: [...new Set([...(drafted ? start.kinds : []), ...kinds])] };
}

/** A day as the DD/MM/YYYY a person types; empty where no day is given. */
const typedOf = (day: string): string => (day ? typedDay(day) : '');

const toggled = (list: readonly string[], item: string): readonly string[] => (list.includes(item) ? list.filter((i) => i !== item) : [...list, item]);

function KindChips({ chosen, onToggle }: { chosen: readonly string[]; onToggle: (kind: string) => void }) {
  return (
    <View style={ui.wrap}>
      {FOLLOW_UP_KINDS.map((k) => {
        const on = chosen.includes(k.kind);
        return (
          <Tap key={k.kind} role="checkbox" checked={on} label={`${k.kind}: ${k.purpose}`} onPress={() => onToggle(k.kind)} style={[styles.chip, on && styles.chipOn]} hoverStyle={on ? undefined : styles.chipHover}>
            <Text style={[styles.chipText, on && styles.chipTextOn]}>{k.kind}</Text>
          </Tap>
        );
      })}
    </View>
  );
}

interface ScheduleDrawerProps {
  readonly s: MarkingPageState;
  readonly work: LearnerWork;
  readonly plan: FollowUpPlanView;
  readonly pick?: readonly string[];
}

export function ScheduleDrawer({ s, work, plan, pick }: ScheduleDrawerProps) {
  const kept = s.plan ?? plan.kept;
  const [draft, setDraft] = useState<FollowUpInput>(() => withPicked(startOf(plan, kept), Boolean(kept), plan, pick));
  const [typed, setTyped] = useState<Readonly<Record<DateKey, string>>>(() => ({ start: typedOf(draft.start), deadline: typedOf(draft.deadline), reassessment: typedOf(draft.reassessment), retention: typedOf(draft.retention) }));
  const [previewing, setPreviewing] = useState(false);
  const set = (change: Partial<FollowUpInput>) => setDraft((d) => ({ ...d, ...change }));
  const first = work.row.name.split(' ')[0];
  const a = work.assessment;
  const percent = a ? percentOf(totalOf(a.criteria.map((c) => c.marks)), a.criteria.reduce((sum, c) => sum + c.max, 0)) : null;
  const chosen = plan.resources.filter((r) => draft.resources.includes(r.id));
  // A day left empty is a day not given; one that is typed must read as a day.
  const days = DATES.filter((d) => typed[d.key].trim() !== '').map((d) => ({ ...d, read: parseDay(typed[d.key]) }));
  const wrongDay = days.find((d) => 'error' in d.read);
  const daysProblem = planDaysProblem(draft, chosen.some((r) => r.kind === REASSESSMENT_KIND));
  // What is still missing, asked for in the order of the form.
  const missing = () => {
    if (chosen.length === 0) return 'Choose at least one resource.';
    if (wrongDay && 'error' in wrongDay.read) return `${wrongDay.label}: ${wrongDay.read.error}`;
    if (daysProblem) return daysProblem;
    if (draft.criteria.every((c) => c.trim() === '')) return 'Give at least one success criterion.';
    return draft.toLearner.trim() === '' ? 'Write the message to the learner.' : '';
  };
  const problem = missing();
  const setDay = (key: DateKey, text: string) => {
    setTyped((t) => ({ ...t, [key]: text }));
    const read = parseDay(text);
    if (text.trim() === '') set({ [key]: '' });
    else if ('day' in read) set({ [key]: read.day });
  };
  const close = () => s.setDrawer(null);
  const keep = async () => {
    // On real data the draft is kept with the work, so it is there on any device; it reaches nobody.
    if (s.actions.saveDraft) await s.actions.saveDraft(draft);
    s.setPlan(draft);
    close();
  };
  const schedule = async () => {
    await s.actions.schedule({ ...draft, toLearner: draft.toLearner.trim(), toParent: draft.toParent.trim(), criteria: draft.criteria.map((c) => c.trim()).filter(Boolean) });
    s.setPlan(null);
    close();
  };
  const footer = previewing ? (
    <>
      <PageButton look="quiet" label="Back" onPress={() => setPreviewing(false)} />
      <PageButton label="Schedule Follow-up" disabled={problem !== ''} onPress={schedule} />
    </>
  ) : (
    <>
      <PageButton look="quiet" label="Cancel" onPress={close} />
      <PageButton look="quiet" label="Save Draft" onPress={keep} />
      <PageButton look="quiet" label="Preview Follow-up" disabled={problem !== ''} onPress={() => setPreviewing(true)} />
      <PageButton label="Schedule Follow-up" disabled={problem !== ''} onPress={schedule} />
    </>
  );
  if (previewing) {
    return (
      <Drawer visible title="Preview follow-up" subtitle={`As ${first} will receive it`} onClose={close} footer={footer}>
        <Part title="Message from your teacher">
          <Inner>
            <Text style={[ui.text, styles.ink]}>{draft.toLearner.trim()}</Text>
          </Inner>
        </Part>
        <Part title="What to do" note={`${draft.compulsory ? 'Compulsory' : 'Optional'}  ·  ${workloadOf(chosen)} minutes of study and practice`}>
          <DataTable says="Each activity of the follow-up and when it is due" columns={['Activity', 'Kind', 'Due']} flex={[3, 2, 1]} rows={chosen.map((r) => [r.title, r.kind, shortDayMonth(r.kind === REASSESSMENT_KIND ? draft.reassessment : draft.deadline)])} />
        </Part>
        <Part title="You will have improved when you can">
          <Inner>
            {draft.criteria.filter((c) => c.trim()).map((c) => (
              <Text key={c} style={[ui.text, styles.ink]}>{`•  ${c}`}</Text>
            ))}
          </Inner>
        </Part>
        {draft.notify.includes('parent') && draft.toParent.trim() ? (
          <Part title="Guidance to the parent or guardian">
            <Inner>
              <Text style={[ui.text, styles.ink]}>{draft.toParent.trim()}</Text>
            </Inner>
          </Part>
        ) : null}
      </Drawer>
    );
  }
  return (
    <Drawer visible title="Schedule follow-up" subtitle={`${work.row.name} — ${s.view.title}`} onClose={close} footer={footer}>
      <Part title="A. Learning gap">
        <Facts
          items={[
            ['Learner', work.row.name],
            ['Subject', s.view.subject],
            ['Topic', s.view.topic],
            ['Subtopic', plan.gap.subtopic],
            ['Current performance', percent === null ? '–' : `${percent}%`],
            ['Competency status', plan.gap.competency],
            ['Identified difficulty', plan.gap.difficulty],
          ]}
        />
        <TextBox label="Recommended intervention" value={draft.intervention} onChangeText={(intervention) => set({ intervention })} maxLength={CRITERION_LIMIT} />
      </Part>
      <Part title="B. Follow-up type" note="Choose one or more.">
        <KindChips chosen={draft.kinds} onToggle={(kind) => set({ kinds: toggled(draft.kinds, kind) })} />
      </Part>
      <Part title="C. Recommended resources" note={plan.kept ? 'These fit this learning gap. Tick the ones to set.' : 'Ranked for this learning gap. Untick any you do not want to set.'}>
        <Inner flush>
          {plan.resources.map((r, i) => (
            <View key={r.id} style={[styles.resource, i > 0 && ui.line]}>
              <CheckRow label={r.title} detail={`${r.kind}  ·  ${r.minutes} min  ·  ${r.why}`} checked={draft.resources.includes(r.id)} onChange={() => set({ resources: toggled(draft.resources, r.id) })} />
            </View>
          ))}
        </Inner>
      </Part>
      <Part title="D. Schedule">
        <View style={styles.dates}>
          {DATES.map((d) => (
            <View key={d.key} style={styles.date}>
              <TextBox label={d.label} value={typed[d.key]} onChangeText={(text) => setDay(d.key, text)} placeholder="DD/MM/YYYY" keyboardType="numbers-and-punctuation" />
            </View>
          ))}
        </View>
        <View style={styles.dates}>
          <View style={styles.date}>
            <SelectBox showLabel label="Priority" value={draft.priority} options={PRIORITIES} onChange={(priority) => set({ priority })} />
          </View>
          <View style={[styles.date, ui.stackTight]}>
            <Text style={ui.label}>Requirement</Text>
            <CheckRow label="Compulsory" checked={draft.compulsory} onChange={(compulsory) => set({ compulsory })} />
          </View>
        </View>
        <Facts items={[['Estimated workload', `${workloadOf(chosen)} minutes of study and practice`], ['Assessment mode', 'Independent']]} />
      </Part>
      <Part title="E. Success criteria" note="What would show the learner has improved.">
        {draft.criteria.map((c, i) => (
          <View key={i} style={styles.criterion}>
            <View style={ui.grow}>
              <TextBox label={`Success criterion ${i + 1}`} hideLabel value={c} onChangeText={(text) => set({ criteria: draft.criteria.map((old, at) => (at === i ? text : old)) })} maxLength={CRITERION_LIMIT} />
            </View>
            <PageButton look="quiet" label="Remove" says={`Remove success criterion ${i + 1}`} onPress={() => set({ criteria: draft.criteria.filter((_, at) => at !== i) })} />
          </View>
        ))}
        {draft.criteria.length < MAX_CRITERIA ? <PageButton look="quiet" icon="plus" label="Add criterion" onPress={() => set({ criteria: [...draft.criteria, ''] })} /> : null}
      </Part>
      <Part title="F. Instructions">
        <TextBox label="Message to learner" tall value={draft.toLearner} onChangeText={(toLearner) => set({ toLearner })} maxLength={MESSAGE_LIMIT} />
        <TextBox label="Guidance to parent" tall value={draft.toParent} onChangeText={(toParent) => set({ toParent })} maxLength={MESSAGE_LIMIT} />
        <View style={ui.stackTight}>
          <Text style={ui.label}>Notifications</Text>
          {FOLLOW_UP_NOTICES.map((n) => (
            <CheckRow key={n.key} label={n.label} checked={draft.notify.includes(n.key)} onChange={() => set({ notify: toggled(draft.notify, n.key) })} />
          ))}
        </View>
        {problem ? <Text style={ui.error}>{problem}</Text> : null}
      </Part>
    </Drawer>
  );
}

const styles = StyleSheet.create({
  chip: { minHeight: ControlHeight.compact, justifyContent: 'center', paddingHorizontal: Space.sm, borderRadius: Radii.pill, borderWidth: 1, borderColor: Maple.borderStrong, backgroundColor: Maple.surface },
  chipOn: { borderColor: Maple.blue, backgroundColor: Maple.blue },
  chipHover: { backgroundColor: Maple.blueSoft },
  chipText: { ...TypeScale.meta, fontWeight: '600', color: Maple.navy },
  chipTextOn: { color: Maple.white },
  resource: { paddingHorizontal: Space.sm, paddingVertical: Space.xxs },
  dates: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.sm },
  date: { flexGrow: 1, flexBasis: 200 },
  criterion: { flexDirection: 'row', alignItems: 'center', gap: Space.sm },
  ink: { color: Maple.navy },
});
