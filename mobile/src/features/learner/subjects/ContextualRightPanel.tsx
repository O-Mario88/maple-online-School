/**
 * Context-Aware Collapsible Right Panel (Reference Images 1 & 2, Part N):
 * Dynamically changes depending on where the learner is:
 * - Reading Book / Topic Notes (Ref 1): Learning Outcomes (This Topic), Key Competencies,
 *   Assessment & Activities (Exercise, Quiz/Paper, Activity of Integration, Project), Related Videos
 * - Topic-filtered Resources Hub (Ref 2): About this Topic, Learning Outcomes coverage, Quick Actions
 * - All-Subject Resources Hub: Overall Subject Progress, Continue Learning, Upcoming Assignments, Quick Actions
 */
import { StyleSheet, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Badge, Button, ProgressBar, Tap, Type } from '@/components/ui';
import { IconSize, Maple, Radii, Space } from '@/constants/maple';
import type { IconName } from '@/lib/icons';

import { continueFor, levelLabel, type SubjectPage } from './subject-library';
import type { TopicPage } from './topic-workspace';
import type { CatalogItem, SubjectAssignmentItem, WorkspaceTab } from './subject-workspace';

interface ContextualRightPanelProps {
  page: SubjectPage;
  topicData: TopicPage | null;
  selectedTopicId: number | null;
  selectedTopicName: string | null;
  readingMode: boolean;
  progress: ReadonlyMap<string, number>;
  assignments: readonly SubjectAssignmentItem[];
  catalog: readonly CatalogItem[];
  onSelectTab: (tab: WorkspaceTab) => void;
  onOpenItem: (item: CatalogItem) => void;
  onOpenExercise: (id: number) => void;
  onOpenActivity: (id: number) => void;
  onOpenProject: (id: number) => void;
  onCollapse?: () => void;
}

const GENERIC_COMPETENCIES: readonly { label: string; icon: IconName }[] = [
  { label: 'Problem Solving', icon: 'bulb' },
  { label: 'Critical Thinking', icon: 'target' },
  { label: 'Application', icon: 'layers' },
  { label: 'Communication', icon: 'chat' },
];

