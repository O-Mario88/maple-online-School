/**
 * Create Assignment for an Activity of Integration (`/teach/assignments/new?type=integration`, docs/curriculum-cbc.md
 * §9, part 5a), a project (`?type=project`, part 5b) or a practical (`?type=practical`, part 5c): the class and subject
 * from Maple's programme, the situation and what learners do (for a project, its problem, brief and milestones; for a
 * practical, its objectives, safety, supervision and procedure), the topics and outcomes it integrates with
 * the framework's generic skills and cross-cutting issues, and the rubric. A draft keeps what is there so far;
 * publishing needs the whole brief, and a published group project gains its Groups. `&activity=ID` reopens one.
 */
import { type Href, router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Banner, Body, Button, Card, Chip, ErrorText, Field, Loading, Screen, Segmented } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { EVIDENCE_LABELS } from '@/features/learner/subjects/activity';
import { useTopics } from '@/features/command/alignment/alignment-api';
import { useMe } from '@/lib/auth/auth-context';
import { toggled } from '@/lib/curriculum/alignment';
import { constructsOfTopics, mapleBases, subjectByConstructs } from '@/lib/curriculum/bases';
import type { ProgrammeLevel } from '@/lib/curriculum/programme';
import { useProgramme } from '@/lib/curriculum/queries';
import { useSchools } from '@/lib/school/queries';
import { toast } from '@/lib/toast';

import { EVIDENCE_KINDS, emptyForm, formFromActivity, formProblems, toActivityInput, type ActivityForm, type ActivityKind, type Scale, type StaffActivity } from './activity-form';
import { BasesEditor } from './BasesForms';
import { useActivityWriting, useStaffActivity, useTopicOutcomes, type Outcome } from './activities-api';
import { Pick, TextList } from './FormParts';
import { ProjectPlanCard, ProjectProblemCard, ProjectWorkingCard } from './ProjectBriefCards';
import { PracticalAimCard, PracticalProcedureCard, PracticalSafetyCard } from './PracticalBriefCards';
import { ProjectGroupsCard } from './ProjectGroupsCard';
import { ProjectStandardsCard } from './ProjectStandardsCard';
import { RubricEditor } from './RubricEditor';
import { ScoreGridEditor } from './ScoreGridForms';

const COUNTRY = 'UG';
const MAX_STEPS = 12;
const TITLE = 'Create Assignment';
const SUBTITLES: Readonly<Record<ActivityKind, string>> = {
  integration: 'Activity of Integration: a real-life situation learners work through using what a topic taught them',
  project: 'Project: an extended investigation learners plan, carry out in milestones and report on',
  practical: 'Practical: hands-on work learners carry out safely, record and explain, verified by a teacher who saw it done',
};
/** Where publishing or archiving takes the teacher: Marking's tab for the kind. */
const MARKING: Readonly<Record<ActivityKind, Href>> = {
  integration: '/teach/grading?tab=activities' as Href,
  project: '/teach/grading?tab=projects' as Href,
  practical: '/teach/grading?tab=activities&kind=practical' as Href,
};
const NOUN: Readonly<Record<ActivityKind, string>> = { integration: 'Activity', project: 'Project', practical: 'Practical' };

export function ActivityBuilder({ editing, kind }: { editing: number | null; kind: ActivityKind }) {
  const existing = useStaffActivity(editing);
  if (editing !== null && !existing.data) {
    return (
      <Screen back title={TITLE} subtitle={SUBTITLES[kind]}>
        {existing.error ? <ErrorText message={existing.error.message} /> : <Loading label="Loading the activity" />}
      </Screen>
    );
  }
  const saved = existing.data ?? null;
  // Not keyed by id: a new draft's first save gives it an id, and the form keeps its place.
  return <BuilderForm saved={saved} kind={saved?.kind ?? kind} />;
}

export function levelOfClass(levels: readonly ProgrammeLevel[], classId: number | null): number | null {
  return levels.find((l) => l.classes.some((c) => c.id === classId))?.id ?? null;
}

