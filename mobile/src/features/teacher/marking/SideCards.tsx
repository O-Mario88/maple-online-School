/** The cards around the work: what is set to follow it, how the reassessment compares, and how independently the learner works. */
import { StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Tap } from '@/components/ui';
import { ControlHeight, Maple, Space, TypeScale } from '@/constants/maple';
import { ui } from '@/features/learner/activity/page-style';
import { LinkButton, PageButton, PageCard } from '@/features/learner/activity/parts';
import { shortDayMonth } from '@/lib/format/dates';

import { cancelRule, changeOf, countOf, FOLLOW_UP_STATUS, type FollowUp, type ImprovementView, type IndependenceView, type LearnerWork, NO_EVIDENCE, recommendationOf, TEACHER_DECISIONS } from './marking-page';
import { Bar, DataTable, Inner, Pill } from './marking-parts';
import type { MarkingPageState } from './useMarkingPage';

function TextLink({ label, says, danger = false, onPress }: { label: string; says: string; danger?: boolean; onPress: () => void }) {
  return (
    <Tap onPress={onPress} label={says} role="button" style={styles.textLink}>
      <Text style={[ui.link, styles.underlined, danger && styles.danger]}>{label}</Text>
    </Tap>
  );
}

function FollowUpRow({ f, s }: { f: FollowUp; s: MarkingPageState }) {
  const rule = cancelRule(f.status);
  return (
    <Inner>
      <View style={[ui.row, styles.followUp]}>
        <Icon name="calendar" size={22} color={Maple.navy} />
        <View style={[ui.grow, styles.followUpText]}>
          <Text style={ui.strong}>{f.title}</Text>
          <Text style={ui.text}>{`${shortDayMonth(f.due)}  ·  ${FOLLOW_UP_STATUS[f.status]}`}</Text>
        </View>
        {rule.can ? (
          <View style={[ui.row, styles.links]}>
            <TextLink label="Reschedule" says={`Reschedule ${f.title}`} onPress={() => s.setDrawer({ kind: 'reschedule', followUp: f.id })} />
            <TextLink danger label="Cancel" says={`Cancel ${f.title}`} onPress={() => s.setDrawer({ kind: 'cancel', followUp: f.id })} />
          </View>
        ) : null}
      </View>
    </Inner>
  );
}

/** What the teacher has set to follow this work, with the way to set more. Shown once the work is assessed. */
export function FollowUpCard({ s, work }: { s: MarkingPageState; work: LearnerWork }) {
  if (!work.assessment?.released) return null;
  return (
    <PageCard title="Follow-up" icon="calendar" aside={<PageButton look="quiet" icon="plus" label="Schedule follow-up" onPress={() => s.setDrawer({ kind: 'schedule' })} />}>
      {work.followUps.length === 0 ? <Text style={ui.text}>Nothing is set to follow this work.</Text> : null}
      {work.followUps.map((f) => (
        <FollowUpRow key={f.id} f={f} s={s} />
      ))}
    </PageCard>
  );
}

const percent = (n: number) => `${n}%`;

/** The first assessment beside the reassessment, criterion by criterion, and what the teacher decides from it. */
export function ImprovementCard({ s, results, decision }: { s: MarkingPageState; results: ImprovementView; decision: string }) {
  const decide = s.actions.decide;
  return (
    <PageCard title="Improvement results" icon="barsUp">
      <DataTable
        says="The first assessment beside the follow-up, for each competency"
        columns={['Competency', 'Original', 'Follow-up', 'Change']}
        rows={results.rows.map((r) => [r.name, percent(r.original), percent(r.followUp), changeOf(r.original, r.followUp)])}
        total={['Overall', percent(results.overall.original), percent(results.overall.followUp), changeOf(results.overall.original, results.overall.followUp)]}
      />
      <View style={ui.stackTight}>
        {results.summary ? (
          <>
            <Text style={ui.strong}>Intervention summary</Text>
            <Text style={[ui.text, styles.ink]}>{results.summary}</Text>
          </>
        ) : null}
        <Text style={ui.quiet}>{results.conditions ?? 'The two assessments are compared only where their difficulty and the support given were alike.'}</Text>
      </View>
      {decision ? (
        <View style={ui.row}>
          <Text style={ui.strong}>Your decision</Text>
          <Pill label={decision} tone="good" />
        </View>
      ) : decide ? (
        <View style={ui.stack}>
          <Text style={ui.strong}>Your decision</Text>
          <View style={ui.wrap}>
            {TEACHER_DECISIONS.map((d, i) => (
              <PageButton key={d} look={i === 0 ? 'main' : 'quiet'} label={d} onPress={() => decide(d)} />
            ))}
          </View>
        </View>
      ) : null}
    </PageCard>
  );
}

