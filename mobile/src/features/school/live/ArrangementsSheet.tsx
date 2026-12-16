import { useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { Maple } from '@/constants/maple';
import { Choice, Choices, FormLabel, FormMessage, FormRow, Input, OutlineButton, PrimaryButton, TextArea } from '@/features/shared/DesignForm';
import { FormSheet } from '@/features/shared/FormSheet';
import {
  alternativeIntro,
  arrangedLine,
  arrangementsOf,
  learnerMatches,
  MAX_NOTE,
  noteProblem,
  withdrawnLine,
  type Accommodation,
  type AccommodationAlternative,
  type AccommodationLearner,
  type SchoolAccommodations,
} from '@/lib/school/accommodations';
import { useArrange, useSchoolAccommodations, useWithdraw } from '@/lib/school/accommodations-queries';

interface Props {
  visible: boolean;
  onClose: () => void;
  school: number;
  /** The alternative to open on (a Subjects row's), or the first. */
  subject?: number;
}

/**
 * Academics › Learner Arrangements (phase 6b): the alternatives a school arranges for learners with special
 * educational needs, who they are arranged for, and arranging or withdrawing one. Only the headteacher, deputy and
 * director of studies open it; the server refuses everyone else.
 */
export function ArrangementsSheet({ visible, onClose, school, subject }: Props) {
  const page = useSchoolAccommodations(school, visible);
  const [chosen, setChosen] = useState<number | undefined>(subject);
  const alternatives = page.data?.alternatives ?? [];
  const alt = alternatives.find((a) => a.subject_id === chosen) ?? alternatives[0];

  return (
    <FormSheet visible={visible} title="Learner Arrangements" onClose={onClose}>
      <Text style={styles.private}>Only the headteacher, deputy and director of studies see who these are arranged for. A learner sees only the subject in their own set-up.</Text>
      {page.isPending ? (
        <ActivityIndicator color={Maple.blue} accessibilityLabel="Loading the arrangements" />
      ) : page.error ? (
        <FormMessage text={page.error.message} />
      ) : !alt || !page.data ? (
        <Text style={styles.body}>Your school&apos;s curriculum has no alternative to arrange.</Text>
      ) : (
        <>
          {alternatives.length > 1 ? (
            <>
              <FormLabel>Alternative</FormLabel>
              <Choices>
                {alternatives.map((a) => (
                  <Choice key={a.subject_id} label={`${a.name} (${arrangementsOf(page.data, a.subject_id).current.length})`} on={a.subject_id === alt.subject_id} onPress={() => setChosen(a.subject_id)} />
                ))}
              </Choices>
            </>
          ) : null}
          <AlternativeArrangements key={alt.subject_id} school={school} page={page.data} alt={alt} />
        </>
      )}
    </FormSheet>
  );
}

/** One alternative: who it is arranged for, arranging it for another learner, then those withdrawn. */
function AlternativeArrangements({ school, page, alt }: { school: number; page: SchoolAccommodations; alt: AccommodationAlternative }) {
  const { current, withdrawn } = arrangementsOf(page, alt.subject_id);
  return (
    <View style={styles.part}>
      <Text style={styles.body}>{alternativeIntro(alt)}</Text>
      <FormLabel>{`Arranged for (${current.length})`}</FormLabel>
      {current.length === 0 ? <Text style={styles.faint}>Not arranged for any learner yet.</Text> : current.map((a) => <ArrangementRow key={a.id} school={school} a={a} />)}
      <ArrangeForm school={school} page={page} alt={alt} />
      {withdrawn.length > 0 ? (
        <>
          <FormLabel>Withdrawn</FormLabel>
          {withdrawn.map((a) => (
            <View key={a.id} style={styles.row}>
              <Text style={styles.name}>{a.learner_name}</Text>
              <Text style={styles.faint}>{`${withdrawnLine(a)} ${arrangedLine(a)}`}</Text>
            </View>
          ))}
        </>
      ) : null}
    </View>
  );
}

/** A current arrangement, with the note and Withdraw, confirmed in place. */
function ArrangementRow({ school, a }: { school: number; a: Accommodation }) {
  const withdraw = useWithdraw(school);
  const [confirming, setConfirming] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const confirm = async () => {
    const r = await withdraw.submit(a.id);
    if (r.status === 'failed') setProblem(r.error.message);
  };

  return (
    <View style={styles.row}>
      <View style={styles.rowHead}>
        <View style={styles.flex}>
          <Text style={styles.name}>{a.learner_name}</Text>
          <Text style={styles.faint}>{arrangedLine(a)}</Text>
        </View>
        {confirming ? null : <OutlineButton label="Withdraw" accessibilityLabel={`Withdraw ${a.subject_name} for ${a.learner_name}`} onPress={() => setConfirming(true)} />}
      </View>
      {a.note ? <Text style={styles.body}>{a.note}</Text> : null}
      {confirming ? (
        <View style={styles.confirm}>
          <Text style={styles.body}>{`Withdraw ${a.subject_name} for ${a.learner_name}? Their saved subjects stay until they next save them.`}</Text>
          <View style={styles.buttons}>
            <OutlineButton label={`Withdraw ${a.subject_name}`} onPress={confirm} />
            <OutlineButton label="Keep" onPress={() => setConfirming(false)} />
          </View>
        </View>
      ) : null}
      <FormMessage text={problem} />
    </View>
  );
}

/** Search the school's learners, note what was agreed and arrange the alternative. */
function ArrangeForm({ school, page, alt }: { school: number; page: SchoolAccommodations; alt: AccommodationAlternative }) {
  const arrange = useArrange(school);
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState<AccommodationLearner | null>(null);
  const [note, setNote] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const matches = learnerMatches(page, alt.subject_id, query);
  const shown = picked && !matches.some((l) => l.id === picked.id) ? [picked, ...matches] : matches;

  const submit = async () => {
    setDone(null);
    const p = picked ? noteProblem(note) : 'Choose the learner it is arranged for.';
    if (p) return setProblem(p);
    if (!picked) return;
    setProblem(null);
    const r = await arrange.submit({ learner: picked.id, subject: alt.subject_id, note });
    if (r.status === 'failed') return setProblem(r.error.message);
    if (r.status === 'done') {
      setDone(`${alt.name} is arranged for ${picked.name}.`);
      setPicked(null);
      setQuery('');
      setNote('');
    }
  };

  return (
    <View style={styles.part}>
      <FormRow>
        <Input label="Arrange for a learner" placeholder="Search the school's learners by name" value={query} onChangeText={setQuery} autoCorrect={false} />
      </FormRow>
      {shown.length > 0 ? (
        <Choices>
          {shown.map((l) => (
            <Choice key={l.id} label={l.name} on={picked?.id === l.id} onPress={() => setPicked(picked?.id === l.id ? null : l)} />
          ))}
        </Choices>
      ) : query.trim() ? (
        <Text style={styles.faint}>{`No learner at the school matches “${query.trim()}”, or ${alt.name} is already arranged for them.`}</Text>
      ) : null}
      <FormRow>
        <TextArea label="What the school agreed (optional)" hint="Who agreed it and when it is reviewed. Don't record a diagnosis." value={note} onChangeText={setNote} maxLength={MAX_NOTE} />
      </FormRow>
      <FormMessage text={problem} />
      <FormMessage text={done} good />
      <PrimaryButton label={`Arrange ${alt.name}`} busy={arrange.busy} onPress={submit} />
    </View>
  );
}

const styles = StyleSheet.create({
  private: { fontSize: 12.5, lineHeight: 18, color: Maple.faint },
  body: { fontSize: 13, lineHeight: 19, color: Maple.body },
  faint: { fontSize: 12.5, lineHeight: 18, color: Maple.faint },
  part: { gap: 10 },
  row: { gap: 6, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: Maple.blueLine },
  rowHead: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 10 },
  flex: { flex: 1, minWidth: 160, gap: 2 },
  name: { fontSize: 14, fontWeight: '700', color: Maple.navy },
  confirm: { gap: 8 },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
