/**
 * Collapsible Left Curriculum Structure panel (Reference Images 1 & 2):
 * - "All Terms & Topics" action to restore the complete subject catalogue
 * - Expandable/collapsible Term 1, Term 2, Term 3 accordions from verified curriculum data
 * - Meaningful topic completion markers (never marked complete just from opening a book)
 * - Bottom "Curriculum Reference" card opening the national curriculum's structure (/curriculum)
 */
import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Button, Tap, Type } from '@/components/ui';
import { IconSize, Maple, Radii, Space } from '@/constants/maple';
import { SCHOOL_CHOICE_LABEL } from '@/lib/curriculum/topic-choice';

import { onTopic, plural, type SubjectPage, topicStatus } from './subject-library';
import { StatusMark, statusLabel } from './SubjectShelves';
import type { TermGroup, TopicTerm } from './subject-workspace';

interface CurriculumTreePanelProps {
  page: SubjectPage;
  termGroups: readonly TermGroup[];
  selectedTerm: 1 | 2 | 3 | null;
  selectedTopicId: number | null;
  onSelectAll: () => void;
  onSelectTerm: (term: 1 | 2 | 3) => void;
  onSelectTopic: (topicId: number, term: TopicTerm) => void;
  onCollapse?: () => void;
}

export function CurriculumTreePanel({
  page,
  termGroups,
  selectedTerm,
  selectedTopicId,
  onSelectAll,
  onSelectTerm,
  onSelectTopic,
  onCollapse,
}: CurriculumTreePanelProps) {
  // Term 1 and the topics with no term start open.
  const [expanded, setExpanded] = useState<Readonly<Record<string, boolean>>>({ '1': true, topics: true });
  const isAll = selectedTerm === null && selectedTopicId === null;
  const hasTerms = termGroups.some((g) => g.term !== null);
  const allLabel = hasTerms ? 'All Terms & Topics' : 'All Topics';

  const toggleGroup = (key: string) => {
    setExpanded((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  return (
    <View style={st.stack}>
      <View style={st.card}>
        <View style={st.head}>
          <Type role="cardTitle" style={st.grow}>
            Curriculum Structure
          </Type>
          {onCollapse ? (
            <Tap
              role="button"
              label="Collapse curriculum structure"
              onPress={onCollapse}
              style={st.iconBtn}
              hoverStyle={st.hover}>
              <Icon name="panelLeftClose" size={IconSize.inline} color={Maple.secondary} />
            </Tap>
          ) : null}
        </View>

        {/* Restore full subject scope (All Terms & Topics) */}
        <Tap
          role="button"
          selected={isAll}
          label={hasTerms ? 'All Terms and Topics' : 'All Topics'}
          onPress={onSelectAll}
          style={[st.allRow, isAll && st.allRowOn]}
          hoverStyle={st.hover}>
          <Icon name="layers" size={IconSize.inline} color={isAll ? Maple.blue : Maple.secondary} />
          <View style={st.grow}>
            <Type role="label">{allLabel}</Type>
            <Type role="meta">{plural(page.topics.length, 'topic', 'topics')}</Type>
          </View>
        </Tap>

        {/* The syllabus's terms, then any topics it gives no term */}
        {termGroups.length === 0 ? (
          <Type role="bodySecondary">Topics appear here once verified for this class and subject.</Type>
        ) : (
          <View style={st.terms}>
            {termGroups.map((group) => {
              const { term } = group;
              const key = term === null ? 'topics' : String(term);
              const isOpen = Boolean(expanded[key]) || (term !== null && selectedTerm === term) || group.topics.some((t) => t.id === selectedTopicId);
              const termSelected = term !== null && selectedTerm === term && selectedTopicId === null;
              const groupHead = (
                <>
                  <Icon name={term === null ? 'layers' : 'calendar'} size={IconSize.inline} color={Maple.blue} />
                  <View style={st.grow}>
                    <Type role="label">{group.label}</Type>
                    <Type role="meta">{`(${plural(group.topics.length, 'Topic', 'Topics')})`}</Type>
                  </View>
                </>
              );
              return (
                <View key={key} style={st.termBlock}>
                  <View style={[st.termRow, termSelected && st.termRowOn]}>
                    {/* Only a real term filters; the topics with no term are just listed. */}
                    {term === null ? (
                      <View style={st.termMain}>{groupHead}</View>
                    ) : (
                      <Tap
                        role="button"
                        selected={termSelected}
                        label={`Filter ${group.label} (${group.topics.length} topics)`}
                        onPress={() => {
                          setExpanded((prev) => ({ ...prev, [key]: true }));
                          onSelectTerm(term);
                        }}
                        style={st.termMain}
                        hoverStyle={st.hover}>
                        {groupHead}
                      </Tap>
                    )}
                    <Tap
                      role="button"
                      label={isOpen ? `Collapse ${group.label}` : `Expand ${group.label}`}
                      onPress={() => toggleGroup(key)}
                      style={st.iconBtn}
                      hoverStyle={st.hover}>
                      <Icon
                        name={isOpen ? 'chevronUp' : 'chevronDown'}
                        size={IconSize.inline}
                        color={Maple.secondary}
                      />
                    </Tap>
                  </View>

                  {isOpen ? (
                    <View style={st.topicList}>
                      {group.topics.map((t) => {
                        const active = selectedTopicId === t.id;
                        const status = topicStatus(page, t.id);
                        const on = onTopic(page, t.id);
                        const count = on.lessons.length + on.resources.length;
                        return (
                          <Tap
                            key={t.id}
                            role="link"
                            selected={active}
                            label={`Topic ${t.number}: ${t.name}${t.school_choice ? `, ${SCHOOL_CHOICE_LABEL}` : ''}, ${statusLabel(status)}`}
                            onPress={() => onSelectTopic(t.id, group.term)}
                            style={[st.topicRow, active && st.topicRowOn]}
                            hoverStyle={st.hover}>
                            <View style={[st.dot, active && st.dotActive]} />
                            <View style={st.grow}>
                              <Type role={active ? 'label' : 'bodySecondary'} lines={2}>
                                {t.name}
                              </Type>
                              {count > 0 ? (
                                <Type role="meta">{plural(count, 'resource', 'resources')}</Type>
                              ) : null}
                            </View>
                            <StatusMark status={status} />
                          </Tap>
                        );
                      })}
                    </View>
                  ) : null}
                </View>
              );
            })}
          </View>
        )}
      </View>

      {/* Curriculum Reference Card (Reference Images 1 & 2) */}
      <View style={st.card}>
        <View style={st.refHead}>
          <View style={st.refIcon}>
            <Icon name="doc" size={IconSize.inline} color={Maple.blue} />
          </View>
          <View style={st.grow}>
            <Type role="label">Curriculum Reference</Type>
            <Type role="meta">
              {`See where ${page.subject.level.name} ${page.subject.name} sits in the national curriculum.`}
            </Type>
          </View>
        </View>
        <Button
          label="Open the Curriculum"
          variant="secondary"
          size="compact"
          icon="book"
          block
          onPress={() => router.push('/curriculum')}
        />
      </View>
    </View>
  );
}

const DOT_SIZE = 7;

const st = StyleSheet.create({
  stack: { gap: Space.sm },
  card: {
    backgroundColor: Maple.white,
    borderWidth: 1,
    borderColor: Maple.border,
    borderRadius: Radii.panel,
    padding: Space.sm,
    gap: Space.xs,
  },
  head: { flexDirection: 'row', alignItems: 'center', gap: Space.xs, paddingHorizontal: Space.xxs },
  grow: { flex: 1, minWidth: 0, gap: 2 },
  iconBtn: { padding: Space.xxs, borderRadius: Radii.control },
  allRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.xs,
    paddingVertical: Space.xs,
    paddingHorizontal: Space.sm,
    borderRadius: Radii.controlLarge,
    borderWidth: 1,
    borderColor: Maple.border,
    backgroundColor: Maple.surface,
  },
  allRowOn: { backgroundColor: Maple.blueSoft, borderColor: Maple.blueLine },
  terms: { gap: Space.xs },
  termBlock: { gap: Space.xxs },
  termRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: Radii.controlLarge,
    borderWidth: 1,
    borderColor: Maple.border,
    backgroundColor: Maple.surface,
    paddingRight: Space.xxs,
  },
  termRowOn: { backgroundColor: Maple.blueSoft, borderColor: Maple.blueLine },
  termMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.xs,
    paddingVertical: Space.xs,
    paddingHorizontal: Space.sm,
    borderRadius: Radii.controlLarge,
  },
  topicList: { gap: 2, paddingLeft: Space.xs },
  topicRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.xs,
    paddingVertical: Space.xs,
    paddingHorizontal: Space.xs,
    borderRadius: Radii.control,
  },
  topicRowOn: { backgroundColor: Maple.blueSoft },
  dot: { width: DOT_SIZE, height: DOT_SIZE, borderRadius: Radii.pill, backgroundColor: Maple.faint },
  dotActive: { backgroundColor: Maple.blue },
  refHead: { flexDirection: 'row', alignItems: 'flex-start', gap: Space.xs },
  refIcon: {
    width: Space.xl,
    height: Space.xl,
    borderRadius: Radii.control,
    backgroundColor: Maple.blueSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hover: { backgroundColor: Maple.blueSoft },
});
