/**
 * Floating Create Assignment & Rubric Builder Modal.
 * Opens as a centered floating dialog over the Assignments Hub (/teach/assignments)
 * with sticky header, scrollable 2-column builder form, and sticky Save Draft / Publish footer.
 */
import { type Href, router } from 'expo-router';
import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Badge, Button, ErrorText, Field, Loading, Tap, Type, useShell } from '@/components/ui';
import { Modal } from '@/components/ui/Modal';
import { Switch } from '@/components/ui/switch';
import { Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { Overlay } from '@/constants/palette';
import { useTopics } from '@/features/command/alignment/alignment-api';
import { useTopicOutcomes } from '@/features/teacher/activities/activities-api';
import type { Submitted } from '@/lib/api/use-submit';
import { toggled } from '@/lib/curriculum/alignment';
import { useProgramme } from '@/lib/curriculum/queries';
import { toast } from '@/lib/toast';

import { type SavedAssignment, useAttachable } from './assignment-builder-api';
import {
  ASSESSMENT_FORMATS,
  type AssessmentFormatKey,
  type AssignableClass,
  type AssignmentAttachment,
  attachmentKey,
  buildAssignmentPayload,
  classesLabel,
  classKey,
  classLine,
  computeDueDate,
  type CreateAssignmentPayload,
  type CurriculumAlignmentRef,
  curriculumToSend,
  DUE_PRESETS,
  type DueChoice,
  dueOf,
  type DueTimeChoice,
  formatDueSummary,
  formatOptionByKey,
  generateRubricFor,
  lateWorkNote,
  learnersReached,
  modelAnswerNote,
  normalizeRubricWeights,
  publishedLine,
  type RubricRow,
  savedClassKeys,
  type SavedWork,
  startingChoice,
  studentsLabel,
  timeLimitOptions,
  totalRubricWeight,
  withOutcomes,
} from './assignment-builder-data';
import { type StepsChoice, stepsOf } from './learning-steps';
import { LearningStepsCard } from './LearningStepsCard';
import { RubricLineDrawer } from './RubricLineDrawer';

export interface CreateAssignmentDraftSeed {
  readonly title?: string;
  readonly instructions?: string;
  readonly format?: AssessmentFormatKey;
  readonly maxScore?: number;
  readonly requireViva?: boolean;
  readonly attachments?: readonly AssignmentAttachment[];
  /** The work being changed; left out for a new one. */
  readonly saved?: SavedWork;
}

interface ModalProps {
  visible: boolean;
  seed?: CreateAssignmentDraftSeed;
  classes: readonly AssignableClass[];
  classesLoading: boolean;
  classesError: string | null;
  /** What can be attached; null reads it from the API for the class and subject chosen. */
  libraryItems: readonly AssignmentAttachment[] | null;
  busy: boolean;
  onClose: () => void;
  /** Saves the work once however often it is pressed, and says how many learners published work went to. */
  onSubmit: (payload: CreateAssignmentPayload, id?: number) => Promise<Submitted<SavedAssignment>>;
}

export function CreateAssignmentModal({
  visible,
  seed,
  classes,
  classesLoading,
  classesError,
  libraryItems,
  busy,
  onClose,
  onSubmit,
}: ModalProps) {
  if (!visible) return null;
  const seedKey = `${seed?.saved?.id ?? ''}|${seed?.title ?? ''}|${seed?.format ?? 'homework'}|${seed?.maxScore ?? 100}`;
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.scrim}>
        <CreateAssignmentDialogBody
          key={seedKey}
          seed={seed}
          classes={classes}
          classesLoading={classesLoading}
          classesError={classesError}
          libraryItems={libraryItems}
          busy={busy}
          onClose={onClose}
          onSubmit={onSubmit}
        />
      </View>
    </Modal>
  );
}

/** As long as the server takes. */
const MODEL_ANSWER_MAX = 10_000;
const WEB_ADDRESS = /^https?:\/\/[^\s/]+/i;

