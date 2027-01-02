/** What a squad made from a live class is there to talk about: the lesson, and what the teacher asked in it (approved by Edwin, 2 January 2027). */
import { router } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { ui } from '@/features/learner/activity/page-style';
import { PageButton } from '@/features/learner/activity/parts';
import { lessonHref } from '@/features/learner/course/course-data';
import { dayMonthYear, schoolDay } from '@/lib/format/dates';

import type { FromClass } from './useSquad';

export const classDay = (at: string, now: Date = new Date()): string => (schoolDay(at) === schoolDay(now) ? 'today' : `on ${dayMonthYear(at)}`);

export function MainDiscussion({ from, phone }: { from: FromClass | null | undefined; phone: boolean }) {
  if (!from) return null;
  const lesson = from.lesson_id;
  return (
    <View style={[styles.strip, phone && styles.column]}>
      <View style={[ui.stackTight, !phone && ui.grow]}>
        <Text style={styles.label}>{`Main discussion, from your live class ${classDay(from.at)}`}</Text>
        <Text style={ui.title} accessibilityRole="header">
          {from.title}
        </Text>
        {from.question ? <Text style={ui.text}>{`Your teacher asked: “${from.question}”`}</Text> : null}
      </View>
      {lesson === null ? null : <PageButton look="quiet" label="Watch the class" onPress={() => router.push(lessonHref(lesson))} />}
    </View>
  );
}

const styles = StyleSheet.create({
  strip: { flexDirection: 'row', alignItems: 'center', gap: Space.md, padding: Space.md, borderRadius: Radii.card, borderWidth: 1, borderColor: Maple.blueLine, backgroundColor: Maple.blueSoft },
  column: { flexDirection: 'column', alignItems: 'stretch', gap: Space.sm },
  label: { ...TypeScale.label, fontWeight: '600', color: Maple.secondary },
});