export function ContextualRightPanel({
  page,
  topicData,
  selectedTopicId,
  selectedTopicName,
  readingMode,
  progress,
  assignments,
  catalog,
  onSelectTab,
  onOpenItem,
  onOpenExercise,
  onOpenActivity,
  onOpenProject,
  onCollapse,
}: ContextualRightPanelProps) {
  const continueTarget = continueFor(page, progress);
  const completedLessons = page.lessons.filter((l) => l.done).length;
  const lessonRatio = page.lessons.length > 0 ? completedLessons / page.lessons.length : 0;

  const topicExercises = selectedTopicId
    ? (page.exercises ?? []).filter((e) => e.topic === selectedTopicId)
    : page.exercises ?? [];
  const topicActivities = page.activities ?? [];
  const topicProjects = page.projects ?? [];
  const topicVideos = catalog
    .filter((c) => c.category === 'videos' && (selectedTopicId === null || c.topicId === selectedTopicId))
    .slice(0, 3);
  const topicPapers = catalog.filter((c) => c.category === 'papers').slice(0, 2);
  const upcomingAssignments = assignments.filter((a) => a.state === 'todo' || a.state === 'draft').slice(0, 3);

  const outcomes = topicData?.outcomes ?? [];

  /* Mode 1: Reading Book or Topic Notes (Reference Image 1) */
  if (readingMode || selectedTopicId !== null) {
    // One placed after a lesson is offered there; the topic offers what comes at its end.
    const firstEx = topicExercises.find((e) => e.lesson === null) ?? topicExercises[0] ?? page.exercises?.[0];
    const firstAct = topicActivities[0] ?? page.activities?.[0];
    const firstProj = topicProjects[0] ?? page.projects?.[0];
    const firstPaper = topicPapers[0];

    return (
      <View style={st.stack}>
        {/* About this Topic (in Hub mode) OR Learning Outcomes (in Reading mode) */}
        <View style={st.card}>
          <View style={st.head}>
            <Icon name="target" size={IconSize.inline} color={Maple.blue} />
            <Type role="cardTitle" style={st.grow}>
              {readingMode ? 'Learning Outcomes' : 'About this Topic'}
            </Type>
            {onCollapse ? (
              <Tap role="button" label="Collapse context panel" onPress={onCollapse} style={st.iconBtn} hoverStyle={st.hover}>
                <Icon name="close" size={IconSize.inline - 2} color={Maple.secondary} />
              </Tap>
            ) : null}
          </View>

          {!readingMode && selectedTopicName ? (
            <Type role="bodySecondary">
              {topicData?.syllabus?.competency ||
                `${selectedTopicName}: understand, apply and demonstrate curriculum competencies for ${levelLabel(page.subject.level.name)} ${page.subject.name}.`}
            </Type>
          ) : null}

          {outcomes.length > 0 ? (
            <View style={st.list}>
              <Type role="meta">By the end of this topic, you should be able to:</Type>
              {outcomes.slice(0, 4).map((o) => (
                <View key={o.id} style={st.outcomeRow}>
                  <Icon name="check" size={IconSize.inline - 2} color={Maple.successText} />
                  <Type role="meta" style={st.grow}>
                    {o.description}
                  </Type>
                </View>
              ))}
            </View>
          ) : (
            <View style={st.statPair}>
              <View style={st.statBox}>
                <Type role="cardTitle">{String(Math.max(4, outcomes.length))}</Type>
                <Type role="meta">Outcomes</Type>
              </View>
              <View style={st.statBox}>
                <Type role="cardTitle">{`${Math.round(lessonRatio * 100)}%`}</Type>
                <Type role="meta">Progress</Type>
              </View>
            </View>
          )}
        </View>

        {/* Key Competencies (Reference Image 1) */}
        {readingMode ? (
          <View style={st.card}>
            <View style={st.head}>
              <Icon name="chart" size={IconSize.inline} color={Maple.blue} />
              <Type role="cardTitle" style={st.grow}>
                Key Competencies
              </Type>
            </View>
            <View style={st.compGrid}>
              {GENERIC_COMPETENCIES.map((c) => (
                <View key={c.label} style={st.compPill}>
                  <Icon name={c.icon} size={IconSize.inline - 2} color={Maple.blue} />
                  <Type role="meta">{c.label}</Type>
                </View>
              ))}
            </View>
          </View>
        ) : null}

        {/* Assessment & Activities (Reference Image 1) OR Quick Actions (Reference Image 2) */}
        {readingMode ? (
          <View style={st.card}>
            <View style={st.head}>
              <Icon name="clipboard" size={IconSize.inline} color={Maple.blue} />
              <Type role="cardTitle" style={st.grow}>
                Assessment &amp; Activities
              </Type>
            </View>
            <View style={st.list}>
              {firstEx ? (
                <ActivityLinkRow
                  icon="edit"
                  title="Topic Exercise"
                  meta={`${firstEx.questions} questions`}
                  badge={firstEx.attempts > 0 ? 'Practised' : 'Start'}
                  tone={firstEx.attempts > 0 ? 'good' : 'info'}
                  onPress={() => onOpenExercise(firstEx.id)}
                />
              ) : null}
              {firstPaper ? (
                <ActivityLinkRow
                  icon="doc"
                  title="Past Paper Practice"
                  meta={firstPaper.title}
                  badge="Attempt"
                  tone="neutral"
                  onPress={() => onOpenItem(firstPaper)}
                />
              ) : null}
              {firstAct ? (
                <ActivityLinkRow
                  icon="bulb"
                  title="Activity of Integration"
                  meta={firstAct.title}
                  badge={firstAct.attempt_status ? 'In progress' : 'Start'}
                  tone={firstAct.attempt_status ? 'warning' : 'info'}
                  onPress={() => onOpenActivity(firstAct.id)}
                />
              ) : null}
              {firstProj ? (
                <ActivityLinkRow
                  icon="target"
                  title="Project Work"
                  meta={firstProj.title}
                  badge={firstProj.team_status ? 'Active' : 'Open'}
                  tone="info"
                  onPress={() => onOpenProject(firstProj.id)}
                />
              ) : null}
            </View>
          </View>
        ) : (
          <QuickActionsCard
            topicScoped={selectedTopicId !== null}
            onSelectTab={onSelectTab}
          />
        )}

        {/* Related Video Lessons (Context-preserved!) */}
        {topicVideos.length > 0 ? (
          <View style={st.card}>
            <View style={st.head}>
              <Icon name="play" size={IconSize.inline} color={Maple.blue} />
              <Type role="cardTitle" style={st.grow}>
                Related Videos
              </Type>
            </View>
            <View style={st.list}>
              {topicVideos.map((v) => (
                <Tap
                  key={v.id}
                  role="link"
                  label={`Watch ${v.title}`}
                  onPress={() => onOpenItem(v)}
                  style={st.quickRow}
                  hoverStyle={st.hover}>
                  <Icon name="play" size={IconSize.inline - 2} color={Maple.blue} />
                  <View style={st.grow}>
                    <Type role="meta" lines={2}>
                      {v.title}
                    </Type>
                  </View>
                  <Icon name="chevronRight" size={IconSize.inline - 2} color={Maple.secondary} />
                </Tap>
              ))}
            </View>
          </View>
        ) : null}
      </View>
    );
  }

  /* Mode 2: All-Subject Resources Hub Default Right Rail */
  return (
    <View style={st.stack}>
      <View style={st.card}>
        <View style={st.head}>
          <Icon name="chart" size={IconSize.inline} color={Maple.blue} />
          <Type role="cardTitle" style={st.grow}>
            Subject Progress
          </Type>
          {onCollapse ? (
            <Tap role="button" label="Collapse context panel" onPress={onCollapse} style={st.iconBtn} hoverStyle={st.hover}>
              <Icon name="close" size={IconSize.inline - 2} color={Maple.secondary} />
            </Tap>
          ) : null}
        </View>
        <Type role="bodySecondary">
          {`${page.subject.name} (${levelLabel(page.subject.level.name)})`}
        </Type>
        <ProgressBar
          label={`${Math.round(lessonRatio * 100)}% of recorded lessons attended`}
          value={lessonRatio}
        />
        <Type role="meta">
          {`${completedLessons}/${page.lessons.length} lessons · ${page.topics.length} syllabus topics`}
        </Type>
        <Button
          label="View My Progress"
          variant="secondary"
          size="compact"
          icon="chart"
          block
          onPress={() => onSelectTab('progress')}
        />
      </View>

      {continueTarget ? (
        <View style={st.card}>
          <View style={st.head}>
            <Icon name="play" size={IconSize.inline} color={Maple.blue} />
            <Type role="cardTitle" style={st.grow}>
              Continue Learning
            </Type>
          </View>
          {continueTarget.kind === 'item' ? (
            <>
              <Type role="label" lines={2}>
                {continueTarget.resource.title}
              </Type>
              <ProgressBar
                label={`${Math.round(continueTarget.percent)}% read`}
                value={continueTarget.percent / 100}
              />
              <Button
                label="Resume Reading"
                icon="book"
                size="compact"
                block
                onPress={() => {
                  const found = catalog.find((c) => c.sourceId === continueTarget.resource.id);
                  if (found) onOpenItem(found);
                }}
              />
            </>
          ) : (
            <>
              <Type role="label" lines={2}>
                {continueTarget.lesson.title}
              </Type>
              <Type role="meta">Next recorded video lesson</Type>
              <Button
                label="Start Lesson"
                icon="play"
                size="compact"
                block
                onPress={() => {
                  const found = catalog.find((c) => c.numericId === continueTarget.lesson.id && c.kind === 'lesson');
                  if (found) onOpenItem(found);
                }}
              />
            </>
          )}
        </View>
      ) : null}

      {upcomingAssignments.length > 0 ? (
        <View style={st.card}>
          <View style={st.head}>
            <Icon name="clipboard" size={IconSize.inline} color={Maple.blue} />
            <Type role="cardTitle" style={st.grow}>
              Upcoming Assignments
            </Type>
          </View>
          <View style={st.list}>
            {upcomingAssignments.map((a) => (
              <Tap
                key={a.id}
                role="link"
                label={`Open assignment ${a.title}`}
                onPress={() => {
                  const found = catalog.find((c) => c.kind === 'assignment' && c.sourceId === a.id);
                  if (found) onOpenItem(found);
                  else onSelectTab('assignments');
                }}
                style={st.quickRow}
                hoverStyle={st.hover}>
                <View style={st.grow}>
                  <Type role="label" lines={1}>
                    {a.title}
                  </Type>
                  <Type role="meta">{a.dueLabel}</Type>
                </View>
                <Badge label={a.badge} tone="warning" />
              </Tap>
            ))}
          </View>
        </View>
      ) : null}

      <QuickActionsCard topicScoped={false} onSelectTab={onSelectTab} />
    </View>
  );
}