function CreateAssignmentDialogBody({
  seed,
  classes,
  classesLoading,
  classesError,
  libraryItems,
  busy,
  onClose,
  onSubmit,
}: Omit<ModalProps, 'visible'>) {
  const { wide } = useShell();

  const initialFmt: AssessmentFormatKey = seed?.format ?? 'homework';
  const initialViva = seed?.requireViva ?? true;
  const saved = seed?.saved;
  const config = saved?.config ?? {};
  /** Learners have this work now, so it is saved for them or not at all. */
  const isSet = saved?.standing === 'set';

  const [format, setFormat] = useState<AssessmentFormatKey>(initialFmt);
  const [title, setTitle] = useState(seed?.title ?? '');
  const [instructions, setInstructions] = useState(seed?.instructions ?? '');
  const [steps, setSteps] = useState<StepsChoice>(() => stepsOf(config.guidance));
  const [duePreset, setDuePreset] = useState<DueChoice>(() => dueOf(saved));
  const [dueTime, setDueTime] = useState<DueTimeChoice>('23:59');
  const [attachments, setAttachments] = useState<AssignmentAttachment[]>([...(seed?.attachments ?? [])]);

  const [requireViva, setRequireViva] = useState(initialViva);
  const [allowLate, setAllowLate] = useState(config.allow_late ?? false);

  const [maxScoreText, setMaxScoreText] = useState(String(seed?.maxScore ?? 100));
  const [allowResubmit, setAllowResubmit] = useState(config.allow_resubmit ?? false);
  const [timeLimit, setTimeLimit] = useState<number | null>(saved?.timeLimit ?? null);
  const [originality, setOriginality] = useState(saved?.originality ?? false);
  const [peerReview, setPeerReview] = useState(saved?.peerReview ?? false);
  const [showModel, setShowModel] = useState(Boolean(saved?.modelAnswer));
  const [modelAnswer, setModelAnswer] = useState(saved?.modelAnswer ?? '');

  const [rubric, setRubric] = useState<RubricRow[]>(() => (saved ? (config.rubric ?? []).map((r, i) => ({ ...r, id: r.id || `saved-${i}`, levels: r.levels ?? 4 })) : generateRubricFor(initialFmt, initialViva)));

  const [classQuery, setClassQuery] = useState('');
  const [selectedClasses, setSelectedClasses] = useState<Record<string, boolean> | null>(() => (saved ? savedClassKeys(config) : null));
  const [submitError, setSubmitError] = useState<string | null>(null);

  // Inline sub-forms inside the floating dialog (avoids nested Modals on web/native)
  const [lineOpen, setLineOpen] = useState<string | null>(null);
  const [addingCrit, setAddingCrit] = useState(false);
  const [critName, setCritName] = useState('');
  const [critDesc, setCritDesc] = useState('');
  const [critWeight, setCritWeight] = useState('10');
  const [critError, setCritError] = useState<string | null>(null);

  const [addingAttach, setAddingAttach] = useState(false);
  const [linkTitle, setLinkTitle] = useState('');
  const [linkUrl, setLinkUrl] = useState('');
  const [linkError, setLinkError] = useState<string | null>(null);

  // Uganda NCDC Curriculum Alignment (optional class -> subject -> topic -> outcomes tagging)
  const programme = useProgramme('UG');
  const progLevels = useMemo(
    () => programme.data?.tracks.flatMap((t) => t.levels) ?? [],
    [programme.data],
  );
  const allProgClasses = useMemo(
    () => progLevels.flatMap((l) => l.classes),
    [progLevels],
  );
  const [currClassId, setCurrClassId] = useState<number | null>(config.curriculum?.class_level_id ?? null);
  const [currSubjectId, setCurrSubjectId] = useState<number | null>(config.curriculum?.subject_id ?? null);
  const [currTopicId, setCurrTopicId] = useState<number | null>(config.curriculum?.topic_id ?? null);
  const [currOutcomeIds, setCurrOutcomeIds] = useState<number[]>([...(config.curriculum?.outcome_ids ?? [])]);
  const selectedProgClass = allProgClasses.find((c) => c.id === currClassId) ?? null;
  const selectedProgSubject = selectedProgClass?.subjects.find((s) => s.id === currSubjectId) ?? null;
  const currTopics = useTopics(currClassId, currSubjectId);
  const attachable = useAttachable(currClassId, currSubjectId, libraryItems === null);
  const offered = libraryItems ?? attachable.data ?? [];
  const selectedProgTopic = (currTopics.data ?? []).find((t) => t.id === currTopicId) ?? null;
  const currOutcomes = useTopicOutcomes(currTopicId !== null ? [currTopicId] : []);

  const lineOutcomes = selectedProgTopic ? currOutcomes.outcomes : [];
  const openLine = rubric.find((r) => r.id === lineOpen) ?? null;

  const curriculumRef: CurriculumAlignmentRef | undefined =
    selectedProgClass && selectedProgSubject
      ? {
          country: 'UG',
          class_level_id: selectedProgClass.id,
          class_level_name: selectedProgClass.name,
          subject_id: selectedProgSubject.id,
          subject_name: selectedProgSubject.name,
          topic_id: selectedProgTopic?.id ?? null,
          topic_name: selectedProgTopic?.name ?? null,
          outcome_ids: currOutcomeIds,
          outcome_count: currOutcomeIds.length,
        }
      : undefined;

  // Until the teacher ticks or clears a class, the first classes with learners in them are chosen.
  const chosenClasses = useMemo(
    () => (selectedClasses ? classes.filter((c) => selectedClasses[classKey(c)]) : startingChoice(classes)),
    [classes, selectedClasses],
  );
  const chosenKeys = useMemo(() => new Set(chosenClasses.map(classKey)), [chosenClasses]);
  const totalStudentsReached = useMemo(() => learnersReached(chosenClasses), [chosenClasses]);

  const filteredClasses = useMemo(() => {
    const q = classQuery.trim().toLowerCase();
    return q ? classes.filter((c) => `${c.title} ${c.detail}`.toLowerCase().includes(q)) : classes;
  }, [classes, classQuery]);

  const allClassesSelected = classes.length > 0 && classes.every((c) => chosenKeys.has(classKey(c)));

  const toggleAllClasses = () => {
    const nextVal = !allClassesSelected;
    setSelectedClasses(Object.fromEntries(classes.map((c) => [classKey(c), nextVal])));
  };

  const toggleClass = (key: string) => {
    setSelectedClasses(Object.fromEntries(classes.map((c) => [classKey(c), chosenKeys.has(classKey(c)) !== (classKey(c) === key)])));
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

  const chooseOutcomes = (ids: number[]) => {
    setCurrOutcomeIds(ids);
    setRubric((prev) => withOutcomes(prev, ids));
  };

  const saveLine = (id: string, weight: number, outcome: number | undefined) => {
    setRubric((prev) => prev.map((r) => (r.id === id ? { ...r, weight, outcome_id: outcome } : r)));
    if (outcome !== undefined) setCurrOutcomeIds((prev) => (prev.includes(outcome) ? prev : [...prev, outcome]));
    setLineOpen(null);
  };

  const cycleLevels = (id: string) => {
    setRubric((prev) =>
      prev.map((r) =>
        r.id === id ? { ...r, levels: r.levels === 3 ? 4 : r.levels === 4 ? 5 : 3 } : r,
      ),
    );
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
    setAddingCrit(false);
  };

  const addAttachment = (item: AssignmentAttachment) => {
    if (attachments.some((a) => attachmentKey(a) === attachmentKey(item))) return;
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
    if (!WEB_ADDRESS.test(url)) {
      setLinkError('Give the whole web address, starting with https://.');
      return;
    }
    setLinkError(null);
    addAttachment({ name, meta: 'Linked resource', url });
    setLinkTitle('');
    setLinkUrl('');
    setAddingAttach(false);
  };

  const savedDue = saved?.dueAt ?? null;
  const dueISO = useMemo(() => (duePreset === 'kept' ? savedDue : computeDueDate(duePreset, dueTime)), [duePreset, dueTime, savedDue]);
  const dueSummary = useMemo(() => formatDueSummary(dueISO), [dueISO]);
  const totalWeight = totalRubricWeight(rubric);
  const activeFormat = formatOptionByKey(format);

  const formatRows = useMemo(() => {
    const size = wide ? 4 : 2;
    const rows: (typeof ASSESSMENT_FORMATS[number])[][] = [];
    for (let i = 0; i < ASSESSMENT_FORMATS.length; i += size) {
      rows.push(ASSESSMENT_FORMATS.slice(i, i + size));
    }
    return rows;
  }, [wide]);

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
      allowResubmit,
      classes: chosenClasses,
      attachments,
      rubric,
      curriculum: curriculumToSend(curriculumRef, config.curriculum, { level: currClassId, subject: currSubjectId, topic: currTopicId, outcomes: currOutcomeIds }),
      steps,
      modelAnswer: showModel ? modelAnswer : null,
      timeLimit,
      originality,
      peerReview,
      // Work of a kind this form doesn't offer, such as a test, stays that kind while its format does.
      type: saved && format === initialFmt ? saved.type : undefined,
    });
    if (built.error || !built.payload) {
      setSubmitError(built.error ?? 'Check your assignment details.');
      return;
    }
    const sent = await onSubmit(built.payload, saved?.id);
    if (sent.status === 'ignored') return;
    if (sent.status === 'failed') {
      setSubmitError(sent.error.message);
      return;
    }
    toast(
      isSet || (saved?.standing === 'withdrawn' && !publishNow)
        ? `Saved your changes to “${built.payload.title}”.`
        : publishNow
          ? publishedLine(built.payload.title, sent.value.learnersReached ?? totalStudentsReached, chosenClasses.length)
          : `Saved "${built.payload.title}" as draft.`,
    );
    onClose();
  };

  return (
    <View style={styles.dialog} accessibilityViewIsModal>
      {/* Floating Dialog Header */}
      <View style={styles.dialogHead}>
        <View style={styles.flexOne}>
          <View style={styles.headTitleRow}>
            <View role="heading" aria-level={2}>
              <Type role="cardTitle">{saved ? 'Edit Assignment' : 'Create Assignment'}</Type>
            </View>
            <Badge label={activeFormat.title} tone="info" />
          </View>
          <Type role="meta">
            {isSet ? 'Learners who haven’t handed it in are told that you changed it.' : 'Configure format, instructions, rubric, and target classes.'}
          </Type>
        </View>
        <Tap label={saved ? 'Close Edit Assignment' : 'Close Create Assignment'} onPress={onClose} style={styles.closeBtn}>
          <Icon name="close" size={16} color={Maple.navy} />
        </Tap>
      </View>

      {/* Scrollable Builder Body */}
      <ScrollView
        automaticallyAdjustKeyboardInsets
        style={styles.dialogScroll}
        contentContainerStyle={styles.dialogBody}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}>

        {/* STEP 1: Format */}
        <View style={styles.section}>
          <View style={styles.stepHead}>
            <View style={styles.stepNum}>
              <Text style={[TypeScale.meta, { color: Maple.white }]}>1</Text>
            </View>
            <Type role="label">Assessment Format</Type>
          </View>
          <View style={styles.formatGrid}>
            {formatRows.map((row, rIdx) => (
              <View key={rIdx} style={styles.formatRow}>
                {row.map((item) => {
                  const on = format === item.key;
                  return (
                    <Tap
                      key={item.key}
                      selected={on}
                      onPress={() => handleSelectFormat(item.key)}
                      style={[styles.formatCard, on && styles.formatCardOn]}>
                      <View style={[styles.formatIcon, { backgroundColor: item.bg }]}>
                        <Icon name={item.icon} size={13} color={item.tint} />
                      </View>
                      <View style={styles.flexOne}>
                        <Text
                          style={[TypeScale.label, { color: on ? Maple.blue : Maple.navy }]}
                          numberOfLines={1}>
                          {item.title}
                        </Text>
                        <Type role="meta" lines={1}>
                          {item.subtitle}
                        </Type>
                      </View>
                    </Tap>
                  );
                })}
              </View>
            ))}
          </View>
        </View>

        {/* Two-Column Split Inside Floating Form */}
        <View style={[styles.formGrid, wide && styles.formGridWide]}>
          {/* Left: Details + Rubric */}
          <View style={styles.formLeft}>
            {/* STEP 2: Details */}
            <View style={styles.section}>
              <View style={styles.stepHead}>
                <View style={styles.stepNum}>
                  <Text style={[TypeScale.meta, { color: Maple.white }]}>2</Text>
                </View>
                <Type role="label">Assignment Details</Type>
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

              <LearningStepsCard choice={steps} onChange={setSteps} />

              {/* Uganda NCDC Curriculum Alignment Picker */}
              {allProgClasses.length > 0 ? (
                <View style={styles.inlineCard}>
                  <View style={styles.subHeadRow}>
                    <Type role="label">Uganda Curriculum Alignment (P4–S6)</Type>
                    {curriculumRef ? (
                      <Badge
                        label={`${curriculumRef.class_level_name} · ${curriculumRef.subject_name}`}
                        tone="good"
                      />
                    ) : (
                      <Type role="meta">Optional</Type>
                    )}
                  </View>
                  <Type role="meta">
                    Link this assignment to an official class, subject, topic and learning outcomes.
                  </Type>
                  <View style={styles.chipWrap}>
                    {allProgClasses.map((c) => {
                      const on = currClassId === c.id;
                      return (
                        <Tap
                          key={c.id}
                          label={`Class ${c.name}`}
                          selected={on}
                          onPress={() => {
                            setCurrClassId(on ? null : c.id);
                            setCurrSubjectId(null);
                            setCurrTopicId(null);
                            chooseOutcomes([]);
                          }}
                          style={[styles.chip, on && styles.chipOn]}>
                          <Text style={[TypeScale.meta, { color: on ? Maple.blue : Maple.body }]}>
                            {c.name}
                          </Text>
                        </Tap>
                      );
                    })}
                  </View>
                  {selectedProgClass ? (
                    <View style={styles.chipWrap}>
                      {selectedProgClass.subjects.map((s) => {
                        const on = currSubjectId === s.id;
                        return (
                          <Tap
                            key={s.id}
                            label={`Subject ${s.name}`}
                            selected={on}
                            onPress={() => {
                              setCurrSubjectId(on ? null : s.id);
                              setCurrTopicId(null);
                              chooseOutcomes([]);
                            }}
                            style={[styles.chip, on && styles.chipOn]}>
                            <Text style={[TypeScale.meta, { color: on ? Maple.blue : Maple.body }]}>
                              {s.name}
                            </Text>
                          </Tap>
                        );
                      })}
                    </View>
                  ) : null}
                  {selectedProgSubject && (currTopics.data?.length ?? 0) > 0 ? (
                    <View style={styles.chipWrap}>
                      {(currTopics.data ?? []).map((t) => {
                        const on = currTopicId === t.id;
                        return (
                          <Tap
                            key={t.id}
                            label={`Topic ${t.name}`}
                            selected={on}
                            onPress={() => {
                              setCurrTopicId(on ? null : t.id);
                              chooseOutcomes([]);
                            }}
                            style={[styles.chip, on && styles.chipOn]}>
                            <Text style={[TypeScale.meta, { color: on ? Maple.blue : Maple.body }]}>
                              {t.name}
                            </Text>
                          </Tap>
                        );
                      })}
                    </View>
                  ) : null}
                  {selectedProgTopic && currOutcomes.outcomes.length > 0 ? (
                    <View style={styles.chipWrap}>
                      {currOutcomes.outcomes.map((o) => {
                        const on = currOutcomeIds.includes(o.id);
                        return (
                          <Tap
                            key={o.id}
                            label={o.description}
                            selected={on}
                            onPress={() => chooseOutcomes(toggled(currOutcomeIds, o.id))}
                            style={[styles.chip, on && styles.chipOn]}>
                            <Text
                              style={[TypeScale.meta, { color: on ? Maple.blue : Maple.body }]}
                              numberOfLines={1}>
                              {o.description}
                            </Text>
                          </Tap>
                        );
                      })}
                    </View>
                  ) : null}
                  <View style={styles.chipWrap}>
                    <Button
                      label="CBC Activity of Integration"
                      icon="bulb"
                      variant="secondary"
                      compact
                      onPress={() => {
                        onClose();
                        router.push('/teach/assignments/new?type=integration' as Href);
                      }}
                    />
                    <Button
                      label="Auto-Marked Exercise"
                      icon="edit"
                      variant="secondary"
                      compact
                      onPress={() => {
                        onClose();
                        router.push('/teach/assignments/new?type=exercise' as Href);
                      }}
                    />
                  </View>
                </View>
              ) : null}

              <View style={styles.subBlock}>
                <View style={styles.subHeadRow}>
                  <Type role="label">Due Schedule</Type>
                  <Type role="meta">{dueSummary}</Type>
                </View>
                <View style={styles.chipWrap}>
                  {savedDue && dueOf(saved) === 'kept' ? (
                    <Tap label="Keep the due time" selected={duePreset === 'kept'} onPress={() => setDuePreset('kept')} style={[styles.chip, duePreset === 'kept' && styles.chipOn]}>
                      <Text style={[TypeScale.meta, { color: duePreset === 'kept' ? Maple.blue : Maple.body }]}>{formatDueSummary(savedDue)}</Text>
                    </Tap>
                  ) : null}
                  {DUE_PRESETS.map((p) => {
                    const on = duePreset === p.key;
                    return (
                      <Tap
                        key={p.key}
                        label={p.label}
                        selected={on}
                        onPress={() => setDuePreset(p.key)}
                        style={[styles.chip, on && styles.chipOn]}>
                        <Text style={[TypeScale.meta, { color: on ? Maple.blue : Maple.body }]}>{p.label}</Text>
                      </Tap>
                    );
                  })}
                  {duePreset !== 'none' && duePreset !== 'kept'
                    ? (
                        [
                          { key: '17:00', label: '5:00 PM' },
                          { key: '23:59', label: '11:59 PM' },
                        ] as const
                      ).map((tm) => {
                        const on = dueTime === tm.key;
                        return (
                          <Tap
                            key={tm.key}
                            label={tm.label}
                            selected={on}
                            onPress={() => setDueTime(tm.key)}
                            style={[styles.chip, on && styles.chipOn]}>
                            <Text style={[TypeScale.meta, { color: on ? Maple.blue : Maple.body }]}>{tm.label}</Text>
                          </Tap>
                        );
                      })
                    : null}
                </View>
              </View>

              {/* Attachments */}
              <View style={styles.subBlock}>
                <View style={styles.subHeadRow}>
                  <Type role="label">Attachments ({attachments.length})</Type>
                  <Tap
                    onPress={() => {
                      setLinkError(null);
                      setAddingAttach((v) => !v);
                    }}>
                    <Text style={[TypeScale.meta, { color: Maple.blue }]}>
                      {addingAttach ? 'Hide' : '+ Attach Resource'}
                    </Text>
                  </Tap>
                </View>

                {attachments.map((att) => (
                  <View key={attachmentKey(att)} style={styles.attachRow}>
                    <Icon name="notes" size={13} color={Maple.blue} />
                    <Type role="meta" lines={1} style={styles.flexOne}>
                      {att.name} · {att.meta}
                    </Type>
                    <Tap
                      label={`Remove ${att.name}`}
                      onPress={() => setAttachments((prev) => prev.filter((x) => attachmentKey(x) !== attachmentKey(att)))}>
                      <Icon name="close" size={12} color={Maple.muted} />
                    </Tap>
                  </View>
                ))}

                {addingAttach ? (
                  <View style={styles.inlineCard}>
                    {attachable.isError && !attachable.data ? <ErrorText message={attachable.error.message} /> : null}
                    {offered.length > 0 ? (
                      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
                        {offered.map((item) => (
                          <Tap
                            key={attachmentKey(item)}
                            label={`Attach ${item.name}`}
                            onPress={() => {
                              addAttachment(item);
                              setAddingAttach(false);
                            }}
                            style={styles.chip}>
                            <Text style={[TypeScale.meta, { color: Maple.navy }]}>{item.name}</Text>
                          </Tap>
                        ))}
                      </ScrollView>
                    ) : null}
                    <Field label="Resource Title" value={linkTitle} onChangeText={setLinkTitle} placeholder="e.g. Worksheet PDF" />
                    <Field label="URL" value={linkUrl} onChangeText={setLinkUrl} placeholder="https://..." />
                    <ErrorText message={linkError} />
                    <Button label="Attach Link" icon="link" variant="secondary" compact onPress={addCustomLink} />
                  </View>
                ) : null}
              </View>
            </View>

            {/* STEP 3: Rubric */}
            <View style={styles.section}>
              <View style={styles.stepHead}>
                <View style={styles.stepNum}>
                  <Text style={[TypeScale.meta, { color: Maple.white }]}>3</Text>
                </View>
                <View style={styles.flexOne}>
                  <Type role="label">Grading & Rubric</Type>
                </View>
                <Badge label={`Total ${totalWeight}%`} tone={totalWeight === 100 ? 'good' : 'warning'} />
              </View>

              <View style={styles.scoreRow}>
                <View style={styles.scoreInputWrap}>
                  <Field
                    label="Max Score"
                    value={maxScoreText}
                    onChangeText={setMaxScoreText}
                    keyboardType="numeric"
                    placeholder="100"
                  />
                </View>
                <View style={styles.timeWrap}>
                  <Type role="label">Time Limit</Type>
                  <View style={styles.chipWrap}>
                    {timeLimitOptions(saved?.timeLimit ?? null).map((opt) => {
                      const on = timeLimit === opt.minutes;
                      return (
                        <Tap key={opt.label} label={`Time limit: ${opt.label}`} selected={on} onPress={() => setTimeLimit(opt.minutes)} style={[styles.chip, on && styles.chipOn]}>
                          <Text style={[TypeScale.meta, { color: on ? Maple.blue : Maple.body }]}>{opt.label}</Text>
                        </Tap>
                      );
                    })}
                  </View>
                  {timeLimit ? (
                    <Text style={[TypeScale.meta, styles.timeNote]}>The task opens when a learner presses Start. When time runs out, what they have written is handed in.</Text>
                  ) : null}
                </View>
              </View>

              <View style={styles.rubricList}>
                {rubric.map((row) => (
                  <View key={row.id} style={styles.rubricRow}>
                    <Tap label={`Rubric line: ${row.criteria}`} hint="Sets its marks and learning outcome" onPress={() => setLineOpen(row.id)} style={styles.flexOne}>
                      <Type role="label" lines={1}>
                        {row.criteria}
                      </Type>
                      <Type role="meta" lines={1}>
                        {lineOutcomes.find((o) => o.id === row.outcome_id)?.description ?? row.description}
                      </Type>
                    </Tap>
                    <Tap label={`Levels for ${row.criteria}`} onPress={() => cycleLevels(row.id)} style={styles.levelBtn}>
                      <Text style={[TypeScale.meta, { color: Maple.navy }]}>{row.levels}L</Text>
                    </Tap>
                    <View style={styles.stepper}>
                      <Tap label={`Decrease ${row.criteria}`} onPress={() => adjustWeight(row.id, -5)} style={styles.stepBtn}>
                        <Text style={[TypeScale.meta, { color: Maple.navy }]}>−</Text>
                      </Tap>
                      <Text accessibilityLiveRegion="polite" style={[TypeScale.meta, styles.weightVal, { color: Maple.navy }]}>{row.weight}%</Text>
                      <Tap label={`Increase ${row.criteria}`} onPress={() => adjustWeight(row.id, 5)} style={styles.stepBtn}>
                        <Text style={[TypeScale.meta, { color: Maple.navy }]}>+</Text>
                      </Tap>
                    </View>
                    <Tap
                      label={`Remove ${row.criteria}`}
                      onPress={() => setRubric((prev) => prev.filter((x) => x.id !== row.id))}>
                      <Icon name="close" size={12} color={Maple.muted} />
                    </Tap>
                  </View>
                ))}
              </View>

              {openLine ? (
                <RubricLineDrawer
                  row={openLine}
                  total={Math.round(Number(maxScoreText)) || 100}
                  outcomes={lineOutcomes}
                  onClose={() => setLineOpen(null)}
                  onSave={(weight, outcome) => saveLine(openLine.id, weight, outcome)}
                />
              ) : null}

              <View style={styles.rubricActions}>
                <Button
                  label="Reset Preset"
                  icon="sparkle"
                  variant="secondary"
                  compact
                  onPress={() => setRubric(generateRubricFor(format, requireViva))}
                />
                <Button
                  label={addingCrit ? 'Cancel' : 'Add Criterion'}
                  icon="plus"
                  variant="secondary"
                  compact
                  onPress={() => {
                    setCritError(null);
                    setAddingCrit((v) => !v);
                  }}
                />
                {totalWeight !== 100 && rubric.length > 0 ? (
                  <Button
                    label="Normalize 100%"
                    variant="secondary"
                    compact
                    onPress={() => setRubric((prev) => normalizeRubricWeights(prev))}
                  />
                ) : null}
              </View>

              {addingCrit ? (
                <View style={styles.inlineCard}>
                  <Field label="Criterion Name" value={critName} onChangeText={setCritName} placeholder="e.g. Verification" />
                  <Field label="Description" value={critDesc} onChangeText={setCritDesc} placeholder="What earns full marks?" />
                  <Field label="Weight (%)" value={critWeight} onChangeText={setCritWeight} keyboardType="numeric" placeholder="10" />
                  <ErrorText message={critError} />
                  <Button label="Save Criterion" icon="check" compact onPress={submitAddCriterion} />
                </View>
              ) : null}
            </View>
          </View>

          {/* Right: Target Classes + Delivery & Submission Policies */}
          <View style={[styles.formRight, wide && styles.formRightWide]}>
            {/* STEP 4: Target Classes */}
            <View style={styles.section}>
              <View style={styles.stepHead}>
                <View style={styles.stepNum}>
                  <Text style={[TypeScale.meta, { color: Maple.white }]}>4</Text>
                </View>
                <View style={styles.flexOne}>
                  <Type role="label">Assign to Classes</Type>
                  <Type role="meta">
                    {classesLabel(chosenClasses.length)} · {studentsLabel(totalStudentsReached)}
                  </Type>
                </View>
                {classes.length > 0 ? (
                  <Tap label="Toggle all classes" onPress={toggleAllClasses}>
                    <Text style={[TypeScale.meta, { color: Maple.blue }]}>
                      {allClassesSelected ? 'Clear' : 'All'}
                    </Text>
                  </Tap>
                ) : null}
              </View>

              <View style={styles.searchWrap}>
                <Icon name="search" size={13} color={Maple.muted} />
                <TextInput
                  value={classQuery}
                  onChangeText={setClassQuery}
                  placeholder="Filter classes..."
                  placeholderTextColor={Maple.muted}
                  style={styles.searchInput}
                />
              </View>

              {classesLoading ? (
                <Loading label="Loading classes" />
              ) : classesError ? (
                <ErrorText message={classesError} />
              ) : classes.length === 0 ? (
                <Type role="meta">You have no classes yet. Make one in Class Spaces and share its join code.</Type>
              ) : (
                <View style={styles.classList}>
                  {filteredClasses.map((c) => {
                    const checked = chosenKeys.has(classKey(c));
                    return (
                      <Tap
                        key={classKey(c)}
                        role="checkbox"
                        checked={checked}
                        label={`Assign to ${c.title}`}
                        onPress={() => toggleClass(classKey(c))}
                        style={[styles.classRow, checked && styles.classRowOn]}>
                        <View style={[styles.checkbox, checked && styles.checkboxOn]}>
                          {checked ? <Icon name="check" size={10} color={Maple.white} /> : null}
                        </View>
                        <View style={styles.flexOne}>
                          <Type role="label" lines={1}>
                            {c.title}
                          </Type>
                          <Type role="meta" lines={1}>
                            {classLine(c)}
                          </Type>
                        </View>
                      </Tap>
                    );
                  })}
                </View>
              )}
            </View>

            {/* STEP 5: Policies & Toggles */}
            <View style={styles.section}>
              <View style={styles.stepHead}>
                <View style={styles.stepNum}>
                  <Text style={[TypeScale.meta, { color: Maple.white }]}>5</Text>
                </View>
                <Type role="label">Delivery & Policies</Type>
              </View>

              <View style={styles.toggles}>
                <CompactToggle label="60-Second Student Viva" value={requireViva} onChange={handleToggleViva} />
                <CompactToggle label="Allow Late Submissions" value={allowLate} onChange={setAllowLate} note={lateWorkNote(allowLate, dueISO)} />
                <CompactToggle label="Allow Resubmission" value={allowResubmit} onChange={setAllowResubmit} />
                <CompactToggle
                  label="Peer Review"
                  value={peerReview}
                  onChange={setPeerReview}
                  note={peerReview ? 'Once the work is due, each learner reads two classmates’ typed work without names and says what is good and what to improve. You read every review, and none is a mark.' : null}
                />
                <CompactToggle
                  label="Originality Check"
                  value={originality}
                  onChange={setOriginality}
                  note={originality ? 'Typed work is compared with classmates’. Only you see what matches, and no mark changes.' : null}
                />
                <CompactToggle label="Show Model Answer" value={showModel} onChange={setShowModel} note={showModel ? modelAnswerNote(dueISO) : null} />
                {showModel ? (
                  <Field
                    label="Model answer"
                    value={modelAnswer}
                    onChangeText={setModelAnswer}
                    multiline
                    short
                    maxLength={MODEL_ANSWER_MAX}
                    placeholder="The answer you would give, step by step"
                  />
                ) : null}
              </View>
            </View>

            {/* Compact Live Summary */}
            <View style={styles.previewStrip}>
              <Type role="label" lines={1}>
                {title.trim() || 'Untitled Assignment'}
              </Type>
              <Type role="meta">
                {activeFormat.title} · {Number(maxScoreText) || 100} marks · {dueSummary}
                {requireViva ? ' · 60s Viva' : ''}
              </Type>
            </View>
          </View>
        </View>
      </ScrollView>

      {/* Sticky Dialog Footer */}
      <View style={styles.dialogFoot}>
        {/* Beside the buttons, so the reason is on screen wherever the form is scrolled to. */}
        {submitError ? (
          <View style={styles.footError}>
            <ErrorText message={submitError} />
          </View>
        ) : null}
        <Button label="Cancel" variant="secondary" compact onPress={onClose} />
        <View style={styles.footRight}>
          {isSet ? (
            <Button label="Save changes" icon="check" compact busy={busy} onPress={() => void handleSave(true)} />
          ) : (
            <>
              <Button
                label={saved?.standing === 'withdrawn' ? 'Save changes' : 'Save Draft'}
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
            </>
          )}
        </View>
      </View>
    </View>
  );
}