/**
 * How independently the learner works, as counts of what was seen. Each measure stands on its own: Edwin's rule is
 * that there is no single independence percentage.
 */
export function IndependenceCard({ s, seen }: { s: MarkingPageState; seen: IndependenceView }) {
  const onCard = seen.measures.filter((m) => m.onCard);
  return (
    <PageCard title="Learning independence" icon="barsUp" aside={seen.level ? <Pill label={seen.level} tone="warning" /> : undefined}>
      <Inner flush>
        {onCard.map((m, i) => (
          <View key={m.label} style={[styles.measure, i > 0 && ui.line]} accessible accessibilityLabel={`${m.short}: ${countOf(m, seen.none)}`}>
            <Text style={[ui.text, styles.measureLabel]}>{m.label}</Text>
            {m.of > 0 ? (
              <>
                <Bar done={m.done} of={m.of} />
                <Text style={styles.measureCount}>{`${m.done}/${m.of}`}</Text>
              </>
            ) : (
              <Text style={[ui.text, styles.pending]}>{seen.none ?? NO_EVIDENCE}</Text>
            )}
          </View>
        ))}
        <View style={[styles.measure, ui.line]}>
          <Text style={[ui.text, styles.measureLabel]}>Retention</Text>
          <Text style={[ui.text, styles.pending]}>{seen.retention}</Text>
        </View>
      </Inner>
      <LinkButton label="View independence report" onPress={() => s.setDrawer({ kind: 'independence' })} />
    </PageCard>
  );
}

/**
 * What Maple recommends after the work, for the teacher to use or leave (Edwin, 24 December 2026: "create a card on
 * the right column below Learning Independence card for AI recommendation"). It sets nothing: it opens the follow-up
 * drawer with its resources ticked. Only the teacher sees it.
 */
export function RecommendationCard({ s, work }: { s: MarkingPageState; work: LearnerWork }) {
  const r = recommendationOf(work.plan, work.assessment, work.followUps);
  const waiting = work.assessment?.released ? 'Nothing is recommended for this work.' : 'Mark this work to see what is recommended next.';
  return (
    <PageCard title="AI recommendation" icon="sparkle" aside={r?.level ? <Pill label={r.level} tone="warning" /> : undefined}>
      {r ? (
        <>
          <View style={ui.stackTight}>
            <Text style={ui.strong}>{`Learning gap: ${r.gap}`}</Text>
            {r.difficulty ? <Text style={[ui.text, styles.ink]}>{r.difficulty}</Text> : null}
            {r.lost ? <Text style={ui.text}>{`Marks were lost on ${r.lost}.`}</Text> : null}
          </View>
          {r.intervention ? (
            <View style={ui.stackTight}>
              <Text style={ui.strong}>Recommended intervention</Text>
              <Text style={[ui.text, styles.ink]}>{r.intervention}</Text>
            </View>
          ) : null}
          {r.resources.length > 0 ? (
            <>
              <Inner flush>
                {r.resources.map((x, i) => (
                  <View key={x.id} style={[styles.recommended, i > 0 && ui.line]}>
                    <Text style={ui.strong}>{x.title}</Text>
                    <Text style={ui.text}>{[x.kind, x.minutes > 0 ? `${x.minutes} min` : '', x.why].filter(Boolean).join('  ·  ')}</Text>
                  </View>
                ))}
              </Inner>
              <PageButton block look="quiet" icon="calendar" label="Use in a follow-up" onPress={() => s.setDrawer({ kind: 'schedule', resources: r.resources.map((x) => x.id) })} />
            </>
          ) : (
            <Text style={ui.text}>Nothing more fits this gap: what does is already set, or the library has nothing on it yet.</Text>
          )}
          <Text style={ui.quiet}>Worked out from the marks and levels you gave. Nothing is set until you schedule it.</Text>
        </>
      ) : (
        <Text style={ui.text}>{waiting}</Text>
      )}
    </PageCard>
  );
}

const styles = StyleSheet.create({
  recommended: { gap: Space.xxs, paddingHorizontal: Space.sm, paddingVertical: Space.xs },
  followUp: { flexWrap: 'wrap', rowGap: Space.xs },
  followUpText: { minWidth: 160 },
  links: { gap: Space.lg },
  textLink: { minHeight: ControlHeight.compact, justifyContent: 'center' },
  underlined: { textDecorationLine: 'underline' },
  danger: { color: Maple.errorText },
  ink: { color: Maple.navy },
  measure: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, minHeight: ControlHeight.standard, paddingHorizontal: Space.sm, paddingVertical: Space.xs },
  measureLabel: { width: 132, color: Maple.navy },
  measureCount: { ...TypeScale.label, width: 36, textAlign: 'right', color: Maple.navy },
  pending: { flex: 1, fontStyle: 'italic', color: Maple.secondary },
});
