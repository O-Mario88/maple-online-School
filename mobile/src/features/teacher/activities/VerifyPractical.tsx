/**
 * How the teacher saw a learner carry out a practical, in Marking (docs/curriculum-cbc.md §9, part 5c, spec §30):
 * in person or in a live lesson, whether the learner used the practical's other way to do it, and a note. A
 * supervised practical is assessed only once this is recorded; a video alone is never proof, so it is not offered.
 */
import { StyleSheet, View } from 'react-native';

import { Banner, Field, Segmented, Tap, Type } from '@/components/ui';
import { Maple, Radii, Space } from '@/constants/maple';
import { dayMonthYear } from '@/lib/format/dates';

import type { StaffAttempt } from './activities-api';
import type { VerificationDraft } from './assessment';
import { VERIFICATION_LABELS, VERIFICATION_METHODS } from './practical-form';

interface VerifyPracticalProps {
  work: StaffAttempt;
  draft: VerificationDraft;
  onChange: (draft: VerificationDraft) => void;
}

export function VerifyPractical({ work, draft, onChange }: VerifyPracticalProps) {
  const brief = work.activity.practical;
  if (!brief) return null;
  const done = work.verification;
  const supervised = brief.supervision === 'supervised';
  return (
    <View style={st.box} accessibilityRole="radiogroup" accessibilityLabel="How you saw the practical done">
      <Type role="label">{supervised ? 'Verify the practical' : 'Verification (optional)'}</Type>
      {done ? (
        <Banner
          tone="good"
          title={`Verified ${VERIFICATION_LABELS[done.method].toLowerCase()} by ${done.verified_by || 'a teacher'}, ${dayMonthYear(done.verified_at)}`}
          body={[done.alternative_used ? 'The learner used the other way to do it.' : '', done.note].filter(Boolean).join(' ') || undefined}
        />
      ) : (
        <Type role="meta">
          {supervised ? 'This practical is supervised. Say how you saw the learner carry it out before marking it assessed. A video alone is not proof.' : 'Learners may do this practical on their own. Record it if you saw it done.'}
        </Type>
      )}
      <View style={st.options}>
        {VERIFICATION_METHODS.map((m) => {
          const on = draft.method === m;
          return (
            <Tap key={m} role="radio" checked={on} label={`Seen ${VERIFICATION_LABELS[m].toLowerCase()}`} onPress={() => onChange({ ...draft, method: on ? null : m })} style={[st.option, on && st.optionOn]} hoverStyle={st.optionHover}>
              <Type role="label">{VERIFICATION_LABELS[m]}</Type>
            </Tap>
          );
        })}
      </View>
      {brief.alternative ? <Type role="bodySecondary">{`Did the learner use the other way to do it? ${brief.alternative}`}</Type> : null}
      {brief.alternative ? (
        <Segmented<'no' | 'yes'>
          label="Did the learner use the other way to do it?"
          options={[
            { value: 'no', label: 'No' },
            { value: 'yes', label: 'Yes' },
          ]}
          value={draft.alternativeUsed ? 'yes' : 'no'}
          onChange={(v) => onChange({ ...draft, alternativeUsed: v === 'yes' })}
        />
      ) : null}
      <Field label="Verification note" hint="Optional: what you saw. The learner reads it." value={draft.note} onChangeText={(note) => onChange({ ...draft, note })} multiline maxLength={1000} />
    </View>
  );
}

const st = StyleSheet.create({
  box: { gap: Space.xs, paddingTop: Space.sm, borderTopWidth: 1, borderTopColor: Maple.border },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.xs },
  option: { flexGrow: 1, flexBasis: 140, padding: Space.sm, borderWidth: 1, borderColor: Maple.border, borderRadius: Radii.control, backgroundColor: Maple.white },
  optionOn: { borderColor: Maple.blue, backgroundColor: Maple.blueSoft },
  optionHover: { borderColor: Maple.blue },
});