function CompactToggle({
  label,
  value,
  onChange,
  note,
}: {
  label: string;
  value: boolean;
  onChange: (next: boolean) => void;
  /** What the choice means, under it. */
  note?: string | null;
}) {
  const row = (
    <View style={styles.toggleRow}>
      <Type role="meta" style={styles.flexOne}>
        {label}
      </Type>
      <Switch
        value={value}
        onValueChange={onChange}
        trackColor={{ true: Maple.blue, false: Maple.border }}
        accessibilityLabel={label}
      />
    </View>
  );
  if (!note) return row;
  return (
    <View>
      {row}
      <Text style={[TypeScale.meta, styles.toggleNote]}>{note}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  scrim: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: Space.md,
    backgroundColor: Overlay.tint080C14A50,
  },
  dialog: {
    width: '100%',
    maxWidth: 960,
    maxHeight: '90%',
    borderRadius: Radii.card,
    borderWidth: 1,
    borderColor: Maple.border,
    backgroundColor: Maple.surface,
    overflow: 'hidden',
  },
  flexOne: { flex: 1, minWidth: 0 },

  dialogHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Space.sm,
    paddingHorizontal: Space.md,
    paddingVertical: Space.sm,
    borderBottomWidth: 1,
    borderBottomColor: Maple.border,
    backgroundColor: Maple.surface,
  },
  headTitleRow: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: Radii.control,
    borderWidth: 1,
    borderColor: Maple.border,
    backgroundColor: Maple.canvas,
    alignItems: 'center',
    justifyContent: 'center',
  },

  // As tall as the form, up to the box: a phone gives `flex: 1` no height in a box with only a greatest height.
  dialogScroll: { flexGrow: 0, flexShrink: 1 },
  dialogBody: { padding: Space.md, gap: Space.md },

  section: {
    padding: Space.sm,
    borderRadius: Radii.control,
    borderWidth: 1,
    borderColor: Maple.border,
    backgroundColor: Maple.surface,
    gap: Space.sm,
  },
  stepHead: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  stepNum: {
    width: 22,
    height: 22,
    borderRadius: Radii.pill,
    backgroundColor: Maple.blue,
    alignItems: 'center',
    justifyContent: 'center',
  },

  formatGrid: { gap: Space.xs },
  formatRow: { flexDirection: 'row', alignItems: 'stretch', gap: Space.xs },
  formatCard: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.xs,
    padding: Space.xs,
    borderRadius: Radii.control,
    borderWidth: 1,
    borderColor: Maple.border,
    backgroundColor: Maple.canvas,
  },
  formatCardOn: { backgroundColor: Maple.blueSelected, borderColor: Maple.blue },
  formatIcon: {
    width: 26,
    height: 26,
    borderRadius: Radii.control,
    alignItems: 'center',
    justifyContent: 'center',
  },

  formGrid: { gap: Space.md },
  formGridWide: { flexDirection: 'row', alignItems: 'flex-start' },
  formLeft: { flex: 1, minWidth: 0, gap: Space.md },
  formRight: { gap: Space.md },
  formRightWide: { width: 320 },

  subBlock: { gap: Space.xs },
  subHeadRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: Space.xs },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.xs },
  chipRow: { gap: Space.xs },
  chip: {
    paddingHorizontal: Space.xs,
    paddingVertical: Space.xxs,
    borderRadius: Radii.control,
    borderWidth: 1,
    borderColor: Maple.border,
    backgroundColor: Maple.canvas,
  },
  chipOn: { backgroundColor: Maple.blueSelected, borderColor: Maple.blueLine },

  attachRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.xs,
    padding: Space.xs,
    borderRadius: Radii.control,
    backgroundColor: Maple.canvas,
  },
  inlineCard: {
    padding: Space.sm,
    borderRadius: Radii.control,
    backgroundColor: Maple.canvas,
    borderWidth: 1,
    borderColor: Maple.border,
    gap: Space.xs,
  },

  scoreRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start', gap: Space.sm },
  scoreInputWrap: { width: 120 },
  timeWrap: { flexGrow: 1, flexShrink: 1, flexBasis: 180, minWidth: 180, gap: Space.xs },
  timeNote: { color: Maple.body },

  rubricList: { gap: Space.xs },
  rubricRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.xs,
    padding: Space.xs,
    borderRadius: Radii.control,
    backgroundColor: Maple.canvas,
  },
  levelBtn: {
    paddingHorizontal: Space.xs,
    paddingVertical: 2,
    borderRadius: Radii.control,
    borderWidth: 1,
    borderColor: Maple.border,
    backgroundColor: Maple.surface,
  },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  stepBtn: {
    width: 22,
    height: 22,
    borderRadius: Radii.control,
    borderWidth: 1,
    borderColor: Maple.border,
    backgroundColor: Maple.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  weightVal: { minWidth: 30, textAlign: 'center' },
  rubricActions: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.xs },

  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.xs,
    height: 32,
    paddingHorizontal: Space.xs,
    borderRadius: Radii.control,
    borderWidth: 1,
    borderColor: Maple.border,
    backgroundColor: Maple.canvas,
  },
  searchInput: {
    flex: 1,
    minWidth: 0,
    color: Maple.navy,
    fontSize: TypeScale.meta.fontSize,
    alignSelf: 'stretch',
    paddingVertical: 0,
  },
  classList: { gap: Space.xs },
  classRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.xs,
    padding: Space.xs,
    borderRadius: Radii.control,
    borderWidth: 1,
    borderColor: Maple.border,
    backgroundColor: Maple.canvas,
  },
  classRowOn: { backgroundColor: Maple.blueSelected, borderColor: Maple.blueLine },
  checkbox: {
    width: 16,
    height: 16,
    borderRadius: Radii.control,
    borderWidth: 1.5,
    borderColor: Maple.border,
    backgroundColor: Maple.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxOn: { backgroundColor: Maple.blue, borderColor: Maple.blue },

  toggles: { gap: Space.xs },
  toggleNote: { color: Maple.body, paddingRight: 48 },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Space.xs,
    paddingVertical: 2,
  },

  previewStrip: {
    padding: Space.sm,
    borderRadius: Radii.control,
    backgroundColor: Maple.blueSoft,
    borderWidth: 1,
    borderColor: Maple.blueLine,
    gap: 2,
  },

  dialogFoot: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Space.sm,
    paddingHorizontal: Space.md,
    paddingVertical: Space.sm,
    borderTopWidth: 1,
    borderTopColor: Maple.border,
    backgroundColor: Maple.surface,
  },
  footError: { width: '100%' },
  footRight: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
});