function BuilderForm({ saved, kind }: { saved: StaffActivity | null; kind: ActivityKind }) {
  const programme = useProgramme(COUNTRY);
  const levels = programme.data?.tracks.flatMap((t) => t.levels) ?? [];
  const [form, setForm] = useState<ActivityForm>(() => (saved ? formFromActivity(saved) : emptyForm(kind)));
  const [levelId, setLevelId] = useState<number | null>(null);
  const [problems, setProblems] = useState<string[]>([]);
  const { save, archive } = useActivityWriting();
  const shownLevel = levelId ?? levelOfClass(levels, form.classLevel);
  const level = levels.find((l) => l.id === shownLevel);
  const set = (patch: Partial<ActivityForm>) => {
    setForm((f) => ({ ...f, ...patch }));
    setProblems([]);
  };
  const school = useSchoolChoice(saved);
  const archived = saved?.status === 'archived';
  // The chosen class's level decides how it is scored, whichever level's classes are shown.
  const classLevel = levels.find((l) => l.id === levelOfClass(levels, form.classLevel));
  const scale = scaleOf(classLevel, form);

  const submit = async (publish: boolean) => {
    const scored = scoredForm(form, scale);
    const wrong = [...formProblems(scored, publish, scale), ...(school.problem ? [school.problem] : [])];
    setProblems(wrong);
    if (wrong.length > 0) return;
    try {
      const a = await save.mutateAsync({ id: saved?.id ?? null, body: toActivityInput(scored, publish, school.id, scale) });
      toast(saved?.status === 'published' ? 'Changes saved.' : publish ? `${NOUN[kind]} published to the class.` : 'Draft saved.');
      const grouped = kind === 'project' && form.project.grouping === 'group';
      // A group project stays open after publishing: its groups are formed here next.
      if (publish && !grouped) router.replace(MARKING[kind]);
      else if (!saved) router.setParams({ activity: String(a.id) });
    } catch {
      // The API's reason shows under the buttons.
    }
  };

  const close = async () => {
    if (!saved) return;
    try {
      await archive.mutateAsync(saved.id);
      toast(`${NOUN[kind]} archived. Learners who started it can still read it.`);
      router.replace(MARKING[kind]);
    } catch {
      // The API's reason shows under the buttons.
    }
  };

  return (
    <Screen back title={TITLE} subtitle={SUBTITLES[kind]}>
      {archived ? <Banner tone="info" title={`This ${NOUN[kind].toLowerCase()} is archived`} body="Learners who started it can still read it. It can’t be changed." /> : null}
      <Card title="Class and subject" icon="school">
        {school.options.length > 0 ? (
          <Pick title="School">
            {school.options.map((s) => (
              <Chip key={s.id} label={s.name} selected={school.id === s.id} onPress={() => school.setId(s.id)} />
            ))}
          </Pick>
        ) : null}
        <Pick title="Level">
          {levels.map((l) => (
            <Chip key={l.id} label={l.name} selected={shownLevel === l.id} onPress={() => setLevelId(l.id)} />
          ))}
        </Pick>
        {programme.isPending ? <Loading label="Loading the curriculum" /> : null}
        {level ? (
          <Pick title="Class">
            {level.classes.map((c) => (
              <Chip key={c.id} label={c.name} selected={form.classLevel === c.id} onPress={() => set(resetCurriculum({ classLevel: c.id, subject: null }, form))} />
            ))}
          </Pick>
        ) : null}
        <SubjectPick level={level} form={form} onPick={(subject) => set(resetCurriculum({ subject }, form))} />
      </Card>
      {kind === 'project' ? (
        <>
          <ProjectProblemCard form={form} set={set} />
          <ProjectPlanCard form={form} set={set} />
          <ProjectWorkingCard form={form} set={set} />
          <ProjectStandardsCard form={form} set={set} />
        </>
      ) : kind === 'practical' ? (
        <>
          <PracticalAimCard form={form} set={set} />
          <PracticalSafetyCard form={form} set={set} />
          <PracticalProcedureCard form={form} set={set} />
        </>
      ) : (
        <IntegrationCards form={form} set={set} />
      )}
      <Curriculum level={level} form={form} set={set} />
      <RubricCard level={classLevel} form={form} set={set} />
      {saved?.status === 'published' && saved.project?.grouping === 'group' ? <ProjectGroupsCard activity={saved.id} size={saved.project.group_size ?? 2} /> : null}
      {problems.length > 0 ? <Banner tone="warning" title="Before you save" body={problems.join('\n')} /> : null}
      <ErrorText message={save.error?.message ?? archive.error?.message} />
      {archived ? null : (
        <View style={styles.actions}>
          {saved?.status === 'published' ? <Button label="Archive" variant="tertiary" icon="folder" onPress={close} busyLabel="Archiving…" /> : <Button label="Save Draft" variant="secondary" icon="check" onPress={() => submit(false)} busyLabel="Saving…" />}
          <Button label={saved?.status === 'published' ? 'Save Changes' : 'Publish to Class'} icon="send" onPress={() => submit(true)} busyLabel="Publishing…" />
        </View>
      )}
    </Screen>
  );
}

