/**
 * Promotion readiness, at the end of a learner's Progress (Edwin, 1 January 2027): where the year stands against the
 * targets and what to work on; the school's decision once the Headteacher approves it; and, for a learner studying
 * alone, moving up or finishing what is left. Nothing here is a mark, and it never says that a learner will repeat.
 */
import { type Href, router } from 'expo-router';
import { type ReactNode, useState } from 'react';
import { type StyleProp, StyleSheet, Text, View, type ViewStyle } from 'react-native';

import { Icon } from '@/components/icon';
import { Tap } from '@/components/ui';
import { Maple, Space, TypeScale } from '@/constants/maple';
import { ui } from '@/features/learner/activity/page-style';
import { PageButton } from '@/features/learner/activity/parts';
import { levelLabel } from '@/features/learner/subjects/subject-library';
import type { components } from '@/lib/api/schema';
import { useLearnerPlan, useSaveLearnerPlan } from '@/lib/learner-plan/queries';
import { toast } from '@/lib/toast';
import { useWindowDimensions } from '@/lib/window-size';

import { AtNotice } from './AtNotice';
import { Panel, StatePill } from './parts';
import { averageWords, classesLine, decidedWords, decisionTone, decisionWords, finishTitle, type Kind, type Measure, measures, share, type Standing, standingWords, type Work, workWords } from './promotion';
import { useStanding } from './promotion-api';

type Mine = components['schemas']['LearnerPlanMine'];
/** From here the figures and what to work on stand side by side. */
const TWO_COLUMNS = 960;
const PLAN_MAX = 20;
const TEXT_MAX = 200;
const OWN_PROGRESSION = 'This is Maple’s own progression. It is not a school promotion or a national certificate.';

const NOW = { true: Maple.successText, false: Maple.warningText, null: Maple.secondary } as const;
const MET = { true: 'met', false: 'not met yet', null: 'not known yet' } as const;

/** So far, now and the target. Colour is never the only sign: a screen reader hears whether each is met. */
export function MeasureTable({ rows }: { rows: readonly Measure[] }) {
  return (
    <View>
      <View style={[st.tr, st.th]}>
        <Text style={[ui.label, st.what]}>So far</Text>
        <Text style={[ui.label, st.figure]}>Now</Text>
        <Text style={[ui.label, st.figure]}>Target</Text>
      </View>
      {rows.map((m) => (
        <View key={m.label} style={[st.tr, st.line]} accessible accessibilityLabel={`${m.label}: ${m.now}, target ${m.target}, ${MET[`${m.met}`]}`}>
          <Text style={[ui.text, st.what]}>{m.label}</Text>
          <Text style={[ui.strong, st.figure, { color: NOW[`${m.met}`] }]}>{m.now}</Text>
          <Text style={[ui.text, st.figure, st.target]}>{m.target}</Text>
        </View>
      ))}
    </View>
  );
}

export function Fact({ label, value }: { label: string; value: string }) {
  return (
    <View style={[st.fact, st.line]}>
      <Text style={[ui.text, ui.grow]}>{label}</Text>
      <Text style={[ui.strong, st.value]}>{value}</Text>
    </View>
  );
}

function WorkRows({ work }: { work: readonly Work[] }) {
  return (
    <View>
      {work.map((w) => {
        const { title, body } = workWords(w);
        return (
          <Tap key={w.id} role="link" label={`${title}. ${body}`} onPress={() => router.push(w.link as Href)} style={[st.work, st.above]}>
            <View style={ui.grow}>
              <Text style={ui.strong}>{title}</Text>
              <Text style={ui.quiet}>{body}</Text>
            </View>
            <Icon name="chevronRight" size={18} color={Maple.secondary} />
          </Tap>
        );
      })}
    </View>
  );
}

/** The plan with this work in it: what is there already stays as it is, and nothing is added twice. Null when it is full. */
export function withWork(mine: Mine, work: readonly Work[]): Mine | null {
  const fresh = work
    .filter((w) => !mine.focus.some((f) => f.id === w.id))
    .map((w) => ({ id: w.id, text: [workWords(w).title, w.title].join(': ').slice(0, TEXT_MAX), done: false, href: w.link }));
  if (mine.focus.length + fresh.length > PLAN_MAX) return null;
  return { ...mine, focus: [...mine.focus, ...fresh] };
}

interface CardProps {
  readonly standing: Standing;
  /** Puts the work in My Plan; null where the plan isn't open to the learner. */
  readonly addToPlan: ((work: readonly Work[]) => boolean) | null;
}

