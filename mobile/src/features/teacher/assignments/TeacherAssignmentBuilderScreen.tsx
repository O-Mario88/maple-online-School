/**
 * Teacher Assignment & Rubric Builder (/teach/assignments/new).
 * Standardized to match the learner side's smaller typography (<Type> / TypeScale),
 * flush PAGE_MAX_WIDTH + PAGE_GUTTER alignment on Maple.blueSoft, zero dead spaces,
 * and live Go backend persistence via POST /api/v1/assessments/assessment/.
 */
import { type Href, router } from 'expo-router';
import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';

import { Icon } from '@/components/icon';
import { PageScroll } from '@/components/shell/PageScroll';
import {
  Badge,
  Button,
  EmptyState,
  ErrorText,
  Field,
  Loading,
  Tap,
  Type,
  useShell,
} from '@/components/ui';
import { Sheet } from '@/components/ui/Sheet';
import { Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { Panel } from '@/features/learner/home/DashboardKit';
import { useTeacherClassSpacesApi } from '@/features/teacher/class-spaces/class-spaces-api';
import { PAGE_GUTTER, PAGE_MAX_WIDTH } from '@/lib/layout';
import { useAssignments } from '@/lib/learning/queries';
import { useLibrary } from '@/lib/library/queries';
import { toast } from '@/lib/toast';
import type { AssignmentBuilder } from '@/mock/teacher-assignment-new';

import { type AssessmentWithConfig, usePublishTeacherAssignment } from './assignment-builder-api';
import {
  ASSESSMENT_FORMATS,
  type AssessmentFormatKey,
  type AssignableClass,
  type AssignmentAttachment,
  buildAssignmentPayload,
  computeDueDate,
  type CreateAssignmentPayload,
  DUE_PRESETS,
  type DuePreset,
  type DueTimeChoice,
  formatDueSummary,
  formatOptionByKey,
  generateRubricFor,
  normalizeRubricWeights,
  parseBuilderConfig,
  type RecentAssignmentItem,
  type RubricRow,
  TIME_LIMIT_OPTIONS,
  totalRubricWeight,
} from './assignment-builder-data';

function toRecentItem(a: AssessmentWithConfig): RecentAssignmentItem {
  const cfg = parseBuilderConfig(a.builder_config);
  return {
    id: a.id,
    title: a.title,
    instructions: a.instructions,
    maxScore: Math.round(Number(a.max_score) || 100),
    isPublished: a.is_published,
    dueAt: a.due_at ?? null,
    format: cfg.format ?? (a.type === 'quiz' ? 'quiz' : 'homework'),
    requireViva: Boolean(cfg.require_viva),
    rubricCount: Array.isArray(cfg.rubric) ? cfg.rubric.length : 0,
  };
}

export function LiveTeacherAssignmentBuilderScreen() {
  const classesQuery = useTeacherClassSpacesApi();
  const assignmentsQuery = useAssignments();
  const libraryQuery = useLibrary('');
  const publish = usePublishTeacherAssignment();

  const classes = useMemo<AssignableClass[]>(() => {
    const spaces = classesQuery.data?.spaces ?? [];
    return spaces
      .filter((sp) => sp.status !== 'archived')
      .map((sp) => ({
        id: sp.id,
        title: sp.title,
        subtitle: `${sp.term_title || 'Term 3'} · ${sp.students_count} students`,
        studentCount: sp.students_count,
      }));
  }, [classesQuery.data]);

  const recent = useMemo<RecentAssignmentItem[]>(
    () => ((assignmentsQuery.data ?? []) as AssessmentWithConfig[]).slice(0, 6).map(toRecentItem),
    [assignmentsQuery.data],
  );

  const libraryItems = useMemo(
    () =>
      (libraryQuery.data ?? []).slice(0, 12).map((item) => ({
        name: item.title,
        meta: `${item.subject_name || 'Library'} · ${item.content_type}`,
        url: item.external_url || item.file_url || undefined,
      })),
    [libraryQuery.data],
  );

  return (
    <AssignmentBuilderBoard
      classes={classes}
      classesLoading={classesQuery.isPending && !classesQuery.data}
      recent={recent}
      libraryItems={libraryItems}
      initialTitle=""
      initialInstructions=""
      initialAttachments={[]}
      busy={publish.isPending}
      onSubmit={async (payload) => {
        const saved = await publish.mutateAsync(payload);
        return saved.id;
      }}
    />
  );
}

export function SampleTeacherAssignmentBuilderScreen({ a }: { a: AssignmentBuilder }) {
  const classes = useMemo<AssignableClass[]>(
    () =>
      a.classes.map((c, idx) => ({
        id: idx + 1,
        title: c.title,
        subtitle: c.subtitle,
        studentCount: idx === 0 ? 32 : idx === 1 ? 28 : 24,
      })),
    [a.classes],
  );

  const [recent, setRecent] = useState<RecentAssignmentItem[]>([
    {
      id: 33,
      title: 'O-Level Mathematics – Weekly Practice',
      instructions: 'Complete all quadratic factorization exercises and upload clear working.',
      maxScore: 100,
      isPublished: true,
      dueAt: computeDueDate('three_days', '23:59'),
      format: 'homework',
      requireViva: true,
      rubricCount: 5,
    },
    {
      id: 34,
      title: 'Trigonometry Ratios — Guided Lab Draft',
      instructions: 'Measure three right-angled triangles and calculate sine, cosine, and tangent ratios.',
      maxScore: 50,
      isPublished: false,
      dueAt: computeDueDate('one_week', '17:00'),
      format: 'practical',
      requireViva: false,
      rubricCount: 3,
    },
    {
      id: 32,
      title: 'Quadratic Equations – Problem Set 1',
      instructions: 'Solve equations using factoring and quadratic formula with verification.',
      maxScore: 100,
      isPublished: true,
      dueAt: computeDueDate('tomorrow', '23:59'),
      format: 'homework',
      requireViva: true,
      rubricCount: 5,
    },
  ]);

  const libraryItems = useMemo<AssignmentAttachment[]>(
    () => [
      { name: 'Quadratic_Practice_Set_2.pdf', meta: 'Mathematics · PDF · 1.2 MB' },
      { name: 'Trigonometry_Formula_Sheet.pdf', meta: 'Mathematics · PDF · 640 KB' },
      { name: 'UNEB_Science_Lab_Safety_Guide.pdf', meta: 'Science · PDF · 920 KB' },
    ],
    [],
  );

  return (
    <AssignmentBuilderBoard
      classes={classes}
      classesLoading={false}
      recent={recent}
      libraryItems={libraryItems}
      initialTitle={a.initialTitle}
      initialInstructions={a.initialInstructions}
      initialAttachments={[{ name: a.attachment.filename, meta: a.attachment.meta }]}
      busy={false}
      onSubmit={async (payload) => {
        const id = Date.now();
        setRecent((prev) => [
          {
            id,
            title: payload.title,
            instructions: payload.instructions,
            maxScore: Number(payload.max_score) || 100,
            isPublished: payload.is_published,
            dueAt: payload.due_at ?? null,
            format: payload.builder_config.format,
            requireViva: payload.builder_config.require_viva,
            rubricCount: payload.builder_config.rubric.length,
          },
          ...prev,
        ]);
        return id;
      }}
    />
  );
}

interface BoardProps {
  classes: readonly AssignableClass[];
  classesLoading: boolean;
  recent: readonly RecentAssignmentItem[];
  libraryItems: readonly AssignmentAttachment[];
  initialTitle: string;
  initialInstructions: string;
  initialAttachments: readonly AssignmentAttachment[];
  busy: boolean;
  onSubmit: (payload: CreateAssignmentPayload) => Promise<number>;
}

function AssignmentBuilderBoard({
  classes,
  classesLoading,
  recent,
  libraryItems,
  initialTitle,
  initialInstructions,
  initialAttachments,
  busy,
  onSubmit,
}: BoardProps) {
  const { wide } = useShell();

  const [format, setFormat] = useState<AssessmentFormatKey>('homework');
  const [title, setTitle] = useState(initialTitle);
  const [instructions, setInstructions] = useState(initialInstructions);
  const [duePreset, setDuePreset] = useState<DuePreset>('one_week');
  const [dueTime, setDueTime] = useState<DueTimeChoice>('23:59');
  const [attachments, setAttachments] = useState<AssignmentAttachment[]>([...initialAttachments]);

  const [requireViva, setRequireViva] = useState(true);
  const [allowLate, setAllowLate] = useState(false);
  const [peerReview, setPeerReview] = useState(false);

  const [maxScoreText, setMaxScoreText] = useState('100');
  const [timeLimitMinutes, setTimeLimitMinutes] = useState<number | null>(null);
  const [plagiarismCheck, setPlagiarismCheck] = useState(true);
  const [allowResubmit, setAllowResubmit] = useState(false);
  const [showModelAnswer, setShowModelAnswer] = useState(true);

  const [rubric, setRubric] = useState<RubricRow[]>(() => generateRubricFor('homework', true));

  const [classQuery, setClassQuery] = useState('');
  const [selectedClassIds, setSelectedClassIds] = useState<Record<number, boolean>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);

  // Sheets
  const [addCritOpen, setAddCritOpen] = useState(false);
  const [critName, setCritName] = useState('');
  const [critDesc, setCritDesc] = useState('');
  const [critWeight, setCritWeight] = useState('10');
  const [critError, setCritError] = useState<string | null>(null);

  const [attachSheetOpen, setAttachSheetOpen] = useState(false);
  const [linkTitle, setLinkTitle] = useState('');
  const [linkUrl, setLinkUrl] = useState('');
  const [linkError, setLinkError] = useState<string | null>(null);

  const [previewOpen, setPreviewOpen] = useState(false);

  // Default first 2 classes selected until teacher toggles explicitly.
  const effectiveSelected = useMemo(() => {
    const hasExplicit = Object.keys(selectedClassIds).length > 0;
    const map: Record<number, boolean> = {};
    classes.forEach((c, idx) => {
      map[c.id] = hasExplicit ? Boolean(selectedClassIds[c.id]) : idx < 2;
    });
    return map;
  }, [classes, selectedClassIds]);

  const chosenClassIds = useMemo(
    () => classes.filter((c) => effectiveSelected[c.id]).map((c) => c.id),
    [classes, effectiveSelected],
  );

  const totalStudentsReached = useMemo(
    () => classes.filter((c) => effectiveSelected[c.id]).reduce((sum, c) => sum + c.studentCount, 0),
    [classes, effectiveSelected],
  );

  const filteredClasses = useMemo(() => {
    const q = classQuery.trim().toLowerCase();
    return q ? classes.filter((c) => `${c.title} ${c.subtitle}`.toLowerCase().includes(q)) : classes;
  }, [classes, classQuery]);

  const allClassesSelected = classes.length > 0 && classes.every((c) => effectiveSelected[c.id]);

  const toggleAllClasses = () => {
    const nextVal = !allClassesSelected;
    const map: Record<number, boolean> = {};
    for (const c of classes) map[c.id] = nextVal;
    setSelectedClassIds(map);
  };

  const toggleClass = (id: number) => {
    setSelectedClassIds({ ...effectiveSelected, [id]: !effectiveSelected[id] });
  };

  const handleSelectFormat = (next: AssessmentFormatKey) => {
    setFormat(next);
    setRubric(generateRubricFor(next, requireViva));
  };

  const handleToggleViva = (next: boolean) => {
    setRequireViva(next);
    setRubric(generateRubricFor(format, next));
  };

  const adjustWeight = (id: string, delta: number) => {
    setRubric((prev) =>
      prev.map((r) => (r.id === id ? { ...r, weight: Math.min(100, Math.max(5, r.weight + delta)) } : r)),
    );
  };

  const cycleLevels = (id: string) => {
    setRubric((prev) =>
      prev.map((r) =>
        r.id === id ? { ...r, levels: r.levels === 3 ? 4 : r.levels === 4 ? 5 : 3 } : r,
      ),
    );
  };

  const removeCriterion = (id: string) => {
    setRubric((prev) => prev.filter((r) => r.id !== id));
  };

  const submitAddCriterion = () => {
    const name = critName.trim();
    const w = Number(critWeight);
    if (!name) {
      setCritError('Enter a criterion name.');
      return;
    }
    if (!Number.isFinite(w) || w < 5 || w > 100) {
      setCritError('Enter a weight between 5 and 100.');
      return;
    }
    setCritError(null);
    setRubric((prev) => [
      ...prev,
      {
        id: `custom-${Date.now()}`,
        criteria: name,
        description: critDesc.trim() || 'Demonstrates mastery of this criterion.',
        weight: Math.round(w),
        levels: 4,
      },
    ]);
    setCritName('');
    setCritDesc('');
    setCritWeight('10');
    setAddCritOpen(false);
    toast(`Added "${name}" to rubric.`);
  };

  const addAttachment = (item: AssignmentAttachment) => {
    if (attachments.some((a) => a.name === item.name)) {
      toast('Already attached.');
      return;
    }
    setAttachments((prev) => [...prev, item]);
    toast(`Attached ${item.name}.`);
  };

  const addCustomLink = () => {
    const name = linkTitle.trim();
    const url = linkUrl.trim();
    if (!name || !url) {
      setLinkError('Enter both a resource title and link URL.');
      return;
    }
    setLinkError(null);
    addAttachment({ name, meta: 'Linked resource', url });
    setLinkTitle('');
    setLinkUrl('');
    setAttachSheetOpen(false);
  };

  const dueISO = useMemo(() => computeDueDate(duePreset, dueTime), [duePreset, dueTime]);
  const dueSummary = useMemo(() => formatDueSummary(dueISO), [dueISO]);
  const totalWeight = totalRubricWeight(rubric);
  const activeFormat = formatOptionByKey(format);
  const maxScoreNum = Number(maxScoreText) || 100;

  // Chunk 8 formats into strict rows: 2 rows of 4 on wide desktop, 4 rows of 2 on narrow.
  const formatRows = useMemo(() => {
    const size = wide ? 4 : 2;
    const rows: (typeof ASSESSMENT_FORMATS[number])[][] = [];
    for (let i = 0; i < ASSESSMENT_FORMATS.length; i += size) {
      rows.push(ASSESSMENT_FORMATS.slice(i, i + size));
    }
    return rows;
  }, [wide]);

  // Chunk recent assignments into 3-card rows on wide screens for crisp equal-height alignment.
  const recentRows = useMemo(() => {
    const size = wide ? 3 : 1;
    const rows: RecentAssignmentItem[][] = [];
    for (let i = 0; i < recent.length; i += size) {
      rows.push(recent.slice(i, i + size));
    }
    return rows;
  }, [recent, wide]);

  const handleSave = async (publishNow: boolean) => {
    setSubmitError(null);
    const built = buildAssignmentPayload({
      title,
      instructions,
      format,
      maxScore: Number(maxScoreText),
      isPublished: publishNow,
      dueAt: dueISO,
      requireViva,
      allowLate,
      peerReview,
      plagiarismCheck,
      allowResubmit,
      showModelAnswer,
      timeLimitMinutes,
      classIds: chosenClassIds,
      attachments,
      rubric,
    });
    if (built.error || !built.payload) {
      setSubmitError(built.error ?? 'Check your assignment details.');
      return;
    }
    try {
      await onSubmit(built.payload);
      toast(
        publishNow
          ? `Published "${built.payload.title}" to ${chosenClassIds.length || 1} class${chosenClassIds.length === 1 ? '' : 'es'}.`
          : `Saved "${built.payload.title}" as draft.`,
      );
      setTitle('');
      setInstructions('');
      setAttachments([]);
    } catch (e) {
      setSubmitError(e instanceof Error ? e.message : 'Could not save assignment.');
    }
  };

  return (
    <PageScroll style={styles.scroll} contentContainerStyle={styles.container}>
      {/* Compact Page Header */}
      <View style={styles.headerRow}>
        <View style={styles.headerLeft}>
          <Type role="sectionTitle">Create Assignment</Type>
          <Type role="meta">
            Design curriculum-aligned assessments with customizable rubrics, delivery policies, and class targeting.
          </Type>
        </View>
        <View style={styles.headerActions}>
          <Button
            label="Save Draft"
            variant="secondary"
            compact
            busy={busy}
            onPress={() => void handleSave(false)}
          />
          <Button
            label="Publish & Assign"
            icon="send"
            compact
            busy={busy}
            onPress={() => void handleSave(true)}
          />
        </View>
      </View>

      {submitError ? (
        <Panel style={styles.errorBanner}>
          <ErrorText message={submitError} />
        </Panel>
      ) : null}

      {/* Main Aligned 2-Column Builder Workspace */}
      <View style={[styles.layout, wide && styles.layoutWide]}>
        {/* LEFT MAIN COLUMN: Step 1 (Format), Step 2 (Details), Step 3 (Rubric) */}
        <View style={styles.leftCol}>
          {/* STEP 1: Assessment Format */}
          <Panel style={styles.card}>
            <View style={styles.stepHead}>
              <View style={styles.stepNum}>
                <Text style={[TypeScale.meta, { color: Maple.white }]}>1</Text>
              </View>
              <View style={styles.flexOne}>
                <Type role="cardTitle">Select Assessment Format</Type>
                <Type role="meta">Pick a format to pre-load a standards-aligned rubric.</Type>
              </View>
              <Badge label={activeFormat.title} tone="info" />
            </View>

            <View style={styles.formatGrid}>
              {formatRows.map((row, rIdx) => (
                <View key={rIdx} style={styles.formatRow}>
                  {row.map((item) => {
                    const on = format === item.key;
                    return (
                      <Tap
                        key={item.key}
                        label={`Select ${item.title}`}
                        selected={on}
                        onPress={() => handleSelectFormat(item.key)}
                        style={[styles.formatCard, on && styles.formatCardOn]}>
                        <View style={styles.formatTopRow}>
                          <View style={[styles.formatIcon, { backgroundColor: item.bg }]}>
                            <Icon name={item.icon} size={14} color={item.tint} />
                          </View>
                          {on ? (
                            <View style={styles.formatCheck}>
                              <Icon name="check" size={10} color={Maple.white} />
                            </View>
                          ) : null}
                        </View>
                        <Text
                          style={[TypeScale.label, { color: on ? Maple.blue : Maple.navy }]}
                          numberOfLines={1}>
                          {item.title}
                        </Text>
                        <Type role="meta" lines={2}>
                          {item.subtitle}
                        </Type>
                      </Tap>
                    );
                  })}
                </View>
              ))}
            </View>
          </Panel>

          {/* STEP 2: Assignment Details */}
          <Panel style={styles.card}>
            <View style={styles.stepHead}>
              <View style={styles.stepNum}>
                <Text style={[TypeScale.meta, { color: Maple.white }]}>2</Text>
              </View>
              <View style={styles.flexOne}>
                <Type role="cardTitle">Assignment Details</Type>
                <Type role="meta">Clear title, learner instructions, due schedule, and attachments.</Type>
              </View>
            </View>

            <Field
              label="Title"
              value={title}
              onChangeText={setTitle}
              maxLength={255}
              placeholder="e.g. Quadratic Equations – Problem Set 2"
            />

            <Field
              label="Instructions"
              value={instructions}
              onChangeText={setInstructions}
              multiline
              maxLength={4000}
              placeholder="Explain what learners should solve, show, or upload..."
            />

            {/* Due Schedule */}
            <View style={styles.subBlock}>
              <View style={styles.subHeadRow}>
                <Type role="label">Due Date & Time</Type>
                <Type role="meta">{dueSummary}</Type>
              </View>
              <View style={styles.chipWrap}>
                {DUE_PRESETS.map((p) => {
                  const on = duePreset === p.key;
                  return (
                    <Tap
                      key={p.key}
                      label={p.label}
                      selected={on}
                      onPress={() => setDuePreset(p.key)}
                      style={[styles.choiceChip, on && styles.choiceChipOn]}>
                      <Text style={[TypeScale.meta, { color: on ? Maple.blue : Maple.body }]}>{p.label}</Text>
                    </Tap>
                  );
                })}
                {duePreset !== 'none' ? (
                  <>
                    {(
                      [
                        { key: '17:00', label: '5:00 PM' },
                        { key: '23:59', label: '11:59 PM' },
                      ] as const
                    ).map((tm) => {
                      const on = dueTime === tm.key;
                      return (
                        <Tap
                          key={tm.key}
                          label={`Due time ${tm.label}`}
                          selected={on}
                          onPress={() => setDueTime(tm.key)}
                          style={[styles.choiceChip, on && styles.choiceChipOn]}>
                          <Icon name="clock" size={12} color={on ? Maple.blue : Maple.muted} />
                          <Text style={[TypeScale.meta, { color: on ? Maple.blue : Maple.body }]}>{tm.label}</Text>
                        </Tap>
                      );
                    })}
                  </>
                ) : null}
              </View>
            </View>

            {/* Attachments */}
            <View style={styles.subBlock}>
              <View style={styles.subHeadRow}>
                <Type role="label">Attachments (optional)</Type>
                <Button
                  label="Add Resource"
                  icon="plus"
                  variant="secondary"
                  compact
                  onPress={() => {
                    setLinkError(null);
                    setAttachSheetOpen(true);
                  }}
                />
              </View>
              {attachments.length === 0 ? (
                <Type role="meta">No worksheets or links attached yet.</Type>
              ) : (
                <View style={styles.attachList}>
                  {attachments.map((att) => (
                    <View key={att.name} style={styles.attachRow}>
                      <View style={styles.attachIcon}>
                        <Icon name="notes" size={14} color={Maple.blue} />
                      </View>
                      <View style={styles.flexOne}>
                        <Type role="label" lines={1}>
                          {att.name}
                        </Type>
                        <Type role="meta" lines={1}>
                          {att.meta}
                        </Type>
                      </View>
                      <Tap
                        label={`Remove ${att.name}`}
                        onPress={() => setAttachments((prev) => prev.filter((x) => x.name !== att.name))}
                        style={styles.removeBtn}>
                        <Icon name="close" size={13} color={Maple.muted} />
                      </Tap>
                    </View>
                  ))}
                </View>
              )}
            </View>

            {/* Delivery Toggles */}
            <View style={styles.toggleGroup}>
              <ToggleRow
                icon="mic"
                title="Require 60-Second Student Viva"
                subtitle="Learners record a 60-second explanation of one solution; included in the rubric."
                value={requireViva}
                onChange={handleToggleViva}
              />
              <ToggleRow
                icon="bell"
                title="Allow Late Submissions"
                subtitle="Accept work after the deadline with a late timestamp."
                value={allowLate}
                onChange={setAllowLate}
              />
              <ToggleRow
                icon="people"
                title="Enable Peer Review"
                subtitle="Pair learners to leave structured feedback after submission."
                value={peerReview}
                onChange={setPeerReview}
              />
            </View>
          </Panel>

          {/* STEP 3: Grading & Rubric Builder */}
          <Panel style={[styles.card, wide && styles.cardFill]}>
            <View style={styles.stepHead}>
              <View style={styles.stepNum}>
                <Text style={[TypeScale.meta, { color: Maple.white }]}>3</Text>
              </View>
              <View style={styles.flexOne}>
                <Type role="cardTitle">Grading & Rubric</Type>
                <Type role="meta">Adjust scoring weights or generate a format-tailored rubric.</Type>
              </View>
              <Badge
                label={`Total ${totalWeight}%`}
                tone={totalWeight === 100 ? 'good' : 'warning'}
              />
            </View>

            <View style={styles.scoreControlsRow}>
              <View style={styles.scoreFieldWrap}>
                <Field
                  label="Maximum Score"
                  value={maxScoreText}
                  onChangeText={setMaxScoreText}
                  keyboardType="numeric"
                  placeholder="100"
                />
              </View>
              <View style={styles.timeLimitWrap}>
                <Type role="label">Time Limit</Type>
                <View style={styles.chipWrap}>
                  {TIME_LIMIT_OPTIONS.map((opt) => {
                    const on = timeLimitMinutes === opt.minutes;
                    return (
                      <Tap
                        key={opt.label}
                        label={`Time limit ${opt.label}`}
                        selected={on}
                        onPress={() => setTimeLimitMinutes(opt.minutes)}
                        style={[styles.choiceChip, on && styles.choiceChipOn]}>
                        <Text style={[TypeScale.meta, { color: on ? Maple.blue : Maple.body }]}>{opt.label}</Text>
                      </Tap>
                    );
                  })}
                </View>
              </View>
            </View>

            <View style={styles.rubricBanner}>
              <View style={styles.flexOne}>
                <Type role="label">Standards-Aligned Rubric Preset</Type>
                <Type role="meta">
                  Generate criteria tailored for {activeFormat.title}
                  {requireViva && format !== 'viva' ? ' + 60-Second Viva' : ''}.
                </Type>
              </View>
              <Button
                label="Generate Rubric"
                icon="sparkle"
                variant="secondary"
                compact
                onPress={() => {
                  setRubric(generateRubricFor(format, requireViva));
                  toast(`Loaded ${activeFormat.title} rubric (100%).`);
                }}
              />
            </View>

            <View style={styles.rubricList}>
              {rubric.map((row) => (
                <View key={row.id} style={styles.rubricRow}>
                  <View style={styles.flexOne}>
                    <Type role="label">{row.criteria}</Type>
                    <Type role="meta">{row.description}</Type>
                  </View>
                  <Tap
                    label={`Change levels for ${row.criteria}`}
                    onPress={() => cycleLevels(row.id)}
                    style={styles.levelPill}>
                    <Text style={[TypeScale.meta, { color: Maple.navy }]}>{row.levels} levels</Text>
                  </Tap>
                  <View style={styles.weightStepper}>
                    <Tap
                      label={`Decrease ${row.criteria} weight`}
                      onPress={() => adjustWeight(row.id, -5)}
                      style={styles.stepBtn}>
                      <Text style={[TypeScale.label, { color: Maple.navy }]}>−</Text>
                    </Tap>
                    <Text style={[TypeScale.label, styles.weightVal, { color: Maple.navy }]}>{row.weight}%</Text>
                    <Tap
                      label={`Increase ${row.criteria} weight`}
                      onPress={() => adjustWeight(row.id, 5)}
                      style={styles.stepBtn}>
                      <Text style={[TypeScale.label, { color: Maple.navy }]}>+</Text>
                    </Tap>
                  </View>
                  <Tap
                    label={`Remove ${row.criteria}`}
                    onPress={() => removeCriterion(row.id)}
                    style={styles.removeBtn}>
                    <Icon name="close" size={13} color={Maple.muted} />
                  </Tap>
                </View>
              ))}
            </View>

            <View style={styles.rubricFooter}>
              <Button
                label="Add Criterion"
                icon="plus"
                variant="secondary"
                compact
                onPress={() => {
                  setCritError(null);
                  setAddCritOpen(true);
                }}
              />
              {totalWeight !== 100 && rubric.length > 0 ? (
                <Button
                  label="Normalize to 100%"
                  variant="secondary"
                  compact
                  onPress={() => {
                    setRubric((prev) => normalizeRubricWeights(prev));
                    toast('Normalized rubric weights to 100%.');
                  }}
                />
              ) : null}
            </View>
          </Panel>
        </View>

        {/* RIGHT COLUMN: Step 4 (Classes), Step 5 (Policies), Live Student Preview */}
        <View style={[styles.rightCol, wide && styles.rightColWide]}>
          {/* STEP 4: Assign to Classes */}
          <Panel style={styles.card}>
            <View style={styles.stepHead}>
              <View style={styles.stepNum}>
                <Text style={[TypeScale.meta, { color: Maple.white }]}>4</Text>
              </View>
              <View style={styles.flexOne}>
                <Type role="cardTitle">Assign to Classes</Type>
                <Type role="meta">
                  {chosenClassIds.length} selected · {totalStudentsReached} students
                </Type>
              </View>
              {classes.length > 0 ? (
                <Tap label="Toggle select all classes" onPress={toggleAllClasses}>
                  <Text style={[TypeScale.meta, { color: Maple.blue }]}>
                    {allClassesSelected ? 'Clear all' : 'Select all'}
                  </Text>
                </Tap>
              ) : null}
            </View>

            <View style={styles.searchWrap}>
              <Icon name="search" size={14} color={Maple.muted} />
              <TextInput
                value={classQuery}
                onChangeText={setClassQuery}
                placeholder="Search classes..."
                placeholderTextColor={Maple.muted}
                accessibilityLabel="Search classes"
                style={styles.searchInput}
              />
              {classQuery ? (
                <Tap label="Clear class search" onPress={() => setClassQuery('')}>
                  <Icon name="close" size={13} color={Maple.muted} />
                </Tap>
              ) : null}
            </View>

            {classesLoading ? (
              <Loading label="Loading your classes" />
            ) : filteredClasses.length === 0 ? (
              <Type role="meta">No active classes match your search.</Type>
            ) : (
              <View style={styles.classList}>
                {filteredClasses.map((c) => {
                  const checked = Boolean(effectiveSelected[c.id]);
                  return (
                    <Tap
                      key={c.id}
                      role="checkbox"
                      checked={checked}
                      label={`Assign to ${c.title}`}
                      onPress={() => toggleClass(c.id)}
                      style={[styles.classRow, checked && styles.classRowOn]}>
                      <View style={[styles.checkbox, checked && styles.checkboxOn]}>
                        {checked ? <Icon name="check" size={11} color={Maple.white} /> : null}
                      </View>
                      <View style={styles.flexOne}>
                        <Type role="label" lines={1}>
                          {c.title}
                        </Type>
                        <Type role="meta" lines={1}>
                          {c.subtitle}
                        </Type>
                      </View>
                    </Tap>
                  );
                })}
              </View>
            )}
          </Panel>

          {/* STEP 5: Submission Policies */}
          <Panel style={styles.card}>
            <View style={styles.stepHead}>
              <View style={styles.stepNum}>
                <Text style={[TypeScale.meta, { color: Maple.white }]}>5</Text>
              </View>
              <View style={styles.flexOne}>
                <Type role="cardTitle">Submission Policies</Type>
                <Type role="meta">Integrity checks and feedback visibility.</Type>
              </View>
            </View>

            <View style={styles.toggleGroup}>
              <ToggleRow
                icon="notes"
                title="AI Originality Check"
                subtitle="Flag copied submissions during marking."
                value={plagiarismCheck}
                onChange={setPlagiarismCheck}
              />
              <ToggleRow
                icon="shield"
                title="Allow Resubmission"
                subtitle="Let learners improve and re-upload before due date."
                value={allowResubmit}
                onChange={setAllowResubmit}
              />
              <ToggleRow
                icon="check"
                title="Show Model Answer"
                subtitle="Release worked solutions after the due date."
                value={showModelAnswer}
                onChange={setShowModelAnswer}
              />
            </View>
          </Panel>

          {/* LIVE STUDENT PREVIEW (fills remaining height so left & right columns align flush) */}
          <Panel style={[styles.card, styles.previewCardFill]}>
            <View style={styles.previewTop}>
              <View style={styles.stepHead}>
                <View style={[styles.stepNum, { backgroundColor: Maple.navy }]}>
                  <Icon name="eye" size={12} color={Maple.white} />
                </View>
                <View style={styles.flexOne}>
                  <Type role="cardTitle">Student Preview</Type>
                  <Type role="meta">Live view of what learners see.</Type>
                </View>
              </View>

              <View style={styles.previewBox}>
                <View style={styles.previewMetaRow}>
                  <Badge label={activeFormat.title} tone="info" />
                  <Type role="meta">{dueSummary}</Type>
                </View>
                <Type role="cardTitle" lines={2}>
                  {title.trim() || 'Untitled Assignment'}
                </Type>
                <Type role="meta" lines={3}>
                  {instructions.trim() || 'Your assignment instructions will appear here for learners.'}
                </Type>

                <View style={styles.previewStats}>
                  <View style={styles.previewStat}>
                    <Type role="meta">Marks</Type>
                    <Type role="label">{maxScoreNum}</Type>
                  </View>
                  <View style={styles.previewStat}>
                    <Type role="meta">Viva</Type>
                    <Text
                      style={[
                        TypeScale.label,
                        { color: requireViva ? Maple.successText : Maple.muted },
                      ]}>
                      {requireViva ? 'Required' : 'Optional'}
                    </Text>
                  </View>
                  <View style={styles.previewStat}>
                    <Type role="meta">Files</Type>
                    <Type role="label">{attachments.length}</Type>
                  </View>
                </View>
              </View>
            </View>

            <View style={styles.previewFooter}>
              <Button
                label="Full Student Preview"
                icon="eye"
                variant="secondary"
                compact
                onPress={() => setPreviewOpen(true)}
              />
              <Button
                label="Publish"
                icon="send"
                compact
                busy={busy}
                onPress={() => void handleSave(true)}
              />
            </View>
          </Panel>
        </View>
      </View>

      {/* RECENT ASSIGNMENTS STRIP */}
      <Panel style={styles.card}>
        <View style={styles.stepHead}>
          <View style={styles.flexOne}>
            <Type role="cardTitle">Recent Assignments</Type>
            <Type role="meta">
              Published work and saved drafts — open any item in Marking or reuse its template.
            </Type>
          </View>
          <Button
            label="Open Marking Queue"
            icon="check"
            variant="secondary"
            compact
            onPress={() => router.push('/teach/grading' as Href)}
          />
        </View>

        {recent.length === 0 ? (
          <EmptyState
            icon="clipboard"
            title="No assignments created yet"
            body="Publish your first assignment above and it will appear here immediately."
          />
        ) : (
          <View style={styles.recentGrid}>
            {recentRows.map((row, rIdx) => (
              <View key={rIdx} style={[styles.recentRow, wide && styles.recentRowWide]}>
                {row.map((item) => {
                  const fmt = formatOptionByKey(item.format);
                  return (
                    <View key={item.id} style={styles.recentCard}>
                      <View style={styles.recentCardTop}>
                        <View style={styles.recentBadges}>
                          <Badge
                            label={item.isPublished ? 'Published' : 'Draft'}
                            tone={item.isPublished ? 'good' : 'warning'}
                          />
                          <Badge label={fmt.title} tone="neutral" />
                        </View>
                        <Type role="label" lines={1}>
                          {item.title}
                        </Type>
                        <Type role="meta" lines={2}>
                          {item.instructions}
                        </Type>
                      </View>
                      <View style={styles.recentCardBottom}>
                        <Type role="meta">
                          {item.maxScore} marks · {formatDueSummary(item.dueAt)}
                        </Type>
                        <View style={styles.recentBtns}>
                          <Button
                            label="Reuse"
                            variant="secondary"
                            compact
                            onPress={() => {
                              setFormat(item.format);
                              setTitle(`${item.title} (Copy)`);
                              setInstructions(item.instructions);
                              setMaxScoreText(String(item.maxScore));
                              setRequireViva(item.requireViva);
                              setRubric(generateRubricFor(item.format, item.requireViva));
                              toast(`Loaded "${item.title}" into builder.`);
                            }}
                          />
                          <Button
                            label="Mark"
                            compact
                            onPress={() =>
                              router.push({
                                pathname: '/teach/grading/[assignmentId]',
                                params: { assignmentId: String(item.id) },
                              })
                            }
                          />
                        </View>
                      </View>
                    </View>
                  );
                })}
                {wide && row.length < 3
                  ? Array.from({ length: 3 - row.length }).map((_, spIdx) => (
                      <View key={`sp-${spIdx}`} style={styles.recentSpacer} />
                    ))
                  : null}
              </View>
            ))}
          </View>
        )}
      </Panel>

      {/* Sheet 1: Add Rubric Criterion */}
      <Sheet visible={addCritOpen} onClose={() => setAddCritOpen(false)} title="Add Rubric Criterion">
        <View style={styles.sheetBody}>
          <Field
            label="Criterion Name"
            value={critName}
            onChangeText={setCritName}
            placeholder="e.g. Verification Check"
          />
          <Field
            label="Description"
            value={critDesc}
            onChangeText={setCritDesc}
            placeholder="What earns full marks on this criterion?"
          />
          <Field
            label="Weight (%)"
            value={critWeight}
            onChangeText={setCritWeight}
            keyboardType="numeric"
            placeholder="10"
          />
          <ErrorText message={critError} />
          <Button label="Add to Rubric" icon="plus" onPress={submitAddCriterion} />
        </View>
      </Sheet>

      {/* Sheet 2: Attach Resource */}
      <Sheet visible={attachSheetOpen} onClose={() => setAttachSheetOpen(false)} title="Attach Resource">
        <View style={styles.sheetBody}>
          <Type role="label">From Your Library</Type>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
            {libraryItems.map((item) => (
              <Tap
                key={item.name}
                label={`Attach ${item.name}`}
                onPress={() => {
                  addAttachment(item);
                  setAttachSheetOpen(false);
                }}
                style={styles.libChip}>
                <Text style={[TypeScale.label, { color: Maple.navy }]}>{item.name}</Text>
                <Type role="meta">{item.meta}</Type>
              </Tap>
            ))}
          </ScrollView>

          <Type role="label">Or Link External Resource</Type>
          <Field
            label="Resource Title"
            value={linkTitle}
            onChangeText={setLinkTitle}
            placeholder="e.g. Quadratic Formula Walkthrough"
          />
          <Field
            label="URL"
            value={linkUrl}
            onChangeText={setLinkUrl}
            placeholder="https://..."
          />
          <ErrorText message={linkError} />
          <Button label="Attach Link" icon="link" onPress={addCustomLink} />
        </View>
      </Sheet>

      {/* Sheet 3: Full Student Preview */}
      <Sheet visible={previewOpen} onClose={() => setPreviewOpen(false)} title="Student View Preview">
        <View style={styles.sheetBody}>
          <View style={styles.previewMetaRow}>
            <Badge label={activeFormat.title} tone="info" />
            <Type role="meta">{dueSummary}</Type>
          </View>
          <Type role="sectionTitle">{title.trim() || 'Untitled Assignment'}</Type>
          <Type role="bodySecondary">
            {instructions.trim() || 'No instructions entered yet.'}
          </Type>
          <View style={styles.previewStats}>
            <View style={styles.previewStat}>
              <Type role="meta">Max Score</Type>
              <Type role="label">{maxScoreNum} marks</Type>
            </View>
            <View style={styles.previewStat}>
              <Type role="meta">60s Viva</Type>
              <Type role="label">{requireViva ? 'Required' : 'Optional'}</Type>
            </View>
            <View style={styles.previewStat}>
              <Type role="meta">Time Limit</Type>
              <Type role="label">{timeLimitMinutes ? `${timeLimitMinutes} min` : 'No limit'}</Type>
            </View>
          </View>
          <View style={styles.subBlock}>
            <Type role="label">Rubric Breakdown ({totalWeight}%)</Type>
            {rubric.map((r) => (
              <View key={r.id} style={styles.previewRubricRow}>
                <Type role="meta" style={styles.flexOne}>
                  {r.criteria}
                </Type>
                <Type role="label">{r.weight}%</Type>
              </View>
            ))}
          </View>
        </View>
      </Sheet>
    </PageScroll>
  );
}

