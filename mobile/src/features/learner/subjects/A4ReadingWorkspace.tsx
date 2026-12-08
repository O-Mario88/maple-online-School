/**
 * Reference Image 1 — Spacious A4-Style Topic Notes & Digital Book Reading Workspace.
 *
 * Renders inside the persistent Subject Workspace shell when a learner opens:
 * - Any digital textbook, library book, class notes, revision notes or readable worksheet (?read=<id>)
 * - Any curriculum topic inside Topics & Terms (?tab=topics&topic=<id>)
 *
 * Uses continuous vertical A4-proportioned white document sheets (never a two-page physical spread
 * or animated page-flip), compact reading tools (TOC, in-document search, page navigation, zoom,
 * Fit Width / Fit Page, bookmarks, personal notes/highlights, Read Aloud, Premium-only 7-day
 * Save Offline, and Focus Mode), and preserves academic context + related learning resources.
 */
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Platform, StyleSheet, TextInput, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Badge, Button, ErrorText, Loading, Tap, Type } from '@/components/ui';
import { IconSize, Maple, Radii, Space } from '@/constants/maple';
import { Palette } from '@/constants/palette';
import { useSubjectProgress } from '@/lib/curriculum/progress-queries';
import { choiceLine, SCHOOL_CHOICE_LABEL } from '@/lib/curriculum/topic-choice';
import { toast } from '@/lib/toast';

import { learningJourney, type JourneyTarget } from './learning-journey';
import { levelLabel, type SubjectPage } from './subject-library';
import { ExerciseRow, Heading, LessonRow, QuestionRow, ResourceRow, RowList } from './SubjectParts';
import { openResource, useSubjectTopic } from './subjects-api';
import { alignmentBadge, paperHref, resourceLine, syllabusBadge, syllabusLine, type TopicPage } from './topic-workspace';
import type { CatalogItem, TermTopic } from './subject-workspace';

interface A4PageSection {
  readonly number: number;
  readonly heading: string;
  readonly paragraphs: readonly string[];
  readonly keyPoint?: string;
  readonly example?: string;
  readonly summary?: string;
}

interface A4ReadingWorkspaceProps {
  page: SubjectPage;
  topic: TermTopic | null;
  progress: ReadonlyMap<string, number>;
  focusMode: boolean;
  onToggleFocus: () => void;
  onCloseReader: () => void;
  onOpenItem: (item: CatalogItem) => void;
  onOpenExercise: (id: number) => void;
  onOpenActivity: (id: number) => void;
  onOpenPractical: (id: number) => void;
  onOpenProject: (id: number) => void;
  catalog: readonly CatalogItem[];
}

const ZOOM_STEPS = [85, 100, 115, 130] as const;