/** An Activity of Integration's situation and what learners do. */
function IntegrationCards({ form, set }: Omit<PartProps, 'level'>) {
  return (
    <>
      <Card title="The situation" icon="bulb">
        <Field label="Title" value={form.title} onChangeText={(title) => set({ title })} maxLength={200} placeholder="e.g. Sharing the borehole water fairly" />
        <Field label="In one line" hint="What learners will do, shown under the title." value={form.framing} onChangeText={(framing) => set({ framing })} maxLength={300} />
        <Field label="The situation" hint="A real-life problem learners solve, set where they live." value={form.scenario} onChangeText={(scenario) => set({ scenario })} multiline maxLength={4000} />
        <Field label="Information they need" value={form.supportingInfo} onChangeText={(supportingInfo) => set({ supportingInfo })} multiline maxLength={4000} />
      </Card>
      <Card title="What learners do" icon="list">
        <TextList title="Steps" item="Step" lines={form.tasks} max={MAX_STEPS} maxLength={1000} onChange={(tasks) => set({ tasks })} />
        <Field label="What they produce" value={form.expectedOutput} onChangeText={(expectedOutput) => set({ expectedOutput })} multiline maxLength={2000} />
        <Field label="Materials" value={form.materials} onChangeText={(materials) => set({ materials })} maxLength={1000} />
        <Field label="Minutes it takes" hint="Optional, 10 to 10080." value={form.minutes} onChangeText={(minutes) => set({ minutes })} keyboardType="number-pad" />
        <Pick title="Evidence learners hand in">
          {EVIDENCE_KINDS.map((k) => (
            <Chip key={k} label={EVIDENCE_LABELS[k]} selected={form.evidence.includes(k)} onPress={() => set({ evidence: form.evidence.includes(k) ? form.evidence.filter((e) => e !== k) : [...form.evidence, k] })} />
          ))}
        </Pick>
        <Segmented<'yes' | 'no'>
          label="Returned work"
          options={[
            { value: 'yes', label: 'Learners may improve and resubmit' },
            { value: 'no', label: 'One hand-in only' },
          ]}
          value={form.allowRevision ? 'yes' : 'no'}
          onChange={(v) => set({ allowRevision: v === 'yes' })}
        />
        <Field label="Notes for teachers" hint="Learners never see these." value={form.teacherNotes} onChangeText={(teacherNotes) => set({ teacherNotes })} multiline maxLength={4000} />
      </Card>
    </>
  );
}

/** A new class or subject keeps the brief and the rubric's words, and drops what belonged to the old curriculum. */
function resetCurriculum(patch: Partial<ActivityForm>, f: ActivityForm): Partial<ActivityForm> {
  return { ...patch, topics: [], outcomes: [], construct: null, criteria: f.criteria.map((c) => ({ ...c, outcome: null })) };
}

/** How the chosen subject is scored: on bases for a subject its level assesses by constructs, for the chosen topics' constructs. */
function scaleOf(level: ProgrammeLevel | undefined, f: ActivityForm): Scale {
  const subject = subjectByConstructs(level, f.subject);
  return { byConstructs: subject !== null, constructs: constructsOfTopics(subject, f.topics).map((c) => c.id) };
}

/**
 * The form as it is sent: an Advanced Secondary Activity of Integration starts from Maple's five bases, as its card
 * shows them, and drops a construct its topics no longer count towards.
 */
function scoredForm(f: ActivityForm, scale: Scale): ActivityForm {
  if (f.kind !== 'integration' || !scale.byConstructs) return f;
  const construct = f.construct !== null && scale.constructs.includes(f.construct) ? f.construct : null;
  return { ...f, bases: f.bases ?? mapleBases(), construct };
}

/** The school a new activity or exercise is for, asked only of a teacher at more than one; Maple's admins write Maple's own. */
export function useSchoolChoice(saved: { id: number } | null) {
  const schools = useSchools();
  const me = useMe();
  const [id, setId] = useState<number | null>(null);
  const asks = !saved && me.data?.role !== 'admin' && (schools.data?.length ?? 0) > 1;
  return {
    options: asks ? (schools.data ?? []) : [],
    id: asks ? id : null,
    setId,
    problem: asks && id === null ? 'Choose the school it is for.' : null,
  };
}

