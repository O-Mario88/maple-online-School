/** A child's promotion on their parent's Academics page: where the year stands, then the Headteacher's decision. */
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { ui } from '@/features/learner/activity/page-style';
import { PageButton, TextBox } from '@/features/learner/activity/parts';
import { levelLabel } from '@/features/learner/subjects/subject-library';
import { Drawer, Problem } from '@/features/teacher/marking/marking-parts';
import { dayMonthYear } from '@/lib/format/dates';
import { toast } from '@/lib/toast';

import { AtNotice } from './AtNotice';
import { Panel, StatePill } from './parts';
import { averageLine, classesLine, type Decision, decidedWords, decisionTone, decisionWords, type Kind, measures, ofWords, type Standing, standingWords, subjectsMet, supportSubjects, workWords } from './promotion';
import { useAskReview, useStanding } from './promotion-api';
import { Fact, MeasureTable, Shell } from './ReadinessCard';

const REASON_MAX = 1000;

interface CardProps {
  readonly name: string;
  readonly standing: Standing;
  readonly ask: (reason: string) => Promise<void>;
}

export function ChildPromotion({ name, standing: s, ask }: CardProps) {
  const [helping, setHelping] = useState(false);
  const [asking, setAsking] = useState(false);
  const child = name.trim().split(/\s+/)[0] || name;
  const d = s.decision;
  const moved = s.progression?.current ? s.progression : null;
  // Once the new class has begun the figures are its own, and no longer those the school decided on.
  const sameYear = d?.from === s.level;
  const says = standingWords(s, child);
  const supported = d?.decided === 'promote_support' ? supportSubjects(s).join(', ') : '';
  return (
    <Shell testID="child-promotion" style={st.card} title={`${child}’s promotion`} line={d ? `${levelLabel(d.from)}, ${d.year}` : classesLine(s)}>
      {d ? (
        <>
          <StatePill label={decidedWords(d.decided as Kind, d.from)} tone={decisionTone(d.decided as Kind)} />
          <Text style={ui.text}>{decisionWords(d, child)}</Text>
          <View>
            {sameYear ? <Fact label="Year’s average" value={averageLine(s)} /> : null}
            {sameYear && s.compulsory.length ? <Fact label="Compulsory subjects" value={ofWords(subjectsMet(s, s.targets))} /> : null}
            {supported ? <Fact label="Support planned" value={supported} /> : null}
          </View>
          {d.reason ? (
            <Panel title="From the class teacher">
              <Text style={ui.text}>{d.reason}</Text>
            </Panel>
          ) : null}
        </>
      ) : (
        <>
          {moved ? <StatePill label={moved.moved ? `Moved up to ${levelLabel(moved.to)}` : `${levelLabel(moved.from)}, a little longer`} tone={moved.moved ? 'good' : 'warning'} /> : null}
          <MeasureTable rows={measures(s)} />
          <Panel title={says.title} tint>
            <Text style={ui.text}>{says.body}</Text>
          </Panel>
        </>
      )}
      {s.work.length ? <PageButton label={helping ? 'Hide how to help at home' : 'See how to help at home'} block onPress={() => setHelping((on) => !on)} /> : null}
      {helping ? (
        <Panel title={`What ${child} can work on`}>
          <Text style={ui.quiet}>{`Agree a quiet time for one of these, then ask ${child} to explain it to you.`}</Text>
          {s.work.map((w) => (
            <Text key={w.id} style={ui.text}>{`${workWords(w).title}. ${workWords(w).body}`}</Text>
          ))}
        </Panel>
      ) : null}
      {d ? <Review d={d} onAsk={() => setAsking(true)} /> : null}
      {asking ? <AskBox child={child} ask={ask} onClose={() => setAsking(false)} /> : null}
    </Shell>
  );
}

/** Asking the school to look again, until the day it can be asked; then what was asked and what the school said. */
function Review({ d, onAsk }: { d: Decision; onAsk: () => void }) {
  const r = d.request;
  if (r) {
    return (
      <Panel title={`You asked for a review on ${dayMonthYear(r.asked_at)}`}>
        <Text style={ui.text}>{r.reason}</Text>
        <Text style={ui.text}>{r.answered_at ? `The school’s answer, ${dayMonthYear(r.answered_at)}: ${r.answer}` : 'The school’s answer will be here.'}</Text>
      </Panel>
    );
  }
  if (!d.can_ask) return null;
  return (
    <>
      <PageButton label="Ask the school to review this" look="quiet" block onPress={onAsk} />
      <Text style={ui.quiet}>{`You can ask for a review until ${dayMonthYear(d.ask_until)}. The school replies here.`}</Text>
    </>
  );
}

function AskBox({ child, ask, onClose }: { child: string; ask: (reason: string) => Promise<void>; onClose: () => void }) {
  const [reason, setReason] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const send = async () => {
    try {
      await ask(reason.trim());
      toast('Sent to the school.');
      onClose();
    } catch (e) {
      setProblem(e instanceof Error ? e.message : 'Not sent. Try again.');
    }
  };
  return (
    <Drawer visible title="Ask the school to review this" onClose={onClose} footer={<PageButton label="Send to the school" disabled={!reason.trim()} onPress={send} />}>
      <TextBox label={`What should the school look at again for ${child}?`} tall maxLength={REASON_MAX} value={reason} onChangeText={setReason} />
      <Problem says={problem} />
    </Drawer>
  );
}

export function ChildPromotionCard({ child }: { child: { readonly learnerId: number; readonly name: string } }) {
  const standing = useStanding(child.learnerId);
  const ask = useAskReview(child.learnerId);
  if (standing.isError) {
    return (
      <Shell title="Promotion" style={st.card}>
        <Text style={ui.text}>{standing.error.message}</Text>
        <PageButton label="Try again" look="quiet" onPress={() => void standing.refetch()} />
      </Shell>
    );
  }
  return standing.data ? (
    <AtNotice>
      <ChildPromotion name={child.name} standing={standing.data} ask={ask} />
    </AtNotice>
  ) : null;
}

const st = StyleSheet.create({
  // The gap the page leaves under its other cards (HelpCard).
  card: { marginBottom: 20 },
});
