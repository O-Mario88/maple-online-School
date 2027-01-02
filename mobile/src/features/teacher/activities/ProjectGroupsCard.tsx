/**
 * Create Assignment's Groups card for a published group project (docs/curriculum-cbc.md §9, part 5b): the groups
 * the teacher has formed, each member with their responsibility, and a form to form a group or change one. The
 * learners offered are the school's learners in the project's class who are in no other group. A member leaves only
 * before the group hands in work together; the API says so when it refuses.
 */
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Badge, Body, Button, Card, Chip, EmptyState, ErrorText, Field, Loading, Type } from '@/components/ui';
import { Maple, Radii, Space } from '@/constants/maple';
import { teamBadge } from '@/features/learner/subjects/project';
import { toast } from '@/lib/toast';

import { Pick } from './FormParts';
import { useGroupWriting, useProjectGroups, type ProjectGroups } from './projects-api';

type Group = ProjectGroups['groups'][number];

interface Draft {
  team: number | null;
  name: string;
  members: { id: number; responsibility: string }[];
}

const fromGroup = (g: Group): Draft => ({ team: g.id, name: g.name, members: g.members.map((m) => ({ id: m.learner_id, responsibility: m.responsibility })) });

export function ProjectGroupsCard({ activity, size }: { activity: number; size: number }) {
  const groups = useProjectGroups(activity);
  const [draft, setDraft] = useState<Draft | null>(null);
  const data = groups.data;
  const grouped = data?.learners.filter((l) => l.group !== null).length ?? 0;
  const subtitle = data ? `${grouped} of ${data.learners.length} learners in a group · up to ${size} in each` : undefined;
  return (
    <Card title="Groups" icon="people" subtitle={subtitle}>
      {groups.isPending ? <Loading label="Loading the groups" /> : null}
      <ErrorText message={groups.error?.message} />
      {data && data.groups.length === 0 && !draft ? (
        <EmptyState icon="people" title="No groups yet" body="Form the groups for this project. Learners see the project once they are in one." />
      ) : null}
      {(data?.groups ?? []).map((g) =>
        draft?.team === g.id ? null : <GroupRow key={g.id} g={g} onChange={draft ? undefined : () => setDraft(fromGroup(g))} />,
      )}
      {draft && data ? (
        <GroupEditor activity={activity} size={size} data={data} draft={draft} onDraft={setDraft} onClose={() => setDraft(null)} />
      ) : data ? (
        <View style={st.start}>
          <Button label="Form a group" variant="secondary" icon="plus" compact onPress={() => setDraft({ team: null, name: '', members: [] })} />
        </View>
      ) : null}
    </Card>
  );
}

function GroupRow({ g, onChange }: { g: Group; onChange?: () => void }) {
  const badge = teamBadge(g.status);
  return (
    <View style={st.group}>
      <View style={st.head}>
        <Type role="cardTitle">{g.name}</Type>
        <View style={st.right}>
          {badge ? <View><Badge label={badge.label} tone={badge.tone} /></View> : null}
          {onChange ? <Button label="Change" variant="tertiary" icon="edit" compact onPress={onChange} /> : null}
        </View>
      </View>
      {g.members.map((m) => (
        <Body key={m.learner_id}>
          {m.name}
          {m.responsibility ? ` · ${m.responsibility}` : ''}
        </Body>
      ))}
    </View>
  );
}

interface EditorProps {
  activity: number;
  size: number;
  data: ProjectGroups;
  draft: Draft;
  onDraft: (d: Draft) => void;
  onClose: () => void;
}

function GroupEditor({ activity, size, data, draft, onDraft, onClose }: EditorProps) {
  const save = useGroupWriting(activity);
  const [problem, setProblem] = useState<string | null>(null);
  const free = data.learners.filter((l) => l.group === null || l.group === draft.team);
  const chosen = (id: number) => draft.members.some((m) => m.id === id);
  const toggle = (id: number) => {
    setProblem(null);
    onDraft({ ...draft, members: chosen(id) ? draft.members.filter((m) => m.id !== id) : [...draft.members, { id, responsibility: '' }] });
  };
  const nameOf = (id: number) => data.learners.find((l) => l.id === id)?.name ?? 'Learner';

  const submit = async () => {
    const wrong = !draft.name.trim() ? 'Name the group.' : draft.members.length === 0 ? 'Choose its members.' : draft.members.length > size ? `A group has at most ${size} learners.` : null;
    setProblem(wrong);
    if (wrong) return;
    try {
      await save.mutateAsync({
        team: draft.team,
        body: { name: draft.name.trim(), members: draft.members.map((m) => ({ learner_id: m.id, responsibility: m.responsibility.trim() })) },
      });
      toast(draft.team === null ? 'Group formed. Its members can now start.' : 'Group saved.');
      onClose();
    } catch {
      // The API's reason shows under the buttons.
    }
  };

  return (
    <View style={st.group}>
      <Type role="cardTitle">{draft.team === null ? 'A new group' : 'Change the group'}</Type>
      <Field label="Name" value={draft.name} onChangeText={(name) => onDraft({ ...draft, name })} maxLength={80} placeholder="e.g. Bean team" />
      {free.length === 0 ? (
        <Body muted>Every learner in the class is in a group.</Body>
      ) : (
        <Pick title={`Members (${draft.members.length} of up to ${size})`}>
          {free.map((l) => (
            <Chip key={l.id} label={l.name} selected={chosen(l.id)} onPress={() => toggle(l.id)} />
          ))}
        </Pick>
      )}
      {draft.members.map((m) => (
        <Field
          key={m.id}
          label={`${nameOf(m.id)}’s responsibility`}
          hint="Optional. What this member leads on."
          value={m.responsibility}
          onChangeText={(responsibility) => onDraft({ ...draft, members: draft.members.map((x) => (x.id === m.id ? { ...x, responsibility } : x)) })}
          maxLength={300}
        />
      ))}
      <ErrorText message={problem ?? save.error?.message} />
      <View style={st.actions}>
        <Button label="Cancel" variant="tertiary" onPress={onClose} />
        <Button label={draft.team === null ? 'Form Group' : 'Save Group'} icon="check" onPress={submit} busyLabel="Saving…" />
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  group: { gap: Space.xs, padding: Space.md, borderWidth: 1, borderColor: Maple.border, borderRadius: Radii.card, backgroundColor: Maple.white },
  head: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: Space.xs },
  right: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  start: { alignItems: 'flex-start' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: Space.xs },
});