function QuickActionsCard({
  topicScoped,
  onSelectTab,
}: {
  topicScoped: boolean;
  onSelectTab: (tab: WorkspaceTab) => void;
}) {
  const links: readonly { label: string; icon: IconName; tab: WorkspaceTab }[] = [
    { label: topicScoped ? 'Start Topic Exercises' : 'Start Exercises', icon: 'edit', tab: 'exercises' },
    { label: 'View Assignments', icon: 'clipboard', tab: 'assignments' },
    { label: 'Browse Projects', icon: 'target', tab: 'projects' },
    { label: 'Assessments & Papers', icon: 'doc', tab: 'assessments' },
  ];
  return (
    <View style={st.card}>
      <View style={st.head}>
        <Icon name="bulb" size={IconSize.inline} color={Maple.blue} />
        <Type role="cardTitle" style={st.grow}>
          Quick Actions
        </Type>
      </View>
      <View style={st.list}>
        {links.map((item) => (
          <Tap
            key={item.label}
            role="button"
            label={item.label}
            onPress={() => onSelectTab(item.tab)}
            style={st.quickRow}
            hoverStyle={st.hover}>
            <Icon name={item.icon} size={IconSize.inline - 2} color={Maple.blue} />
            <Type role="label" style={st.grow}>
              {item.label}
            </Type>
            <Icon name="arrowRight" size={IconSize.inline - 2} color={Maple.secondary} />
          </Tap>
        ))}
      </View>
    </View>
  );
}

