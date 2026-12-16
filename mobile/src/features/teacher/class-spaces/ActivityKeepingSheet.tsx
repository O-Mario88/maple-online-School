import { useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';

import { Maple } from '@/constants/maple';
import { Choice, Choices, FormMessage, FormRow, Input, OutlineButton } from '@/features/shared/DesignForm';
import { FormSheet } from '@/features/shared/FormSheet';
import { kindLine, keepsRoster, matchLearners, meetsLine, type CoDetail, type CoMember, type CoPatronActivity } from '@/lib/school/cocurricular';
import { useAddMember, useCoActivity, useRemoveMember, useSetConsent } from '@/lib/school/cocurricular-queries';

import { keepStyles as styles } from './ActivityKeeping.styles';
import { AttendancePart, RecordPart, RosterPart, VisitPart } from './ActivityKeepingParts';

type Part = 'members' | 'attendance' | 'record' | 'roster' | 'visit';

/** How many learners the member search offers at once. */
const MAX_LEARNER_MATCHES = 8;

interface Props {
  activity: CoPatronActivity | null;
  onClose: () => void;
}

/**
 * Teach › Class spaces › Co-curricular (docs/curriculum-ncdc.md section 14, N8a): a patron keeps one activity. Its
 * members, each meeting's attendance, the term's record in NCDC's words (never a score), and for community work and
 * field visits the roster of turns; a field visit also keeps its preparation, parents' consent and reflection.
 * Open it keyed by the activity so its part and term start afresh.
 */
export function ActivityKeepingSheet({ activity, onClose }: Props) {
  const [term, setTerm] = useState<number | undefined>(undefined);
  const [part, setPart] = useState<Part>('members');
  const page = useCoActivity(activity?.id ?? 0, term, activity !== null);
  const d = page.data;

  return (
    <FormSheet visible={activity !== null} title={activity?.name ?? 'Activity'} onClose={onClose}>
      {page.isPending ? (
        <ActivityIndicator color={Maple.blue} accessibilityLabel="Loading the activity" />
      ) : page.error || !d ? (
        <FormMessage text={page.error?.message ?? 'Could not load the activity.'} />
      ) : (
        <View style={styles.part}>
          <Text style={styles.body}>{`${kindLine(d.activity)} · ${meetsLine(d.activity)} · ${d.school_name}`}</Text>
          <Choices>
            {partsOf(d).map((p) => (
              <Choice key={p.id} label={p.label} on={part === p.id} onPress={() => setPart(p.id)} />
            ))}
          </Choices>
          {part === 'members' ? <MembersPart d={d} /> : null}
          {part === 'attendance' ? <AttendancePart d={d} /> : null}
          {part === 'record' ? <RecordPart d={d} onTerm={setTerm} /> : null}
          {part === 'roster' ? <RosterPart d={d} /> : null}
          {part === 'visit' ? <VisitPart d={d} /> : null}
        </View>
      )}
    </FormSheet>
  );
}

function partsOf(d: CoDetail): { id: Part; label: string }[] {
  const parts: { id: Part; label: string }[] = [
    { id: 'members', label: `Members (${d.members.length})` },
    { id: 'attendance', label: 'Attendance' },
    { id: 'record', label: 'Term Record' },
  ];
  if (keepsRoster(d.activity.kind)) parts.push({ id: 'roster', label: 'Roster' });
  if (d.activity.kind === 'field_visit') parts.push({ id: 'visit', label: 'The Visit' });
  return parts;
}

/** Who belongs: add from the learners the activity is open to, take off, and for a field visit, parents' consent. */
function MembersPart({ d }: { d: CoDetail }) {
  const add = useAddMember(d.activity.id);
  const [query, setQuery] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const matches = matchLearners(d.candidates, query, MAX_LEARNER_MATCHES);

  const addLearner = async (learner: number) => {
    const r = await add.submit(learner);
    if (r.status === 'failed') return setProblem(r.error.message);
    setProblem(null);
    setQuery('');
  };

  return (
    <View style={styles.part}>
      {d.members.length === 0 ? <Text style={styles.faint}>No members yet. Add the learners who take part.</Text> : null}
      {d.members.map((m) => (
        <MemberRow key={m.id} d={d} m={m} />
      ))}
      <FormRow>
        <Input label="Add a learner" placeholder="Search by name or class" value={query} onChangeText={setQuery} autoCorrect={false} />
      </FormRow>
      {matches.length > 0 ? (
        <Choices multiple>
          {matches.map((l) => (
            <Choice key={l.id} multiple label={l.class_name ? `${l.name} (${l.class_name})` : l.name} on={false} onPress={() => addLearner(l.id)} />
          ))}
        </Choices>
      ) : query.trim() ? (
        <Text style={styles.faint}>{`No learner the activity is open to matches “${query.trim()}”, or they already belong.`}</Text>
      ) : null}
      <FormMessage text={problem} />
    </View>
  );
}

function MemberRow({ d, m }: { d: CoDetail; m: CoMember }) {
  const remove = useRemoveMember(d.activity.id);
  const consent = useSetConsent(d.activity.id);
  const [confirming, setConfirming] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const visit = d.activity.kind === 'field_visit';
  const met = `Came to ${m.meetings_attended} of ${d.meetings.length} ${d.meetings.length === 1 ? 'meeting' : 'meetings'}`;

  const takeOff = async () => {
    const r = await remove.submit(m.id);
    if (r.status === 'failed') setProblem(r.error.message);
  };
  const flipConsent = async () => {
    const r = await consent.submit({ learner: m.id, consent: !m.consent });
    if (r.status === 'failed') setProblem(r.error.message);
  };

  return (
    <View style={styles.row}>
      <View style={styles.rowHead}>
        <View style={styles.flex}>
          <Text style={styles.name}>{m.name}</Text>
          <Text style={styles.faint}>{[m.class_name, met].filter(Boolean).join(' · ')}</Text>
          {visit ? <Text style={styles.body}>{m.consent ? 'Parent’s consent recorded' : 'No parent’s consent yet'}</Text> : null}
        </View>
        {confirming ? null : (
          <View style={styles.buttons}>
            {visit ? <OutlineButton label={m.consent ? 'Clear Consent' : 'Record Consent'} accessibilityLabel={`${m.consent ? 'Clear' : 'Record'} the consent for ${m.name}`} onPress={flipConsent} /> : null}
            <OutlineButton label="Take off" accessibilityLabel={`Take ${m.name} off ${d.activity.name}`} onPress={() => setConfirming(true)} />
          </View>
        )}
      </View>
      {confirming ? (
        <View style={styles.part}>
          <Text style={styles.body}>{`Take ${m.name} off ${d.activity.name}? Their attendance and records stay with the school.`}</Text>
          <View style={styles.buttons}>
            <OutlineButton label={`Take ${m.name} off`} onPress={takeOff} />
            <OutlineButton label="Keep" onPress={() => setConfirming(false)} />
          </View>
        </View>
      ) : null}
      <FormMessage text={problem} />
    </View>
  );
}