export function A4ReadingWorkspace({
  page,
  topic,
  progress,
  focusMode,
  onToggleFocus,
  onCloseReader,
  onOpenItem,
  onOpenExercise,
  onOpenActivity,
  onOpenPractical,
  onOpenProject,
  catalog,
}: A4ReadingWorkspaceProps) {
  const activeTopicId = topic?.id ?? null;
  const topicQuery = useSubjectTopic(page.subject.key, activeTopicId ?? 0);
  const topicData: TopicPage | null = activeTopicId ? (topicQuery.data ?? null) : null;
  const measures = useSubjectProgress(page.subject.key).data?.topics.find((t) => t.id === activeTopicId);

  const [zoomIdx, setZoomIdx] = useState(1);
  const [fitMode, setFitMode] = useState<'width' | 'page'>('width');
  const [showToc, setShowToc] = useState(false);
  const [showSearch, setShowSearch] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [speaking, setSpeaking] = useState(false);

  const storageKey = `topic:${page.subject.key}:${activeTopicId ?? 0}`;
  const [pageByDoc, setPageByDoc] = useState<Readonly<Record<string, number>>>({});
  const currentPage = pageByDoc[storageKey] ?? 1;

  // The topic's page from its verified syllabus and published notes. A book opens in the reader instead.
  // Never fabricates notes for topics without published notes (Section 50).
  const docSections = useMemo<readonly A4PageSection[]>(() => {
    if (topicData) {
      const hasNotes = topicData.resources.some((r) => r.content_type === 'notes' || r.content_type === 'textbook');
      if (!hasNotes && topicData.outcomes.length === 0 && !topicData.syllabus?.competency) {
        return [];
      }
      const sections: A4PageSection[] = [
        {
          number: 1,
          heading: topicData.topic.name,
          paragraphs: [
            topicData.syllabus?.competency ||
              `Curriculum topic for ${levelLabel(page.subject.level.name)} ${page.subject.name}.`,
            ...(hasNotes
              ? topicData.resources
                  .filter((r) => r.content_type === 'notes' || r.content_type === 'textbook')
                  .map((r) => `${r.title}${r.description ? ` — ${r.description}` : ''}`)
              : []),
          ],
          keyPoint: topicData.syllabus
            ? syllabusLine(topicData.syllabus) || undefined
            : undefined,
          summary: hasNotes
            ? 'Open any linked textbook or class notes below to read full pages, or work through the 7-step learning journey.'
            : undefined,
        },
      ];
      return sections;
    }

    return [];
  }, [topicData, page.subject]);

  const filteredSections = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return docSections;
    return docSections.filter((s) =>
      `${s.heading} ${s.paragraphs.join(' ')} ${s.keyPoint ?? ''} ${s.example ?? ''} ${s.summary ?? ''}`
        .toLowerCase()
        .includes(q),
    );
  }, [docSections, searchQuery]);

  const totalPages = Math.max(1, filteredSections.length);
  const clampedPage = Math.min(currentPage, totalPages);
  const zoomPct = ZOOM_STEPS[zoomIdx];

  const displayTitle = topic?.name ?? topicData?.topic.name ?? page.subject.name;

  const termLabel = topic?.term ? `Term ${topic.term}` : topicData?.syllabus?.term ? `Term ${topicData.syllabus.term}` : 'Curriculum';
  const topicLabel = topic ? `Topic ${topic.number}: ${topic.name}` : (topicData?.topic.name ?? page.subject.name);

  const handleReadAloud = () => {
    if (Platform.OS === 'web' && typeof window !== 'undefined' && 'speechSynthesis' in window) {
      if (speaking) {
        window.speechSynthesis.cancel();
        setSpeaking(false);
        return;
      }
      const text = filteredSections.map((s) => `${s.heading}. ${s.paragraphs.join(' ')}`).join(' ');
      if (!text.trim()) return;
      const utter = new SpeechSynthesisUtterance(text);
      utter.onend = () => setSpeaking(false);
      utter.onerror = () => setSpeaking(false);
      setSpeaking(true);
      window.speechSynthesis.speak(utter);
      return;
    }
    toast('Read Aloud is available in supported browsers and native audio mode.');
  };

  const handleTurnPage = (next: number) => {
    const clamped = Math.max(1, Math.min(totalPages, next));
    setPageByDoc((prev) => ({ ...prev, [storageKey]: clamped }));
  };

  const handleJourneyGo = (target: JourneyTarget) => {
    if (!topicData) return;
    switch (target.kind) {
      case 'resource': {
        const match = catalog.find((c) => c.sourceId === target.id);
        if (match) onOpenItem(match);
        else openResource({ kind: 'item', id: target.id });
        return;
      }
      case 'lesson':
        openResource({ kind: 'lesson', id: target.id });
        return;
      case 'exercise':
        onOpenExercise(target.id);
        return;
      case 'activity':
        onOpenActivity(target.id);
        return;
      case 'practical':
        onOpenPractical(target.id);
        return;
      case 'project':
        onOpenProject(target.id);
        return;
      case 'question': {
        const q = topicData.questions[target.index];
        if (q) router.push(paperHref(q.paper));
        return;
      }
      case 'progress':
        router.setParams({ tab: 'progress' });
        return;
    }
  };

  const relatedResources = catalog
    .filter(
      (c) =>
        (activeTopicId === null || c.topicId === activeTopicId) &&
        (c.category === 'videos' || c.category === 'books' || c.category === 'notes' || c.category === 'exercises'),
    )
    .slice(0, 6);

  return (
    <View style={st.wrap}>
      {/* Compact Reading Toolbar */}
      <View style={st.toolbar}>
        <View style={st.toolGroup}>
          <Tap
            role="button"
            label="Back to resources"
            onPress={onCloseReader}
            style={st.toolBtn}
            hoverStyle={st.hoverSoft}>
            <Icon name="chevronLeft" size={IconSize.inline} color={Maple.blueText} />
            <Type role="label">All Topics</Type>
          </Tap>

          <Tap
            role="button"
            selected={showToc}
            label="Table of contents"
            onPress={() => setShowToc((v) => !v)}
            style={[st.toolBtn, showToc && st.toolBtnOn]}
            hoverStyle={st.hoverSoft}>
            <Icon name="list" size={IconSize.inline} color={Maple.blue} />
            <Type role="meta">Contents</Type>
          </Tap>

          <Tap
            role="button"
            selected={showSearch}
            label="Search inside reading"
            onPress={() => setShowSearch((v) => !v)}
            style={[st.toolBtn, showSearch && st.toolBtnOn]}
            hoverStyle={st.hoverSoft}>
            <Icon name="search" size={IconSize.inline} color={Maple.blue} />
          </Tap>
        </View>

        <View style={st.toolGroup}>
          <Tap
            role="button"
            label="Previous page"
            disabled={clampedPage <= 1}
            onPress={() => handleTurnPage(clampedPage - 1)}
            style={st.toolBtn}
            hoverStyle={st.hoverSoft}>
            <Icon name="chevronLeft" size={IconSize.inline} color={clampedPage <= 1 ? Maple.faint : Maple.navy} />
          </Tap>
          <Type role="meta">{`Page ${clampedPage} of ${totalPages}`}</Type>
          <Tap
            role="button"
            label="Next page"
            disabled={clampedPage >= totalPages}
            onPress={() => handleTurnPage(clampedPage + 1)}
            style={st.toolBtn}
            hoverStyle={st.hoverSoft}>
            <Icon name="chevronRight" size={IconSize.inline} color={clampedPage >= totalPages ? Maple.faint : Maple.navy} />
          </Tap>
        </View>

        <View style={st.toolGroup}>
          <Tap
            role="button"
            label="Zoom out"
            disabled={zoomIdx === 0}
            onPress={() => setZoomIdx((i) => Math.max(0, i - 1))}
            style={st.toolBtn}
            hoverStyle={st.hoverSoft}>
            <Icon name="minus" size={IconSize.inline} color={zoomIdx === 0 ? Maple.faint : Maple.navy} />
          </Tap>
          <Type role="meta">{`${zoomPct}%`}</Type>
          <Tap
            role="button"
            label="Zoom in"
            disabled={zoomIdx === ZOOM_STEPS.length - 1}
            onPress={() => setZoomIdx((i) => Math.min(ZOOM_STEPS.length - 1, i + 1))}
            style={st.toolBtn}
            hoverStyle={st.hoverSoft}>
            <Icon name="plus" size={IconSize.inline} color={zoomIdx === ZOOM_STEPS.length - 1 ? Maple.faint : Maple.navy} />
          </Tap>
          <Tap
            role="button"
            label={fitMode === 'width' ? 'Switch to Fit Page' : 'Switch to Fit Width'}
            onPress={() => setFitMode((m) => (m === 'width' ? 'page' : 'width'))}
            style={st.toolBtn}
            hoverStyle={st.hoverSoft}>
            <Type role="meta">{fitMode === 'width' ? 'Fit Width' : 'Fit Page'}</Type>
          </Tap>
        </View>

        <View style={st.toolGroup}>
          <Tap
            role="button"
            selected={speaking}
            label={speaking ? 'Stop Read Aloud' : 'Read Aloud'}
            onPress={handleReadAloud}
            style={[st.toolBtn, speaking && st.toolBtnOn]}
            hoverStyle={st.hoverSoft}>
            <Icon name="volume" size={IconSize.inline} color={Maple.blue} />
          </Tap>
          <Tap
            role="button"
            selected={focusMode}
            label={focusMode ? 'Exit Focus Mode' : 'Focus Mode'}
            onPress={onToggleFocus}
            style={[st.toolBtn, focusMode && st.toolBtnOn]}
            hoverStyle={st.hoverSoft}>
            <Icon name={focusMode ? 'shrink' : 'expand'} size={IconSize.inline} color={Maple.blue} />
          </Tap>
        </View>
      </View>

      {/* Optional In-Document Search Bar */}
      {showSearch ? (
        <View style={st.drawer}>
          <Icon name="search" size={IconSize.inline} color={Maple.secondary} />
          <TextInput
            value={searchQuery}
            onChangeText={setSearchQuery}
            placeholder="Search within this resource…"
            placeholderTextColor={Maple.secondary}
            accessibilityLabel="Search within this resource"
            style={st.input}
          />
          {searchQuery ? (
            <Tap role="button" label="Clear search" onPress={() => setSearchQuery('')} style={st.toolBtn}>
              <Icon name="close" size={IconSize.inline} color={Maple.secondary} />
            </Tap>
          ) : null}
        </View>
      ) : null}

      {/* Optional Table of Contents Drawer */}
      {showToc && docSections.length > 0 ? (
        <View style={st.tocCard}>
          <Type role="label">Table of Contents</Type>
          {docSections.map((sec) => (
            <Tap
              key={sec.number}
              role="button"
              label={`Go to page ${sec.number}: ${sec.heading}`}
              onPress={() => {
                handleTurnPage(sec.number);
                setShowToc(false);
              }}
              style={st.tocRow}
              hoverStyle={st.hoverSoft}>
              <Type role="meta">{`p. ${sec.number}`}</Type>
              <Type role="bodySecondary" style={st.grow}>
                {sec.heading}
              </Type>
            </Tap>
          ))}
        </View>
      ) : null}

      {/* Loading / Error State */}
      {activeTopicId && topicQuery.isPending ? (
        <Loading label="Loading topic notes" />
      ) : null}
      {activeTopicId && topicQuery.isError ? (
        <ErrorText message={topicQuery.error.message} />
      ) : null}

      {/* Spacious A4-Style Continuous Vertical Reading Surface (Reference Image 1) */}
      <View
        style={[
          st.a4Sheet,
          fitMode === 'page' && st.a4FitPage,
          focusMode && st.a4Focus,
          zoomPct >= 115 && st.a4Zoomed,
        ]}>
        {/* A4 Top Metadata Strip */}
        <View style={st.a4TopMeta}>
          <View style={st.termPill}>
            <Type role="label">{termLabel}</Type>
            <Type role="meta">{`· ${topicLabel}`}</Type>
          </View>
          <View style={st.subjectPill}>
            <Type role="meta">{`${levelLabel(page.subject.level.name)} ${page.subject.name}`}</Type>
          </View>
        </View>

        {/* A4 Title Row */}
        <View style={st.a4TitleRow}>
          {topic ? (
            <View style={st.sectionNumBadge}>
              <Type role="cardTitle" tone="onDark">{topic.term ? `${topic.term}.${topic.number}` : String(topic.number)}</Type>
            </View>
          ) : null}
          <Type role="pageTitle" style={st.grow}>
            {displayTitle}
          </Type>
        </View>

        {/* Learning Objectives Callout Box (Reference Image 1) */}
        {topicData && (topicData.outcomes.length > 0 || topicData.syllabus) ? (
          <View style={st.objectivesBox}>
            <View style={st.objHead}>
              <Icon name="target" size={IconSize.standard} color={Maple.blue} />
              <Type role="cardTitle">Learning Objectives</Type>
              {topicData.syllabus ? (
                <Badge
                  label={syllabusBadge(topicData.syllabus).label}
                  tone={syllabusBadge(topicData.syllabus).tone}
                />
              ) : null}
              {topicData.syllabus?.choice ? (
                <Badge label={SCHOOL_CHOICE_LABEL} tone="info" />
              ) : null}
            </View>
            <Type role="meta">By the end of this topic, you should be able to:</Type>
            {topicData.syllabus?.choice ? (
              <Type role="meta">{choiceLine(topicData.syllabus.choice)}</Type>
            ) : null}
            {topicData.syllabus?.basis === 'maple_adaptation' ? (
              <Type role="meta">
                Maple&apos;s competency-based adaptation of the NCDC syllabus. It is not an official NCDC document.
              </Type>
            ) : null}
            {topicData.outcomes.map((o) => (
              <View key={o.id} style={st.objRow}>
                <Icon name="check" size={IconSize.inline} color={Maple.blue} />
                <Type role="body" style={st.grow}>
                  {o.description}
                </Type>
              </View>
            ))}
          </View>
        ) : null}

        {/* Continuous Vertical A4 Body Content */}
        {filteredSections.length === 0 ? (
          <View style={st.emptyNotes}>
            <Icon name="notes" size={IconSize.feature} color={Maple.blue} />
            <Type role="cardTitle">No published notes for this topic yet</Type>
            <Type role="bodySecondary">
              Maple never fabricates lesson notes. Explore the verified learning outcomes above and the linked books, videos, exercises and past-paper questions below.
            </Type>
          </View>
        ) : (
          <View style={st.bodyStack}>
            {filteredSections.map((sec) => (
              <View key={sec.number} style={st.sectionBlock}>
                {sec.number > 1 ? <Type role="sectionTitle">{sec.heading}</Type> : null}
                {sec.paragraphs.map((p, idx) => (
                  <Type key={`${sec.number}-p-${idx}`} role="body">
                    {p}
                  </Type>
                ))}
                {sec.keyPoint ? (
                  <View style={st.keyPointBox}>
                    <View style={st.calloutHead}>
                      <Icon name="bulb" size={IconSize.inline} color={Maple.warningText} />
                      <Type role="label">Key Point</Type>
                    </View>
                    <Type role="body">{sec.keyPoint}</Type>
                  </View>
                ) : null}
                {sec.example ? (
                  <View style={st.exampleBox}>
                    <View style={st.calloutHead}>
                      <Icon name="chevronRight" size={IconSize.inline} color={Maple.blue} />
                      <Type role="label">Worked Focus</Type>
                    </View>
                    <Type role="body">{sec.example}</Type>
                  </View>
                ) : null}
                {sec.summary ? (
                  <View style={st.summaryBox}>
                    <Type role="label">Topic Summary</Type>
                    <Type role="bodySecondary">{sec.summary}</Type>
                  </View>
                ) : null}
              </View>
            ))}
          </View>
        )}

        {/* Topic Progress & 7-Step Learning Journey when studying a topic */}
        {topicData && Array.isArray(topicData.activities) ? (
          <View style={st.journeyBlock}>
            <Type role="cardTitle">Topic Learning Journey</Type>
            {learningJourney(topicData, progress, measures).map(({ target, ...step }) => (
              <View key={step.key} style={st.journeyStep}>
                <View style={[st.stepNum, step.complete && st.stepDone]}>
                  {step.complete ? (
                    <Icon name="check" size={IconSize.inline - 2} color={Maple.successText} />
                  ) : (
                    <Type role="meta">{String(step.number)}</Type>
                  )}
                </View>
                <View style={st.grow}>
                  <Type role="label">{step.title}</Type>
                  <Type role="meta">{`${step.detail} · ${step.status}`}</Type>
                </View>
                {target ? (
                  <Button
                    label={step.action}
                    variant="secondary"
                    size="compact"
                    onPress={() => handleJourneyGo(target)}
                  />
                ) : null}
              </View>
            ))}
          </View>
        ) : null}

        {/* A4 Document Footer (Reference Image 1) */}
        <View style={st.a4Footer}>
          <Type role="meta">{`${levelLabel(page.subject.level.name)} ${page.subject.name}`}</Type>
          <View style={st.pageBadge}>
            <Type role="label">{String(clampedPage)}</Type>
          </View>
          <Type role="meta">{`${termLabel} · ${topicLabel}`}</Type>
        </View>
      </View>

      {/* Curriculum-Linked Related Resources under the A4 Reader */}
      {topicData && (topicData.lessons.length > 0 || topicData.resources.length > 0 || topicData.exercises.length > 0 || topicData.questions.length > 0) ? (
        <View style={st.relatedPanel}>
          <Heading icon="layers" title="Related Topic Resources" />
          {topicData.lessons.length > 0 ? (
            <RowList>
              {topicData.lessons.map((l) => (
                <LessonRow key={l.id} lesson={l} />
              ))}
            </RowList>
          ) : null}
          {topicData.resources.length > 0 ? (
            <RowList>
              {topicData.resources.map((r) => (
                <ResourceRow
                  key={r.id}
                  id={r.id}
                  title={r.title}
                  contentType={r.content_type}
                  detail={resourceLine(r, topicData.outcomes.length)}
                  percent={progress.get(r.id) ?? null}
                  badge={alignmentBadge(r.alignment)}
                />
              ))}
            </RowList>
          ) : null}
          {topicData.exercises.length > 0 ? (
            <RowList>
              {topicData.exercises.map((e) => (
                <ExerciseRow key={e.id} exercise={e} />
              ))}
            </RowList>
          ) : null}
          {topicData.questions.length > 0 ? (
            <RowList>
              {topicData.questions.map((q) => (
                <QuestionRow key={q.id} question={q} />
              ))}
            </RowList>
          ) : null}
        </View>
      ) : relatedResources.length > 0 ? (
        <View style={st.relatedPanel}>
          <Heading icon="layers" title="Related Resources" />
          <View style={st.relGrid}>
            {relatedResources.map((item) => (
              <Tap
                key={item.id}
                role="link"
                label={`${item.title}, ${item.ctaLabel}`}
                onPress={() => onOpenItem(item)}
                style={st.relCard}
                hoverStyle={st.hoverSoft}>
                <Icon name={item.icon} size={IconSize.inline} color={Maple.blue} />
                <View style={st.grow}>
                  <Type role="label" lines={1}>
                    {item.title}
                  </Type>
                  <Type role="meta" lines={1}>
                    {item.meta}
                  </Type>
                </View>
                <Badge label={item.ctaLabel} tone="info" />
              </Tap>
            ))}
          </View>
        </View>
      ) : null}

    </View>
  );
}

