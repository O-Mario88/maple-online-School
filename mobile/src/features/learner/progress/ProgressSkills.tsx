/**
 * The Generic Skills view of a learner's Progress page (docs/curriculum-cbc.md, 7c; specification §51):
 * Displays generic skills evidenced by teacher-assessed Activities of Integration, projects
 * and practicals (never scored as a percentage; never inferred from reading time).
 */
import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Badge, EmptyState, Row, Type } from '@/components/ui';
import { IconSize, Maple, Radii, Space } from '@/constants/maple';
import { type GenericSkill, KIND_LABELS, skillLevelsLine, workHref } from '@/lib/curriculum/progress';
import { dayMonthYear } from '@/lib/format/dates';

const SKILLS_NOTE =
  'Built from your teachers’ assessments of your activities: the formative levels they gave and what they wrote. Maple never scores a generic skill.';

export function ProgressSkills({ skills }: { skills: GenericSkill[] }) {
  if (skills.length === 0) {
    return (
      <EmptyState
        icon="bulb"
        title="No assessed generic skills yet"
        body="Generic skills such as critical thinking, creativity and communication appear here once a teacher assesses an Activity of Integration, project or practical that builds them."
      />
    );
  }
  return (
    <View style={st.list}>
      <View style={st.banner}>
        <Icon name="bulb" size={IconSize.inline} color={Maple.blue} />
        <Type role="meta" style={st.grow}>
          {SKILLS_NOTE}
        </Type>
      </View>

      {skills.map((s) => (
        <View key={s.id} style={st.card}>
          <View style={st.head}>
            <View style={st.iconTile}>
              <Icon name="bulb" size={IconSize.standard} color={Maple.blue} />
            </View>
            <View style={st.grow}>
              <Type role="sectionTitle">{s.name}</Type>
              {s.summary ? <Type role="bodySecondary">{s.summary}</Type> : null}
            </View>
            <Badge
              label={`${s.evidence.length} ${s.evidence.length === 1 ? 'evidence item' : 'evidence items'}`}
              tone="info"
            />
          </View>

          <View style={st.block}>
            {s.evidence.map((e) => (
              <Row
                key={e.activity_id}
                icon="check"
                title={`${e.title} · ${KIND_LABELS[e.kind] ?? 'Activity'}`}
                detail={[
                  skillLevelsLine(e.levels),
                  e.feedback ? `“${e.feedback}”` : '',
                  [e.by, e.at ? dayMonthYear(e.at) : ''].filter(Boolean).join(', '),
                ]
                  .filter(Boolean)
                  .join(' · ')}
                onPress={() => router.push(workHref(e.kind, e.subject_key, e.activity_id))}
              />
            ))}
          </View>

          {s.next.length > 0 ? (
            <View style={st.nextBlock}>
              <Type role="label">Activities that build this skill</Type>
              {s.next.map((n) => (
                <Row
                  key={`next-${n.id}`}
                  icon="arrowRight"
                  title={n.title}
                  detail={KIND_LABELS[n.kind ?? 'integration'] ?? 'Activity'}
                  onPress={() => router.push(workHref(n.kind ?? 'integration', n.subject_key, n.id))}
                />
              ))}
            </View>
          ) : null}
        </View>
      ))}
    </View>
  );
}

const st = StyleSheet.create({
  list: { gap: Space.md },
  grow: { flex: 1, minWidth: 0, gap: 2 },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.xs,
    paddingVertical: Space.xs,
    paddingHorizontal: Space.md,
    borderRadius: Radii.card,
    borderWidth: 1,
    borderColor: Maple.blueLine,
    backgroundColor: Maple.blueSoft,
  },
  card: {
    backgroundColor: Maple.white,
    borderWidth: 1,
    borderColor: Maple.border,
    borderRadius: Radii.panel,
    padding: Space.md,
    gap: Space.sm,
  },
  head: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: Space.sm },
  iconTile: {
    width: Space.xxl,
    height: Space.xxl,
    borderRadius: Radii.card,
    backgroundColor: Maple.blueSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  block: { borderTopWidth: 1, borderTopColor: Maple.border, paddingTop: Space.xs },
  nextBlock: {
    gap: Space.xs,
    padding: Space.sm,
    borderRadius: Radii.card,
    backgroundColor: Maple.surface,
    borderWidth: 1,
    borderColor: Maple.border,
  },
});
