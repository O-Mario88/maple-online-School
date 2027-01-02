/** When the school's learners are asked to show a skill again. Learners with no school always follow Maple's days. */
import { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';

import { ErrorText, Loading } from '@/components/ui';
import { Maple, Radii, Space } from '@/constants/maple';
import { ui } from '@/features/learner/activity/page-style';
import { LinkButton, PageButton } from '@/features/learner/activity/parts';
import type { LaterChecks } from '@/features/promotion/promotion';
import { useLaterChecks, useSaveLaterChecks } from '@/features/promotion/promotion-api';
import { CheckRow, Drawer, Problem } from '@/features/teacher/marking/marking-parts';
import { toast } from '@/lib/toast';

const TITLE = 'Later checks';
const SUBTITLE = 'When a learner has shown a skill, Maple asks for it again on these days, at most one skill a day.';
const MAPLE_DAYS: readonly number[] = [2, 7, 21, 45];
const MOST = 6;
const LONGEST = 365;
const ORDER = ['First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth'] as const;

const isMaples = (days: readonly number[], endOfTerm: boolean): boolean => endOfTerm && days.join() === MAPLE_DAYS.join();

/** What is wrong with the days as typed, or the days themselves. */
export function daysTyped(typed: readonly string[]): { readonly days: number[] } | { readonly problem: string } {
  const days = typed.map((t) => (/^\d{1,3}$/.test(t.trim()) ? Number(t) : 0));
  const wrong = days.findIndex((d) => d < 1 || d > LONGEST);
  if (wrong >= 0) return { problem: `${ORDER[wrong]} check: type a number of days from 1 to ${LONGEST}.` };
  const early = days.findIndex((d, i) => i > 0 && d <= days[i - 1]);
  if (early >= 0) return { problem: `The ${ORDER[early].toLowerCase()} check has to come after the one before it.` };
  return { days };
}

export function LaterChecksBox({ school, onClose }: { readonly school: number; readonly onClose: () => void }) {
  const checks = useLaterChecks(school);
  if (checks.data) return <DaysForm key={checks.data.version} school={school} checks={checks.data} onClose={onClose} />;
  return (
    <Drawer visible title={TITLE} subtitle={SUBTITLE} onClose={onClose}>
      {checks.isError ? <ErrorText message={checks.error.message} /> : <Loading label="Loading the later checks" />}
    </Drawer>
  );
}

function DaysForm({ school, checks, onClose }: { readonly school: number; readonly checks: LaterChecks; readonly onClose: () => void }) {
  const save = useSaveLaterChecks(school);
  const [typed, setTyped] = useState<readonly string[]>(checks.days.map(String));
  const [endOfTerm, setEndOfTerm] = useState(checks.end_of_term);
  const [problem, setProblem] = useState<string | null>(null);
  const editable = checks.can_change;
  const own = !isMaples(typed.map(Number), endOfTerm);
  const send = async () => {
    const read = daysTyped(typed);
    if ('problem' in read) {
      setProblem(read.problem);
      return;
    }
    try {
      await save({ days: read.days, end_of_term: endOfTerm });
      toast('Saved for your school.');
      onClose();
    } catch (e) {
      setProblem(e instanceof Error ? e.message : 'Not saved. Try again.');
    }
  };
  const footer = editable ? (
    <View style={st.foot}>
      <Problem says={problem} />
      <PageButton label="Save" block onPress={send} />
    </View>
  ) : undefined;
  return (
    <Drawer visible title={TITLE} subtitle={SUBTITLE} onClose={onClose} footer={footer}>
      <View>
        {typed.map((t, i) => (
          <View key={ORDER[i]} style={st.row}>
            <Text style={[ui.text, ui.grow]}>{`${ORDER[i]} check after`}</Text>
            <TextInput value={t} onChangeText={(v) => setTyped((was) => was.map((x, at) => (at === i ? v : x)))} editable={editable} accessibilityLabel={`${ORDER[i]} check after, days`} keyboardType="number-pad" maxLength={3} style={[ui.input, st.number]} />
            <Text style={ui.strong}>days</Text>
          </View>
        ))}
        {editable ? (
          <View style={st.links}>
            {typed.length < MOST ? <LinkButton label="Add a check" icon="plus" onPress={() => setTyped((was) => [...was, ''])} /> : null}
            {typed.length > 1 ? <LinkButton label="Remove the last one" icon="minus" onPress={() => setTyped((was) => was.slice(0, -1))} /> : null}
            {own ? (
              <LinkButton
                label="Use Maple’s days"
                icon="undo"
                onPress={() => {
                  setTyped(MAPLE_DAYS.map(String));
                  setEndOfTerm(true);
                  setProblem(null);
                }}
              />
            ) : null}
          </View>
        ) : null}
        <CheckRow label="Near the end of term too" detail="Two weeks before the term ends" checked={endOfTerm} onChange={(on) => (editable ? setEndOfTerm(on) : undefined)} />
      </View>
      <View style={st.note}>
        <Text style={ui.text}>{`${isMaples(checks.days, checks.end_of_term) ? 'These are Maple’s days.' : 'Your school set these days.'} They are not NCDC’s, and they change no mark. A skill that has slipped goes back in the learner’s plan.`}</Text>
      </View>
    </Drawer>
  );
}

const st = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, minHeight: 56, borderTopWidth: 1, borderTopColor: Maple.border },
  number: { width: 72, textAlign: 'center', fontWeight: '600' },
  links: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.md, paddingVertical: Space.sm, borderTopWidth: 1, borderTopColor: Maple.border },
  note: { padding: Space.sm, borderRadius: Radii.controlLarge, backgroundColor: Maple.blueSoft },
  foot: { flex: 1, gap: Space.sm },
});
