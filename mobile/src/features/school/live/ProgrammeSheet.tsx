import { useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { Maple, TypeScale } from '@/constants/maple';
import { Choice, Choices, FormLabel, FormMessage, FormRow, Input, OutlineButton, PrimaryButton, TextArea } from '@/features/shared/DesignForm';
import { FormSheet } from '@/features/shared/FormSheet';
import {
  activityProblem,
  blankActivity,
  classesLine,
  clock12,
  DAYS,
  draftOf,
  kindLine,
  meetsLine,
  unplacedLine,
  type ActivityDraft,
  type CoActivity,
  type CoKind,
  type CoProgramme,
} from '@/lib/school/cocurricular';
import { useArchiveActivity, useCoProgramme, useSaveActivity } from '@/lib/school/cocurricular-queries';

interface Props {
  visible: boolean;
  onClose: () => void;
  school: number;
}

/** How many unplaced learners the sheet names before it counts the rest. */
const NAMED_UNPLACED = 12;
/** How many staff the patron search offers at once. */
const MAX_STAFF_MATCHES = 8;

/**
 * Academics › Co-curricular Programme (docs/curriculum-ncdc.md section 14, N8a): the school's activities of the eight
 * kinds NCDC's 2024 guideline names, their patrons, the classes they are open to and when they meet, and the learners
 * who belong to none. Only the headteacher, deputy and director of studies open it; patrons keep each activity's
 * members and record in Teach › Class spaces.
 */
export function ProgrammeSheet({ visible, onClose, school }: Props) {
  const page = useCoProgramme(school, visible);
  const [editing, setEditing] = useState<CoActivity | 'new' | null>(null);

  return (
    <FormSheet visible={visible} title="Co-curricular Programme" onClose={onClose}>
      {page.isPending ? (
        <ActivityIndicator color={Maple.blue} accessibilityLabel="Loading the programme" />
      ) : page.error || !page.data ? (
        <FormMessage text={page.error?.message ?? 'Could not load the programme.'} />
      ) : editing ? (
        <ActivityForm key={editing === 'new' ? 0 : editing.id} school={school} page={page.data} activity={editing === 'new' ? undefined : editing} onDone={() => setEditing(null)} />
      ) : (
        <Overview page={page.data} school={school} onEdit={setEditing} />
      )}
    </FormSheet>
  );
}

function blockLine(p: CoProgramme): string {
  return p.block
    ? `Lower Secondary keeps ${clock12(p.block.start)} to ${clock12(p.block.end)} for co-curricular work. New activities meet then unless you choose another time.`
    : 'Your school sets its own time for co-curricular work; give each activity the day and time it meets.';
}

/** The programme: who takes part in nothing, then each activity with Edit and Take off. */
function Overview({ page, school, onEdit }: { page: CoProgramme; school: number; onEdit: (a: CoActivity | 'new') => void }) {
  const [showAll, setShowAll] = useState(false);
  const named = showAll ? page.unplaced : page.unplaced.slice(0, NAMED_UNPLACED);
  return (
    <View style={styles.part}>
      <Text style={styles.body}>{blockLine(page)}</Text>
      <View style={styles.note}>
        <Text style={styles.noteTitle}>{unplacedLine(page)}</Text>
        {named.length > 0 ? <Text style={styles.faint}>{named.map((l) => (l.class_name ? `${l.name} (${l.class_name})` : l.name)).join(', ')}</Text> : null}
        {page.unplaced.length > NAMED_UNPLACED ? <OutlineButton label={showAll ? 'Show fewer' : `Show all ${page.unplaced.length}`} onPress={() => setShowAll(!showAll)} /> : null}
        {page.unplaced.length > 0 ? <Text style={styles.faint}>The guideline asks that every learner takes part; patrons place learners from Teach › Class spaces.</Text> : null}
      </View>
      <FormLabel>{`Activities (${page.activities.length})`}</FormLabel>
      {page.activities.length === 0 ? <Text style={styles.faint}>No activity yet. Add the school’s clubs, games, debates and community work.</Text> : null}
      {page.activities.map((a) => (
        <ActivityRow key={a.id} school={school} a={a} onEdit={() => onEdit(a)} />
      ))}
      <PrimaryButton label="Add Activity" onPress={() => onEdit('new')} />
    </View>
  );
}

function ActivityRow({ school, a, onEdit }: { school: number; a: CoActivity; onEdit: () => void }) {
  const archive = useArchiveActivity(school);
  const [confirming, setConfirming] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const confirm = async () => {
    const r = await archive.submit(a.id);
    if (r.status === 'failed') setProblem(r.error.message);
  };
  return (
    <View style={styles.row}>
      <View style={styles.rowHead}>
        <View style={styles.flex}>
          <Text style={styles.name}>{a.name}</Text>
          <Text style={styles.faint}>{kindLine(a)}</Text>
          <Text style={styles.body}>{`${meetsLine(a)} · ${classesLine(a.classes)} · ${a.members_count} ${a.members_count === 1 ? 'member' : 'members'}`}</Text>
          <Text style={styles.faint}>{`Patron${a.patrons.length === 1 ? '' : 's'}: ${a.patrons.map((p) => p.name).join(', ')}`}</Text>
        </View>
        {confirming ? null : (
          <View style={styles.buttons}>
            <OutlineButton label="Edit" accessibilityLabel={`Edit ${a.name}`} onPress={onEdit} />
            <OutlineButton label="Take off" accessibilityLabel={`Take ${a.name} off the programme`} onPress={() => setConfirming(true)} />
          </View>
        )}
      </View>
      {confirming ? (
        <View style={styles.part}>
          <Text style={styles.body}>{`Take ${a.name} off the programme? Its members, meetings and records are kept, and its patrons no longer see it.`}</Text>
          <View style={styles.buttons}>
            <OutlineButton label={`Take ${a.name} off`} onPress={confirm} />
            <OutlineButton label="Keep" onPress={() => setConfirming(false)} />
          </View>
        </View>
      ) : null}
      <FormMessage text={problem} />
    </View>
  );
}

const toggle = (ids: readonly number[], id: number): number[] => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]);