function ToggleRow({
  icon,
  title,
  subtitle,
  value,
  onChange,
}: {
  icon: 'mic' | 'bell' | 'people' | 'notes' | 'shield' | 'check';
  title: string;
  subtitle: string;
  value: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <View style={styles.toggleRow}>
      <View style={styles.toggleIcon}>
        <Icon name={icon} size={14} color={Maple.blue} />
      </View>
      <View style={styles.flexOne}>
        <Type role="label">{title}</Type>
        <Type role="meta">{subtitle}</Type>
      </View>
      <Switch
        value={value}
        onValueChange={onChange}
        trackColor={{ true: Maple.blue, false: Maple.border }}
        accessibilityLabel={title}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1, backgroundColor: Maple.blueSoft },
  container: {
    width: '100%',
    maxWidth: PAGE_MAX_WIDTH,
    alignSelf: 'center',
    paddingHorizontal: PAGE_GUTTER,
    paddingVertical: Space.lg,
    gap: Space.md,
  },
  flexOne: { flex: 1, minWidth: 0 },

  headerRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Space.sm,
  },
  headerLeft: { flex: 1, minWidth: 220, gap: 2 },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  errorBanner: { padding: Space.sm, borderColor: Maple.error },

  layout: { gap: Space.md },
  layoutWide: { flexDirection: 'row', alignItems: 'stretch' },
  leftCol: { flex: 1, minWidth: 0, gap: Space.md },
  rightCol: { gap: Space.md },
  rightColWide: { width: 390 },

  card: { padding: Space.md, gap: Space.md },
  cardFill: { flex: 1 },
  stepHead: { flexDirection: 'row', alignItems: 'center', gap: Space.sm },
  stepNum: {
    width: 24,
    height: 24,
    borderRadius: Radii.pill,
    backgroundColor: Maple.blue,
    alignItems: 'center',
    justifyContent: 'center',
  },

  formatGrid: { gap: Space.sm },
  formatRow: { flexDirection: 'row', alignItems: 'stretch', gap: Space.sm },
  formatCard: {
    flex: 1,
    minWidth: 0,
    padding: Space.sm,
    borderRadius: Radii.control,
    borderWidth: 1,
    borderColor: Maple.border,
    backgroundColor: Maple.surface,
    gap: Space.xxs,
  },
  formatCardOn: {
    backgroundColor: Maple.blueSelected,
    borderColor: Maple.blue,
  },
  formatTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 2,
  },
  formatIcon: {
    width: 28,
    height: 28,
    borderRadius: Radii.control,
    alignItems: 'center',
    justifyContent: 'center',
  },
  formatCheck: {
    width: 18,
    height: 18,
    borderRadius: Radii.pill,
    backgroundColor: Maple.blue,
    alignItems: 'center',
    justifyContent: 'center',
  },

  subBlock: { gap: Space.xs },
  subHeadRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Space.xs,
  },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.xs },
  chipRow: { gap: Space.xs },
  choiceChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.xxs,
    paddingHorizontal: Space.sm,
    paddingVertical: Space.xs,
    borderRadius: Radii.control,
    borderWidth: 1,
    borderColor: Maple.border,
    backgroundColor: Maple.surface,
  },
  choiceChipOn: {
    backgroundColor: Maple.blueSelected,
    borderColor: Maple.blueLine,
  },

  attachList: { gap: Space.xs },
  attachRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.sm,
    padding: Space.xs,
    borderRadius: Radii.control,
    borderWidth: 1,
    borderColor: Maple.border,
    backgroundColor: Maple.canvas,
  },
  attachIcon: {
    width: 30,
    height: 30,
    borderRadius: Radii.control,
    backgroundColor: Maple.blueSelected,
    alignItems: 'center',
    justifyContent: 'center',
  },
  removeBtn: { padding: Space.xxs },

  toggleGroup: { gap: Space.xs },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.sm,
    padding: Space.sm,
    borderRadius: Radii.control,
    backgroundColor: Maple.canvas,
  },
  toggleIcon: {
    width: 28,
    height: 28,
    borderRadius: Radii.control,
    backgroundColor: Maple.blueSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },

  scoreControlsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'flex-start',
    gap: Space.md,
  },
  scoreFieldWrap: { width: 150 },
  timeLimitWrap: { flex: 1, minWidth: 200, gap: Space.xs },

  rubricBanner: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Space.sm,
    padding: Space.sm,
    borderRadius: Radii.control,
    backgroundColor: Maple.blueSoft,
    borderWidth: 1,
    borderColor: Maple.blueLine,
  },
  rubricList: { gap: Space.xs },
  rubricRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.xs,
    padding: Space.sm,
    borderRadius: Radii.control,
    backgroundColor: Maple.canvas,
  },
  levelPill: {
    paddingHorizontal: Space.xs,
    paddingVertical: Space.xxs,
    borderRadius: Radii.control,
    borderWidth: 1,
    borderColor: Maple.border,
    backgroundColor: Maple.surface,
  },
  weightStepper: { flexDirection: 'row', alignItems: 'center', gap: Space.xxs },
  stepBtn: {
    width: 24,
    height: 24,
    borderRadius: Radii.control,
    borderWidth: 1,
    borderColor: Maple.border,
    backgroundColor: Maple.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  weightVal: { minWidth: 34, textAlign: 'center' },
  rubricFooter: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Space.xs },

  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.xs,
    height: 34,
    paddingHorizontal: Space.sm,
    borderRadius: Radii.control,
    backgroundColor: Maple.canvas,
    borderWidth: 1,
    borderColor: Maple.border,
  },
  searchInput: {
    flex: 1,
    minWidth: 0,
    color: Maple.navy,
    fontSize: TypeScale.meta.fontSize,
    paddingVertical: 0,
  },
  classList: { gap: Space.xs },
  classRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.sm,
    padding: Space.sm,
    borderRadius: Radii.control,
    borderWidth: 1,
    borderColor: Maple.border,
    backgroundColor: Maple.surface,
  },
  classRowOn: {
    backgroundColor: Maple.blueSelected,
    borderColor: Maple.blueLine,
  },
  checkbox: {
    width: 18,
    height: 18,
    borderRadius: Radii.control,
    borderWidth: 1.5,
    borderColor: Maple.border,
    backgroundColor: Maple.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxOn: { backgroundColor: Maple.blue, borderColor: Maple.blue },

  previewCardFill: { flex: 1, justifyContent: 'space-between' },
  previewTop: { gap: Space.sm },
  previewBox: {
    padding: Space.sm,
    borderRadius: Radii.control,
    backgroundColor: Maple.canvas,
    borderWidth: 1,
    borderColor: Maple.border,
    gap: Space.xs,
  },
  previewMetaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Space.xs,
  },
  previewStats: {
    flexDirection: 'row',
    gap: Space.xs,
    paddingTop: Space.xs,
    borderTopWidth: 1,
    borderTopColor: Maple.border,
  },
  previewStat: {
    flex: 1,
    padding: Space.xs,
    borderRadius: Radii.control,
    backgroundColor: Maple.surface,
    gap: 2,
  },
  previewFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Space.xs,
    paddingTop: Space.sm,
    borderTopWidth: 1,
    borderTopColor: Maple.border,
  },

  recentGrid: { gap: Space.sm },
  recentRow: { gap: Space.sm },
  recentRowWide: { flexDirection: 'row', alignItems: 'stretch' },
  recentCard: {
    flex: 1,
    minWidth: 0,
    padding: Space.sm,
    borderRadius: Radii.control,
    borderWidth: 1,
    borderColor: Maple.border,
    backgroundColor: Maple.canvas,
    justifyContent: 'space-between',
    gap: Space.sm,
  },
  recentCardTop: { gap: Space.xxs },
  recentBadges: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  recentCardBottom: {
    gap: Space.xs,
    paddingTop: Space.xs,
    borderTopWidth: 1,
    borderTopColor: Maple.border,
  },
  recentBtns: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  recentSpacer: { flex: 1, minWidth: 0 },

  sheetBody: { gap: Space.sm },
  libChip: {
    paddingHorizontal: Space.sm,
    paddingVertical: Space.xs,
    borderRadius: Radii.control,
    borderWidth: 1,
    borderColor: Maple.border,
    backgroundColor: Maple.canvas,
    gap: 2,
  },
  previewRubricRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: Space.xxs,
    borderBottomWidth: 1,
    borderBottomColor: Maple.canvas,
  },
});