/** The subjects of the chosen class. */
export function SubjectPick({ level, form, onPick }: { level?: ProgrammeLevel; form: { classLevel: number | null; subject: number | null }; onPick: (subject: number) => void }) {
  const chosen = level?.classes.find((c) => c.id === form.classLevel);
  if (!chosen) return null;
  return (
    <Pick title="Subject">
      {chosen.subjects.map((s) => (
        <Chip key={s.id} label={s.name} selected={form.subject === s.id} onPress={() => onPick(s.id)} />
      ))}
    </Pick>
  );
}

interface PartProps {
  level?: ProgrammeLevel;
  form: ActivityForm;
  set: (patch: Partial<ActivityForm>) => void;
}

function Curriculum({ level, form, set }: PartProps) {
  const topics = useTopics(form.classLevel, form.subject);
  const { outcomes, loading } = useTopicOutcomes(form.topics);
  const elements = level?.curriculum?.elements ?? [];
  const toggleTopic = (id: number) => {
    const next = toggled(form.topics, id);
    const kept = form.outcomes.filter((o) => next.includes(outcomes.find((x) => x.id === o)?.topic ?? -1));
    set({ topics: next, outcomes: kept, criteria: form.criteria.map((c) => (c.outcome !== null && !kept.includes(c.outcome) ? { ...c, outcome: null } : c)) });
  };
  const toggleOutcome = (id: number) => {
    const next = toggled(form.outcomes, id);
    set({ outcomes: next, criteria: form.criteria.map((c) => (c.outcome !== null && !next.includes(c.outcome) ? { ...c, outcome: null } : c)) });
  };
  return (
    <Card title="Curriculum" icon="target" subtitle="Outcomes come from Maple’s curriculum and are awaiting verification against the NCDC syllabus.">
      {form.subject === null ? <Body muted>Choose the class and subject to see its topics.</Body> : null}
      {form.subject !== null && topics.isPending ? <Loading label="Loading the topics" /> : null}
      {form.subject !== null && topics.data?.length === 0 ? <Body muted>This class has no topics in this subject yet.</Body> : null}
      {(topics.data ?? []).length > 0 ? (
        <Pick title="Topics it integrates">
          {(topics.data ?? []).map((t) => (
            <Chip key={t.id} label={t.name} selected={form.topics.includes(t.id)} onPress={() => toggleTopic(t.id)} />
          ))}
        </Pick>
      ) : null}
      {loading && form.topics.length > 0 ? <Loading label="Loading the outcomes" /> : null}
      {outcomes.length > 0 ? (
        <Pick title="Learning outcomes">
          {outcomes.map((o) => (
            <Chip key={o.id} label={o.description} selected={form.outcomes.includes(o.id)} onPress={() => toggleOutcome(o.id)} />
          ))}
        </Pick>
      ) : null}
      {(['generic_skill', 'cross_cutting_issue'] as const).map((kind) => {
        const items = elements.filter((e) => e.kind === kind);
        if (items.length === 0) return null;
        return (
          <Pick key={kind} title={kind === 'generic_skill' ? 'Generic skills it builds' : 'Cross-cutting issues'}>
            {items.map((e) => (
              <Chip key={e.id} label={e.name} selected={form.elements.includes(e.id)} onPress={() => set({ elements: toggled(form.elements, e.id) })} />
            ))}
          </Pick>
        );
      })}
    </Card>
  );
}

function RubricCard({ level, form, set }: PartProps) {
  const { outcomes } = useTopicOutcomes(form.topics);
  const subject = subjectByConstructs(level, form.subject);
  const listed: Outcome[] = outcomes.filter((o) => form.outcomes.includes(o.id));
  return (
    <Card title="Rubric" icon="clipboard" subtitle="Maple’s three formative levels say how far a learner shows the competency. They are not a national grade.">
      <Field label="Rubric title" hint="Leave it empty to use the activity’s title." value={form.rubricTitle} onChangeText={(rubricTitle) => set({ rubricTitle })} maxLength={200} />
      <Field label="Assessment objective" value={form.objective} onChangeText={(objective) => set({ objective })} multiline maxLength={1000} />
      <RubricEditor criteria={form.criteria} outcomes={listed} onChange={(criteria) => set({ criteria })} />
      {form.kind === 'integration' && subject ? (
        <BasesEditor
          bases={form.bases ?? mapleBases()}
          onChange={(bases) => set({ bases })}
          constructs={constructsOfTopics(subject, form.topics)}
          construct={form.construct}
          onConstruct={(construct) => set({ construct })}
          topicsChosen={form.topics.length > 0}
        />
      ) : null}
      {form.kind === 'integration' && !subject ? <ScoreGridEditor grid={form.scoreGrid} onChange={(scoreGrid) => set({ scoreGrid })} /> : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  actions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: Spacing.two },
});