/** Add or change an activity: its kind (and a club's area), name, patrons, classes and when it meets. */
function ActivityForm({ school, page, activity, onDone }: { school: number; page: CoProgramme; activity?: CoActivity; onDone: () => void }) {
  const save = useSaveActivity(school);
  const [d, setD] = useState<ActivityDraft>(activity ? draftOf(activity) : blankActivity(page));
  const [query, setQuery] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const set = (change: Partial<ActivityDraft>) => setD((old) => ({ ...old, ...change }));
  const q = query.trim().toLowerCase();
  const picked = page.staff.filter((s) => d.patron_ids.includes(s.id));
  const matches = q ? page.staff.filter((s) => !d.patron_ids.includes(s.id) && s.name.toLowerCase().includes(q)).slice(0, MAX_STAFF_MATCHES) : [];

  const submit = async () => {
    const p = activityProblem(d);
    if (p) return setProblem(p);
    setProblem(null);
    const r = await save.submit({ id: activity?.id, draft: d });
    if (r.status === 'failed') return setProblem(r.error.message);
    if (r.status === 'done') onDone();
  };

  return (
    <View style={styles.part}>
      <Text style={styles.noteTitle}>{activity ? `Edit ${activity.name}` : 'Add an activity'}</Text>
      <FormLabel>Kind</FormLabel>
      <Choices>
        {page.kinds.map((k) => (
          <Choice key={k.value} label={k.label} on={d.kind === k.value} onPress={() => set({ kind: k.value as CoKind })} />
        ))}
      </Choices>
      {d.kind === 'club' ? (
        <>
          <FormLabel>Club area</FormLabel>
          <Choices>
            {page.club_areas.map((a) => (
              <Choice key={a.value} label={a.label} on={d.club_area === a.value} onPress={() => set({ club_area: a.value })} />
            ))}
          </Choices>
        </>
      ) : null}
      <FormRow>
        <Input label="Name" placeholder="Environment Club" value={d.name} onChangeText={(name) => set({ name })} maxLength={120} />
      </FormRow>
      <FormRow>
        <TextArea label="What it does (optional)" value={d.description} onChangeText={(description) => set({ description })} maxLength={1000} />
      </FormRow>
      <FormLabel>Patrons</FormLabel>
      {picked.length > 0 ? (
        <Choices multiple>
          {picked.map((s) => (
            <Choice key={s.id} multiple label={s.name} on onPress={() => set({ patron_ids: toggle(d.patron_ids, s.id) })} />
          ))}
        </Choices>
      ) : null}
      <FormRow>
        <Input label="Add a patron" placeholder="Search the school's staff by name" value={query} onChangeText={setQuery} autoCorrect={false} />
      </FormRow>
      {matches.length > 0 ? (
        <Choices multiple>
          {matches.map((s) => (
            <Choice key={s.id} multiple label={s.name} on={false} onPress={() => {
              set({ patron_ids: toggle(d.patron_ids, s.id) });
              setQuery('');
            }} />
          ))}
        </Choices>
      ) : q ? (
        <Text style={styles.faint}>{`No one on the school's staff matches “${query.trim()}”.`}</Text>
      ) : null}
      <FormLabel>{`Open to: ${d.class_level_ids.length === 0 ? 'every class' : 'the classes chosen'}`}</FormLabel>
      <Choices multiple>
        {page.classes.map((c) => (
          <Choice key={c.id} multiple label={c.name} on={d.class_level_ids.includes(c.id)} onPress={() => set({ class_level_ids: toggle(d.class_level_ids, c.id) })} />
        ))}
      </Choices>
      <FormLabel>Meets on</FormLabel>
      <Choices>
        <Choice label="No set day" on={d.meeting_day === null} onPress={() => set({ meeting_day: null })} />
        {DAYS.slice(0, 6).map((day, i) => (
          <Choice key={day} label={day} on={d.meeting_day === i + 1} onPress={() => set({ meeting_day: i + 1 })} />
        ))}
      </Choices>
      <FormRow>
        <Input label="From (24-hour)" placeholder="14:55" value={d.start_time} onChangeText={(start_time) => set({ start_time: start_time.trim() })} maxLength={5} />
        <Input label="To (24-hour)" placeholder="16:30" value={d.end_time} onChangeText={(end_time) => set({ end_time: end_time.trim() })} maxLength={5} />
      </FormRow>
      <FormMessage text={problem} />
      <PrimaryButton label={activity ? 'Save Activity' : 'Add Activity'} busy={save.busy} onPress={submit} />
      <OutlineButton label="Back to the programme" onPress={onDone} />
    </View>
  );
}

const styles = StyleSheet.create({
  body: { ...TypeScale.meta, color: Maple.body },
  faint: { ...TypeScale.meta, color: Maple.faint },
  part: { gap: 10 },
  note: { gap: 6, padding: 12, borderRadius: 10, backgroundColor: Maple.blueSoft },
  noteTitle: { ...TypeScale.button, fontWeight: '700', color: Maple.navy },
  row: { gap: 6, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: Maple.blueLine },
  rowHead: { flexDirection: 'row', alignItems: 'flex-start', flexWrap: 'wrap', gap: 10 },
  flex: { flex: 1, minWidth: 180, gap: 2 },
  name: { ...TypeScale.button, fontWeight: '700', color: Maple.navy },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