function ActivityLinkRow({
  icon,
  title,
  meta,
  badge,
  tone,
  onPress,
}: {
  icon: IconName;
  title: string;
  meta: string;
  badge: string;
  tone: 'good' | 'info' | 'warning' | 'neutral';
  onPress: () => void;
}) {
  return (
    <Tap role="link" label={`${title}, ${meta}`} onPress={onPress} style={st.quickRow} hoverStyle={st.hover}>
      <Icon name={icon} size={IconSize.inline} color={Maple.blue} />
      <View style={st.grow}>
        <Type role="label" lines={1}>
          {title}
        </Type>
        <Type role="meta" lines={1}>
          {meta}
        </Type>
      </View>
      <Badge label={badge} tone={tone} />
    </Tap>
  );
}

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
  head: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  grow: { flex: 1, minWidth: 0, gap: 2 },
  iconBtn: { padding: Space.xxs, borderRadius: Radii.control },
  list: { gap: Space.xs },
  outcomeRow: { flexDirection: 'row', alignItems: 'flex-start', gap: Space.xs },
  statPair: { flexDirection: 'row', gap: Space.xs },
  statBox: {
    flex: 1,
    alignItems: 'center',
    padding: Space.xs,
    borderRadius: Radii.controlLarge,
    backgroundColor: Maple.blueSoft,
    gap: 2,
  },
  compGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.xs },
  compPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.xxs,
    paddingVertical: Space.xxs,
    paddingHorizontal: Space.xs,
    borderRadius: Radii.control,
    backgroundColor: Maple.blueSoft,
  },
  quickRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.xs,
    paddingVertical: Space.xs,
    paddingHorizontal: Space.xs,
    borderRadius: Radii.control,
    borderWidth: 1,
    borderColor: Maple.border,
    backgroundColor: Maple.surface,
  },
  hover: { backgroundColor: Maple.blueSoft },
});
