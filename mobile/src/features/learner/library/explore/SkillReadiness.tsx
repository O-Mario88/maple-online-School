/**
 * The learner's Skill Tree and exam readiness on the library (Edwin's audit, P2): the analytics service's readiness
 * measure beside each subject's skills mastered, weakest first, so the learner sees where reading is most needed. A
 * subject the library has books in narrows Explore books to it.
 */
import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { ControlHeight, Maple, Radii, Space, TypeScale } from '@/constants/maple';
import type { Readiness, SkillsSummary, SubjectSkills } from '@/lib/library/readiness';

import { SectionHead } from './ContinueReading';

/** The Skill Tree tab of My Plan. */
const SKILL_TREE = '/learn/plan?tab=progress';
/** Below this the readiness card and the subjects stack. */
const SIDE_BY_SIDE = 760;
const READINESS_WIDTH = 300;

function ReadinessCard({ r, wide }: { r: Readiness; wide: boolean }) {
  return (
    <View style={[styles.card, wide && styles.readinessWide]}>
      <Text style={styles.eyebrow}>Exam readiness</Text>
      <Text style={styles.label}>{r.label}</Text>
      {r.summary ? <Text style={styles.body}>{r.summary}</Text> : null}
      <View style={styles.figures}>
        <Text style={styles.figure}>{`${r.coverage}% of topics covered`}</Text>
        {r.passRate == null ? null : <Text style={styles.figure}>{`${r.passRate}% of past papers passed`}</Text>}
      </View>
    </View>
  );
}

function SubjectRow({ s, onFind }: { s: SubjectSkills; onFind: (name: string) => void }) {
  const pct = Math.round((s.mastered / s.total) * 100);
  const body = (
    <>
      <View style={styles.rowHead}>
        <Text style={styles.subject} numberOfLines={1}>
          {s.name}
        </Text>
        <Text style={styles.meta}>{`${s.mastered} of ${s.total} ${s.total === 1 ? 'skill' : 'skills'} mastered`}</Text>
        {s.inLibrary ? <Icon name="arrowRight" size={14} color={Maple.navy} /> : null}
      </View>
      <View style={styles.track} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <View style={[styles.fill, { width: `${pct}%` }]} />
      </View>
      {s.next ? (
        <Text style={styles.meta} numberOfLines={1}>
          {`Next: ${s.next}`}
        </Text>
      ) : null}
    </>
  );
  if (!s.inLibrary) return <View style={styles.row}>{body}</View>;
  return (
    <Pressable onPress={() => onFind(s.name)} style={styles.row} accessibilityRole="button" accessibilityLabel={`Find ${s.name} books`}>
      {body}
    </Pressable>
  );
}

interface SkillReadinessProps {
  skills: SkillsSummary;
  width: number;
  /** Narrows Explore books to a subject. */
  onFind: (subject: string) => void;
}

export function SkillReadiness({ skills, width, onFind }: SkillReadinessProps) {
  const wide = width >= SIDE_BY_SIDE;
  return (
    <View style={styles.section}>
      <SectionHead title="Your skills and exam readiness">
        <Pressable onPress={() => router.push(SKILL_TREE as never)} accessibilityRole="link" accessibilityLabel="Open Skill Tree" style={styles.more}>
          <Text style={styles.moreText}>Open Skill Tree</Text>
          <Icon name="arrowRight" size={14} color={Maple.navy} />
        </Pressable>
      </SectionHead>
      <Text style={styles.note}>From your marked work, weakest subjects first</Text>
      <View style={[styles.layout, wide && styles.layoutWide]}>
        {skills.readiness ? <ReadinessCard r={skills.readiness} wide={wide} /> : null}
        {skills.subjects.length > 0 ? (
          <View style={[styles.card, styles.subjects]}>
            {skills.subjects.map((s) => (
              <SubjectRow key={s.key} s={s} onFind={onFind} />
            ))}
          </View>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: Space.sm },
  note: { ...TypeScale.meta, marginTop: -6, color: Maple.secondary },
  more: { minHeight: ControlHeight.touch, flexDirection: 'row', alignItems: 'center', gap: 6 },
  moreText: { ...TypeScale.label, fontWeight: '600', color: Maple.navy },
  layout: { gap: Space.md },
  layoutWide: { flexDirection: 'row', alignItems: 'flex-start' },
  card: { padding: Space.md, gap: Space.xs, borderRadius: Radii.card, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface },
  readinessWide: { width: READINESS_WIDTH },
  eyebrow: { ...TypeScale.label, fontWeight: '600', color: Maple.blue },
  label: { ...TypeScale.cardTitle, color: Maple.navy },
  body: { ...TypeScale.bodySecondary, color: Maple.body },
  figures: { gap: 4, paddingTop: 4 },
  figure: { ...TypeScale.meta, color: Maple.secondary },
  subjects: { flex: 1, gap: 0, paddingVertical: Space.xs },
  row: { minHeight: ControlHeight.touch, gap: 6, paddingVertical: Space.xs },
  rowHead: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  subject: { ...TypeScale.body, flex: 1, fontWeight: '600', color: Maple.navy },
  meta: { ...TypeScale.meta, color: Maple.secondary },
  track: { height: 4, borderRadius: 2, overflow: 'hidden', backgroundColor: Maple.border },
  fill: { height: 4, borderRadius: 2, backgroundColor: Maple.success },
});
