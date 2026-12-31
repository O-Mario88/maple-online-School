/**
 * "My Skills and Exam Readiness" on My Plan's first tab (Edwin, 25 Dec 2026, moved from the library page): the analytics
 * service's exam readiness beside each subject's skills mastered, weakest first. The plan's own table above gives each
 * subject's progress and next focus, so a next topic is shown here only for a subject that table leaves out.
 */
import { StyleSheet, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Tap, Type } from '@/components/ui';
import { ControlHeight, IconSize, Maple, Radii, Space } from '@/constants/maple';
import type { Readiness, SkillsSummary, SubjectSkills } from '@/lib/mastery/readiness';

import { Bar } from './PlanKit';

const READINESS_WIDTH = 260;

function ReadinessPanel({ r, wide }: { r: Readiness; wide: boolean }) {
  return (
    <View style={[st.readiness, wide && st.readinessWide]}>
      <Type role="meta">Exam readiness</Type>
      <Type role="cardTitle">{r.label}</Type>
      {r.summary ? <Type role="bodySecondary">{r.summary}</Type> : null}
      <Type role="meta">{`${r.coverage}% of topics assessed so far`}</Type>
      {r.passRate == null ? null : <Type role="meta">{`${r.passRate}% of required past papers passed`}</Type>}
    </View>
  );
}

function SubjectRow({ s, first }: { s: SubjectSkills; first: boolean }) {
  return (
    <View style={[st.row, !first && st.rule]}>
      <View style={st.rowHead}>
        <Type role="label" lines={1} style={st.grow}>
          {s.name}
        </Type>
        <Type role="meta">{`${s.mastered} of ${s.total} ${s.total === 1 ? 'skill' : 'skills'} mastered`}</Type>
      </View>
      <View style={st.bar} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Bar value={s.mastered / s.total} color={Maple.successText} height={6} />
      </View>
      {s.next ? <Type role="meta" lines={1}>{`Next: ${s.next}`}</Type> : null}
    </View>
  );
}

function OpenTree({ onPress }: { onPress: () => void }) {
  return (
    <Tap role="button" label="Open My Skill Tree" onPress={onPress} style={st.open} hoverStyle={st.hover}>
      <Type role="label">Open Skill Tree</Type>
      <Icon name="chevronRight" size={IconSize.inline} color={Maple.navy} />
    </Tap>
  );
}

export function PlanReadiness({ skills, wide, onOpenTree }: { skills: SkillsSummary; wide: boolean; onOpenTree: () => void }) {
  return (
    <View style={st.card}>
      <View style={st.head}>
        <View style={st.headIcon}>
          <Icon name="target" size={IconSize.standard} color={Maple.blue} />
        </View>
        <View style={st.grow}>
          <Type role="sectionTitle">My Skills and Exam Readiness</Type>
          <Type role="meta">From your marked work, weakest subjects first.</Type>
        </View>
        {wide ? <OpenTree onPress={onOpenTree} /> : null}
      </View>
      <View style={[st.body, wide && st.bodyWide]}>
        {skills.readiness ? <ReadinessPanel r={skills.readiness} wide={wide} /> : null}
        {skills.subjects.length > 0 ? (
          <View style={wide ? st.grow : undefined}>
            {skills.subjects.map((s, i) => (
              <SubjectRow key={s.key} s={s} first={i === 0} />
            ))}
          </View>
        ) : null}
      </View>
      {wide ? null : <OpenTree onPress={onOpenTree} />}
    </View>
  );
}

const st = StyleSheet.create({
  grow: { flex: 1, minWidth: 0, gap: 2 },
  card: { gap: Space.md, padding: Space.md, borderRadius: Radii.panel, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.white },
  head: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: Space.sm },
  headIcon: { width: Space.xxl, height: Space.xxl, alignItems: 'center', justifyContent: 'center', borderRadius: Radii.card, backgroundColor: Maple.blueSoft },
  open: { alignSelf: 'flex-start', minHeight: ControlHeight.touch, flexDirection: 'row', alignItems: 'center', gap: Space.xs, paddingHorizontal: Space.xs, borderRadius: Radii.control },
  hover: { backgroundColor: Maple.blueSoft },
  body: { gap: Space.md },
  bodyWide: { flexDirection: 'row', alignItems: 'flex-start' },
  readiness: { gap: Space.xs, padding: Space.md, borderRadius: Radii.card, backgroundColor: Maple.blueSoft },
  readinessWide: { width: READINESS_WIDTH },
  row: { gap: Space.xs, paddingVertical: Space.sm },
  rule: { borderTopWidth: 1, borderTopColor: Maple.border },
  rowHead: { flexDirection: 'row', alignItems: 'center', gap: Space.sm },
  bar: { flexDirection: 'row' },
});
