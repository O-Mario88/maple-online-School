/**
 * The Skills view of a learner's Progress page (docs/curriculum-cbc.md, 7c; specification §51): the generic skills a
 * teacher's assessment of their activities gives evidence of, with the levels and feedback from each, and activities
 * not yet done that build the skill. Never a score, and never from time spent: a skill appears only with assessed work.
 */
import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { Body, Card, EmptyState, Row } from '@/components/ui';
import { Space } from '@/constants/maple';
import { type GenericSkill, KIND_LABELS, skillLevelsLine, workHref } from '@/lib/curriculum/progress';
import { dayMonthYear } from '@/lib/format/dates';

const SKILLS_NOTE = 'Built from your teachers’ assessments of your activities: the levels they gave and what they wrote. Maple never scores a skill.';

export function ProgressSkills({ skills }: { skills: GenericSkill[] }) {
  if (skills.length === 0) {
    return (
      <EmptyState
        icon="bulb"
        title="No assessed skills yet"
        body="Generic skills such as critical thinking appear here once a teacher assesses an Activity of Integration, project or practical that builds them."
      />
    );
  }
  // A column of their own, so a lone card keeps its height rather than growing to fill the page.
  return (
    <View style={st.list}>
      <Body muted>{SKILLS_NOTE}</Body>
      {skills.map((s) => (
        <Card key={s.id} title={s.name} subtitle={s.summary || undefined} icon="bulb">
          {s.evidence.map((e) => (
            <Row
              key={e.activity_id}
              icon="check"
              title={`${e.title} · ${KIND_LABELS[e.kind] ?? 'Activity'}`}
              detail={[skillLevelsLine(e.levels), e.feedback ? `“${e.feedback}”` : '', [e.by, e.at ? dayMonthYear(e.at) : ''].filter(Boolean).join(', ')].filter(Boolean).join(' · ')}
              onPress={() => router.push(workHref(e.kind, e.subject_key, e.activity_id))}
            />
          ))}
          {s.next.length > 0 ? <Body muted>Activities that build this skill</Body> : null}
          {s.next.map((n) => (
            <Row key={`next-${n.id}`} icon="arrowRight" title={n.title} detail={KIND_LABELS[n.kind ?? 'integration'] ?? 'Activity'} onPress={() => router.push(workHref(n.kind ?? 'integration', n.subject_key, n.id))} />
          ))}
        </Card>
      ))}
    </View>
  );
}

const st = StyleSheet.create({ list: { gap: Space.md } });