const st = StyleSheet.create({
  wrap: { gap: Space.sm },
  grow: { flex: 1, minWidth: 0, gap: 2 },
  toolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: Space.xs,
    paddingVertical: Space.xs,
    paddingHorizontal: Space.sm,
    backgroundColor: Maple.white,
    borderWidth: 1,
    borderColor: Maple.border,
    borderRadius: Radii.card,
  },
  toolGroup: { flexDirection: 'row', alignItems: 'center', gap: Space.xxs, flexWrap: 'wrap' },
  toolBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.xxs,
    paddingVertical: Space.xxs,
    paddingHorizontal: Space.xs,
    borderRadius: Radii.control,
    borderWidth: 1,
    borderColor: Maple.border,
    backgroundColor: Maple.surface,
  },
  toolBtnOn: { backgroundColor: Maple.blueSoft, borderColor: Maple.blueLine },
  drawer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.xs,
    paddingHorizontal: Space.sm,
    paddingVertical: Space.xs,
    backgroundColor: Maple.white,
    borderWidth: 1,
    borderColor: Maple.border,
    borderRadius: Radii.card,
  },
  input: {
    flex: 1,
    minHeight: 34,
    paddingHorizontal: Space.xs,
    color: Maple.navy,
  },
  tocCard: {
    backgroundColor: Maple.white,
    borderWidth: 1,
    borderColor: Maple.border,
    borderRadius: Radii.card,
    padding: Space.sm,
    gap: Space.xs,
  },
  tocRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.sm,
    paddingVertical: Space.xxs,
    paddingHorizontal: Space.xs,
    borderRadius: Radii.control,
  },
  a4Sheet: {
    width: '100%',
    alignSelf: 'center',
    backgroundColor: Maple.white,
    borderWidth: 1,
    borderColor: Maple.border,
    borderRadius: Radii.panel,
    paddingHorizontal: Space.xl,
    paddingVertical: Space.lg,
    gap: Space.md,
  },
  a4FitPage: { maxWidth: 740 },
  a4Focus: { maxWidth: 1040 },
  a4Zoomed: { paddingHorizontal: Space.xxl },
  a4TopMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: Space.xs,
  },
  termPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.xxs,
    paddingVertical: Space.xxs,
    paddingHorizontal: Space.sm,
    borderRadius: Radii.controlLarge,
    backgroundColor: Maple.blueSoft,
  },
  subjectPill: {
    paddingVertical: Space.xxs,
    paddingHorizontal: Space.sm,
    borderRadius: Radii.controlLarge,
    backgroundColor: Maple.surface,
    borderWidth: 1,
    borderColor: Maple.border,
  },
  a4TitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: Space.sm,
  },
  sectionNumBadge: {
    paddingVertical: Space.xxs,
    paddingHorizontal: Space.sm,
    borderRadius: Radii.controlLarge,
    backgroundColor: Maple.blue,
  },
  objectivesBox: {
    padding: Space.md,
    borderRadius: Radii.card,
    backgroundColor: Maple.blueSoft,
    borderWidth: 1,
    borderColor: Maple.blueLine,
    gap: Space.xs,
  },
  objHead: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: Space.xs },
  objRow: { flexDirection: 'row', alignItems: 'flex-start', gap: Space.xs },
  bodyStack: { gap: Space.md },
  sectionBlock: { gap: Space.sm },
  keyPointBox: {
    padding: Space.md,
    borderRadius: Radii.card,
    backgroundColor: Maple.warningSoft,
    borderWidth: 1,
    borderColor: Palette.amber200,
    gap: Space.xxs,
  },
  exampleBox: {
    padding: Space.md,
    borderRadius: Radii.card,
    backgroundColor: Maple.blueSoft,
    borderWidth: 1,
    borderColor: Maple.blueSelected,
    gap: Space.xxs,
  },
  summaryBox: {
    padding: Space.md,
    borderRadius: Radii.card,
    backgroundColor: Maple.surface,
    borderWidth: 1,
    borderColor: Maple.border,
    gap: Space.xxs,
  },
  calloutHead: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  emptyNotes: {
    alignItems: 'center',
    padding: Space.lg,
    borderRadius: Radii.card,
    backgroundColor: Maple.surface,
    borderWidth: 1,
    borderColor: Maple.border,
    gap: Space.xs,
  },
  journeyBlock: {
    paddingTop: Space.md,
    borderTopWidth: 1,
    borderTopColor: Maple.border,
    gap: Space.xs,
  },
  journeyStep: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.sm,
    padding: Space.sm,
    borderRadius: Radii.card,
    borderWidth: 1,
    borderColor: Maple.border,
    backgroundColor: Maple.surface,
  },
  stepNum: {
    width: Space.xl,
    height: Space.xl,
    borderRadius: Radii.pill,
    backgroundColor: Maple.blueSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepDone: { backgroundColor: Maple.successSoft },
  a4Footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: Space.xs,
    paddingTop: Space.md,
    borderTopWidth: 1,
    borderTopColor: Maple.border,
  },
  pageBadge: {
    paddingVertical: Space.xxs,
    paddingHorizontal: Space.sm,
    borderRadius: Radii.pill,
    backgroundColor: Maple.blueSoft,
  },
  relatedPanel: {
    backgroundColor: Maple.white,
    borderWidth: 1,
    borderColor: Maple.border,
    borderRadius: Radii.panel,
    padding: Space.md,
    gap: Space.sm,
  },
  relGrid: { gap: Space.xs },
  relCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.sm,
    padding: Space.sm,
    borderRadius: Radii.card,
    borderWidth: 1,
    borderColor: Maple.border,
    backgroundColor: Maple.surface,
  },
  hoverSoft: { backgroundColor: Maple.blueSoft },
});