export function ReadinessView({ standing: s, addToPlan }: CardProps) {
  const wide = useWindowDimensions().width >= TWO_COLUMNS;
  const [added, setAdded] = useState(false);
  const add = () => {
    if (!addToPlan) return;
    const fits = addToPlan(s.work);
    setAdded(fits);
    toast(fits ? 'Added to My Plan.' : 'My Plan is full. Remove something from it first.');
  };
  if (s.progression?.current) return <Alone s={s} progression={s.progression} addToPlan={addToPlan} />;
  const decision = s.decision;
  const says = standingWords(s);
  const aside = (
    <>
      {decision ? null : (
        <Panel title={says.title} tint>
          <Text style={ui.text}>{says.body}</Text>
        </Panel>
      )}
      {s.work.length ? (
        <View style={ui.stack}>
          <Text style={ui.strong} accessibilityRole="header">
            What to work on
          </Text>
          <WorkRows work={s.work} />
          {added ? <PageButton label="Open My Plan" look="quiet" block onPress={() => router.push('/learn/plan')} /> : addToPlan ? <PageButton label="Add these to My Plan" block onPress={add} /> : null}
        </View>
      ) : null}
    </>
  );
  return (
    <Shell title="Promotion readiness" line={decision ? `${levelLabel(decision.from)}, ${decision.year}` : classesLine(s)}>
      {decision ? (
        <View style={ui.stack}>
          <StatePill label={decidedWords(decision.decided as Kind, decision.from)} tone={decisionTone(decision.decided as Kind)} />
          <Text style={ui.text}>{decisionWords(decision)}</Text>
          {decision.reason ? (
            <Panel title="From the class teacher">
              <Text style={ui.text}>{decision.reason}</Text>
            </Panel>
          ) : null}
        </View>
      ) : null}
      <View style={wide ? st.columns : ui.stack}>
        <View style={wide && ui.grow}>
          <MeasureTable rows={measures(s)} />
        </View>
        <View style={[ui.stack, wide && ui.grow]}>{aside}</View>
      </View>
    </Shell>
  );
}

interface AloneProps {
  readonly s: Standing;
  readonly progression: NonNullable<Standing['progression']>;
  readonly addToPlan: CardProps['addToPlan'];
}

function Alone({ s, progression: p, addToPlan }: AloneProps) {
  const from = levelLabel(p.from);
  const to = levelLabel(p.to);
  if (p.moved) {
    return (
      <Shell pill={<StatePill label={`Ready for ${to}`} tone="good" />} title={`You have moved up to ${to}`}>
        <Text style={ui.text}>{`${p.met_all && p.outcomes.of ? `You met every target for ${from}.` : `Your average reached the target for ${from}.`} Your ${from} work stays in your records.`}</Text>
        <View>
          <Fact label="Year’s average" value={averageWords(p.average)} />
          <Fact label="Learning outcomes met" value={p.outcomes.of ? share(p.outcomes) : 'Not assessed'} />
        </View>
        <PageButton label={`Start ${to}`} block onPress={() => router.push('/learn/subjects')} />
        <Text style={ui.quiet}>{OWN_PROGRESSION}</Text>
      </Shell>
    );
  }
  const open = () => {
    addToPlan?.(s.work);
    router.push('/learn/plan');
  };
  const why = p.average === null ? 'Some of the year’s work has no mark yet, and that is never counted as zero.' : `Your average is ${averageWords(p.average)}. Moving up needs ${s.targets.average}%.`;
  return (
    <Shell pill={<StatePill label={`${from}, a little longer`} tone="warning" />} title={finishTitle(s.work.length)}>
      <Text style={ui.text}>{s.work.length ? `${why} These are the areas that will lift it most.` : why}</Text>
      <WorkRows work={s.work} />
      <PageButton label="Open my catch-up plan" block onPress={open} />
      <Text style={ui.quiet}>You can be checked again as soon as these are done.</Text>
    </Shell>
  );
}

export function Shell({ title, line, pill, style, testID, children }: { title: string; line?: string; pill?: ReactNode; style?: StyleProp<ViewStyle>; testID?: string; children: ReactNode }) {
  return (
    <View style={[ui.card, ui.cardWide, style]} testID={testID}>
      {pill}
      <View style={ui.stackTight}>
        <Text style={st.title} accessibilityRole="header">
          {title}
        </Text>
        {line ? <Text style={ui.quiet}>{line}</Text> : null}
      </View>
      {children}
    </View>
  );
}

/** The signed-in learner's own. A learner with no class yet has nothing to be ready for, so there is no card. */
export function ReadinessCard() {
  const standing = useStanding();
  const plan = useLearnerPlan();
  const save = useSaveLearnerPlan();
  if (standing.isError) {
    return (
      <Shell title="Promotion readiness">
        <Text style={ui.text}>{standing.error.message}</Text>
        <View style={st.again}>
          <PageButton label="Try again" look="quiet" onPress={() => void standing.refetch()} />
        </View>
      </Shell>
    );
  }
  if (!standing.data) return null;
  const mine = plan.data?.mine;
  const add = (work: readonly Work[]) => {
    const next = mine ? withWork(mine, work) : null;
    if (next) save(next);
    return next !== null;
  };
  return (
    <AtNotice>
      <ReadinessView standing={standing.data} addToPlan={mine ? add : null} />
    </AtNotice>
  );
}

const st = StyleSheet.create({
  title: { ...TypeScale.sectionTitle, color: Maple.navy },
  tr: { flexDirection: 'row', alignItems: 'center', gap: Space.xs, paddingHorizontal: Space.sm, minHeight: 44, paddingVertical: Space.xs },
  th: { borderRadius: 8, backgroundColor: Maple.blueSelected },
  line: { borderBottomWidth: 1, borderBottomColor: Maple.border },
  above: { borderTopWidth: 1, borderTopColor: Maple.border },
  what: { flex: 2, minWidth: 0 },
  figure: { flex: 1, minWidth: 0, textAlign: 'right' },
  target: { color: Maple.secondary },
  fact: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, minHeight: 48, paddingVertical: Space.xs },
  value: { flexShrink: 1, textAlign: 'right' },
  work: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, minHeight: 56, paddingVertical: Space.sm },
  columns: { flexDirection: 'row', gap: Space.xl },
  again: { alignSelf: 'flex-start' },
});
