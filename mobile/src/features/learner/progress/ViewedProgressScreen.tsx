/**
 * A learner's Skill Tree and progress as their class teacher or parent reads it (Edwin, 17 Dec 2026): the learner's
 * own Skill Tree design, read-only, named for them, with none of the learner's own actions. The API serves it only to a
 * teacher of one of the learner's classes or a parent whose link to them is approved (GET /api/v1/learners/{id}/…),
 * and answers anyone else as if the learner didn't exist. A design build draws the sample learner's tree.
 */
import { type Href } from 'expo-router';
import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, ErrorText, Loading, Screen, Type, useShell } from '@/components/ui';
import { Maple, Radii, Space } from '@/constants/maple';
import { LiveSkillTree, SkillTreeWorkspaceInner } from '@/features/learner/plan/PlanProgressTab';
import { useLearnerProgress } from '@/lib/curriculum/progress-queries';
import { mockData } from '@/lib/mock';

const one = (v: string | string[] | undefined): string | undefined => (Array.isArray(v) ? v[0] : v);

/** The learner id an address names, or null for one that isn't a learner id. */
export function learnerIdOf(param: string | string[] | undefined): number | null {
  const raw = one(param);
  if (!raw || !/^[1-9]\d{0,17}$/.test(raw)) return null;
  return Number(raw);
}

/** Where a teacher opens a learner's Skill Tree (under Learners), with their first name. A parent reads it in the
 * Skill Tree tab of Academics. */
export function viewedProgressHref(learnerId: number | string, name: string): Href {
  const first = name.trim().split(/\s+/)[0] ?? '';
  return `/learners/progress/${learnerId}?name=${encodeURIComponent(first)}` as Href;
}

export function ViewedProgressScreen({ id, name }: { id: string | string[] | undefined; name: string | string[] | undefined }) {
  const learnerId = learnerIdOf(id);
  const learner = one(name)?.trim() || 'Learner';
  return (
    <Screen
      back
      width="wide"
      eyebrow="Learning progress"
      title={`${learner}'s Skill Tree`}
      subtitle="Mastery by topic and learning outcome, from marked work and practice. Read-only.">
      <ViewedSkillTree learnerId={learnerId} name={learner} />
    </Screen>
  );
}

/** The learner's Skill Tree, read-only: the sample learner's in a design build, else theirs from the API. */
export function ViewedSkillTree({ learnerId, name }: { learnerId: number | null; name: string }) {
  if (mockData()) return <SampleTree name={name} />;
  if (learnerId === null) return <Type role="body">That learner link isn’t valid.</Type>;
  return <LiveTree id={learnerId} name={name} />;
}

function SampleTree({ name }: { name: string }) {
  const { wide } = useShell();
  const sample = mockData()?.learner.progressMap;
  const p = useMemo(() => (sample ? { ...sample, learner: name, readOnly: true } : null), [sample, name]);
  return p ? <SkillTreeWorkspaceInner p={p} phone={!wide} /> : null;
}

function LiveTree({ id, name }: { id: number; name: string }) {
  const { wide } = useShell();
  const progress = useLearnerProgress(id);
  const viewed = useMemo(() => ({ id, name }), [id, name]);
  const keys = useMemo(() => progress.data?.subjects.map((x) => x.subject.key) ?? [], [progress.data]);
  if (progress.isPending) return <Loading label={`Loading ${name}'s progress`} />;
  if (progress.isError) {
    return (
      <View style={st.errorBox}>
        <ErrorText message={progress.error.message} />
        <View style={st.row}>
          <Button label="Try Again" variant="secondary" size="compact" onPress={() => void progress.refetch()} />
        </View>
      </View>
    );
  }
  return <LiveSkillTree phone={!wide} curriculum={progress.data.curriculum || null} subjectKeys={keys} viewed={viewed} />;
}

const st = StyleSheet.create({
  row: { flexDirection: 'row' },
  errorBox: {
    backgroundColor: Maple.white,
    borderWidth: 1,
    borderColor: Maple.border,
    borderRadius: Radii.panel,
    padding: Space.md,
    gap: Space.sm,
  },
});
