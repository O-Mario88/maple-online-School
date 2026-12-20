import { Image } from '@/components/picture';
import { router } from 'expo-router';
import { Fragment, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { mmss } from '@/lib/feedback';
import type { IconName } from '@/lib/icons';

import type { Work, WorkState, WorkTab } from './useWork';

const NAVY = '#1E3E66';
const INK = '#111E32';
const BODY = '#4A5E75';
const MUTED = '#6A7E95';
const BORDER = '#E4EBF2';
const SOFT_BG = '#F3F7FC';
const TEAL = '#1F8A68';
const TEAL_SOFT = '#E6F6EF';
const TEAL_TEXT = '#16684C';
const BLUE_SOFT = '#EAF1FA';
const AMBER_SOFT = '#FEF3E1';
const AMBER_TEXT = '#9A5D12';

export function Crumbs({ items, phone = false }: { items: readonly string[]; phone?: boolean }) {
  return (
    <View style={styles.crumbs}>
      {items.map((t, i) => (
        <Fragment key={`${t}-${i}`}>
          {i > 0 ? <Text style={styles.crumbSep}>/</Text> : null}
          <Pressable
            disabled={i !== 0}
            onPress={i === 0 ? () => router.push('/learn/assignments') : undefined}
            accessibilityRole={i === 0 ? 'link' : 'text'}>
            <Text style={[styles.crumb, phone && styles.crumbP]}>{t}</Text>
          </Pressable>
        </Fragment>
      ))}
    </View>
  );
}

export function DueChip({ text, submitted = false, phone = false }: { text: string; submitted?: boolean; phone?: boolean }) {
  return (
    <View style={[styles.due, submitted && styles.dueSubmitted, phone && styles.dueP]}>
      <Text style={[styles.dueText, submitted && styles.dueTextSubmitted, phone && styles.dueTextP]}>
        {submitted ? 'Submitted' : text}
      </Text>
    </View>
  );
}

export function ProgressInline({ s, compact = false }: { s: WorkState; compact?: boolean }) {
  const pct = Math.round((s.completedCount / s.totalCount) * 100);
  return (
    <View style={[styles.progressWrap, compact && styles.progressWrapCompact]}>
      <View style={styles.progressTop}>
        <Text style={styles.progressCount}>{`${s.completedCount} of ${s.totalCount} completed`}</Text>
        <Text style={styles.progressPct}>{`${pct}%`}</Text>
      </View>
      <View style={[styles.progressTrack, compact && styles.progressTrackCompact]}>
        <View style={[styles.progressFill, { width: `${pct}%` }]} />
      </View>
    </View>
  );
}

function stepTile(icon?: string, idx = 0): { icon: IconName; bg: string; color: string } {
  if (icon === 'chart' || idx === 1) return { icon: 'chart', bg: BLUE_SOFT, color: NAVY };
  if (icon === 'mic' || idx === 2) return { icon: 'mic', bg: TEAL_SOFT, color: TEAL_TEXT };
  return { icon: 'edit', bg: TEAL_SOFT, color: TEAL_TEXT };
}

export function InstructionsCard({ w }: { w: Work }) {
  const steps = w.steps?.length
    ? w.steps
    : (w.instructions ?? []).map((line, i) => {
        const [head, ...rest] = line.split(':');
        return rest.length ? { title: `${i + 1}. ${head.trim()}`, body: rest.join(':').trim() } : { title: `${i + 1}. Step ${i + 1}`, body: line };
      });
  const tags = w.competencyTags?.length ? w.competencyTags : [w.competencyTag || 'Problem solving'];

  return (
    <View style={styles.cardInner}>
      <Text style={styles.cardHeading}>Instructions</Text>
      <Text style={styles.scenarioText}>{w.scenario}</Text>

      {w.diagram ? (
        <View style={styles.diagramWrap}>
          <Image
            source={w.diagram}
            style={styles.diagramImg}
            contentFit="contain"
            accessibilityLabel="Rectangular school garden diagram with length x m and width (20 - x) m"
          />
        </View>
      ) : null}

      <View style={styles.steps}>
        {steps.map((st, i) => {
          const vis = stepTile('icon' in st ? st.icon : undefined, i);
          return (
            <View key={`${st.title}-${i}`} style={[styles.stepRow, i > 0 && styles.rowBorder]}>
              <View style={[styles.tile, { backgroundColor: vis.bg }]}>
                <Icon name={vis.icon} size={15} color={vis.color} />
              </View>
              <View style={styles.flex}>
                <Text style={styles.stepTitle}>{st.title}</Text>
                <Text style={styles.stepBody}>{st.body}</Text>
              </View>
            </View>
          );
        })}
      </View>

      <View style={styles.cbcBox}>
        <Text style={styles.cbcTitle}>CBC competency</Text>
        <Text style={styles.cbcBody}>{w.competency}</Text>
        <View style={styles.cbcTagRow}>
          {tags.map((tag) => (
            <View key={tag} style={styles.cbcTag}>
              <Text style={styles.cbcTagText}>{tag}</Text>
            </View>
          ))}
        </View>
      </View>
    </View>
  );
}

/** Screen 2 right column: Scenario tasks + Continue my work CTA. */
export function ScenarioTasksCard({ w, onContinue }: { w: Work; onContinue: () => void }) {
  const tasks = w.scenarioTasks?.length
    ? w.scenarioTasks
    : [
        { title: '1. Write the area function', body: 'Use half the perimeter to express width in terms of length.', icon: 'ruler' as const },
        { title: '2. Plot the curve', body: 'Identify the turning point and interpret its coordinates.', icon: 'chart' as const },
        { title: '3. Explain your reasoning', body: 'Record your viva in 60 seconds or less.', icon: 'mic' as const },
      ];

  return (
    <View style={styles.cardInner}>
      <Text style={styles.cardHeading}>Scenario tasks</Text>
      <View style={styles.steps}>
        {tasks.map((st, i) => {
          const vis = stepTile(st.icon, i);
          return (
            <View key={`${st.title}-${i}`} style={[styles.stepRow, i > 0 && styles.rowBorder]}>
              <View style={[styles.tile, { backgroundColor: vis.bg }]}>
                <Icon name={vis.icon} size={15} color={vis.color} />
              </View>
              <View style={styles.flex}>
                <Text style={styles.stepTitle}>{st.title}</Text>
                <Text style={styles.stepBody}>{st.body}</Text>
              </View>
            </View>
          );
        })}
      </View>
      <Pressable style={styles.continueBtn} onPress={onContinue} accessibilityRole="button">
        <Text style={styles.continueBtnText}>Continue my work</Text>
      </Pressable>
    </View>
  );
}

export function ResourcesCard({ w, s }: { w: Work; s: WorkState }) {
  const act = (action: string, title: string) => {
    const low = action.toLowerCase();
    if (low === 'watch') router.push('/learn/lesson');
    else if (low.includes('chat')) router.push('/messages');
    else s.toast(`${title.replace(/:$/, '')} downloaded · available offline`);
  };

  return (
    <View style={styles.cardInner}>
      <Text style={styles.cardHeading}>Resources</Text>
      <View style={styles.resList}>
        {w.resources.map((r, idx) => {
          const low = r.action.toLowerCase();
          const isWatch = low === 'watch';
          const isDownload = low === 'download';
          const isChat = low.includes('chat');
          const iconName: IconName = isWatch ? 'play' : isChat ? 'chatBubble' : 'doc';
          const tileBg = isDownload ? BLUE_SOFT : TEAL_SOFT;
          const tileColor = isDownload ? NAVY : TEAL_TEXT;
          return (
            <Pressable
              key={`${r.title}-${idx}`}
              style={[styles.resRow, idx > 0 && styles.rowBorder]}
              onPress={() => act(r.action, r.title)}
              accessibilityRole="button"
              accessibilityLabel={`${r.action}: ${r.title} ${r.meta}`}>
              <View style={[styles.tile, { backgroundColor: tileBg }]}>
                <Icon name={iconName} size={15} color={tileColor} />
              </View>
              <View style={styles.flex}>
                <Text style={styles.resTitleStrong}>{r.title.replace(/:$/, '')}</Text>
                <Text style={styles.resMeta}>{r.meta}</Text>
              </View>
              {isWatch ? (
                <View style={styles.watchOutlineBtn}>
                  <Text style={styles.watchOutlineText}>Watch</Text>
                </View>
              ) : isDownload ? (
                <Icon name="download" size={16} color={INK} />
              ) : (
                <Icon name="arrowRight" size={16} color={INK} />
              )}
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export function ChecklistCard({ s, onOpenSubmit }: { s: WorkState; onOpenSubmit?: () => void }) {
  const vivaDone = s.checkItems.some((c) => c.key === 'viva' && c.done);
  const pct = Math.round((s.completedCount / s.totalCount) * 100);

  return (
    <View style={styles.cardInner}>
      <Text style={styles.cardHeading}>Assignment checklist</Text>
      <View style={styles.checkList}>
        {s.checkItems.map((c, idx) => {
          const tileBg = idx % 2 === 0 ? TEAL_SOFT : BLUE_SOFT;
          const iconColor = idx % 2 === 0 ? TEAL_TEXT : NAVY;
          return (
            <Pressable
              key={c.key}
              style={[styles.checkRow, idx > 0 && styles.rowBorder]}
              onPress={() => s.toggleCheck(c.key)}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: c.done }}>
              <View style={[styles.tile, { backgroundColor: c.done ? tileBg : SOFT_BG }]}>
                <View style={[styles.checkRing, c.done && { borderColor: iconColor }]}>
                  {c.done ? <Icon name="check" size={10} color={iconColor} /> : null}
                </View>
              </View>
              <View style={styles.flex}>
                <Text style={styles.checkTitle}>{c.title}</Text>
                {c.sub ? <Text style={styles.checkSub}>{c.sub}</Text> : null}
              </View>
            </Pressable>
          );
        })}
      </View>

      <View style={styles.miniTrack}>
        <View style={[styles.miniFill, { width: `${pct}%` }]} />
      </View>

      {vivaDone && onOpenSubmit && !s.submitted ? (
        <Pressable style={styles.vivaBtn} onPress={onOpenSubmit} accessibilityRole="button">
          <Icon name="send" size={14} color="#FFFFFF" />
          <Text style={styles.vivaBtnText}>Review & submit</Text>
        </Pressable>
      ) : (
        <Pressable
          style={styles.vivaBtn}
          onPress={() => s.setTab('viva')}
          accessibilityRole="button"
          accessibilityLabel="Record viva">
          <Icon name="mic" size={14} color="#FFFFFF" />
          <Text style={styles.vivaBtnText}>{vivaDone ? 'Review viva' : 'Record viva'}</Text>
        </Pressable>
      )}
    </View>
  );
}

export function FilesCard({ s }: { w?: Work; s: WorkState }) {
  const compactItems: { id: string; title: string; meta: string; tab: WorkTab; icon: IconName; bg: string; color: string }[] = [
    { id: 'sol', title: 'Solution', meta: 'Text', tab: 'text', icon: 'doc', bg: TEAL_SOFT, color: TEAL_TEXT },
    {
      id: 'work',
      title: 'Working',
      meta: `${s.scanner.pages.length} ${s.scanner.pages.length === 1 ? 'scan' : 'scans'}`,
      tab: 'scanner',
      icon: 'scan',
      bg: BLUE_SOFT,
      color: NAVY,
    },
  ];
  if (s.vivaAttached) {
    compactItems.push({
      id: 'viva',
      title: 'Viva',
      meta: `${mmss(Math.max(1, s.viva.seconds || 48))}`,
      tab: 'viva',
      icon: 'mic',
      bg: TEAL_SOFT,
      color: TEAL_TEXT,
    });
  }

  return (
    <View style={styles.cardInner}>
      <Text style={styles.cardHeading}>Files to submit</Text>
      <View style={styles.fileList}>
        {compactItems.map((f, idx) => (
          <Pressable
            key={f.id}
            style={[styles.fileRow, idx > 0 && styles.rowBorder]}
            onPress={() => s.setTab(f.tab)}
            accessibilityRole="button"
            accessibilityLabel={`Edit ${f.title}`}>
            <View style={[styles.tile, { backgroundColor: f.bg }]}>
              <Icon name={f.icon} size={15} color={f.color} />
            </View>
            <View style={styles.flex}>
              <Text style={styles.fileName}>{f.title}</Text>
              <Text style={styles.fileSize}>{f.meta}</Text>
            </View>
            <Icon name="edit" size={15} color={BODY} />
          </Pressable>
        ))}
      </View>
    </View>
  );
}

export function DetailsCard({ w, s }: { w: Work; s: WorkState }) {
  const [rubricOpen, setRubricOpen] = useState(false);
  const statusLabel = s.submitted ? 'Submitted' : w.status === 'graded' ? 'Graded' : 'Draft';
  const attemptsMax = w.attempts?.max ?? 2;

  return (
    <View style={styles.cardInner}>
      <Text style={styles.cardHeading}>Submission details</Text>
      <View style={styles.detailsList}>
        <View style={styles.detailRow}>
          <View style={[styles.tile, { backgroundColor: TEAL_SOFT }]}>
            <Icon name="clock" size={15} color={TEAL_TEXT} />
          </View>
          <View style={styles.flex}>
            <Text style={styles.detailTitle}>Due</Text>
            <Text style={styles.detailSub}>{w.dueLong || 'Today · 23:59'}</Text>
          </View>
        </View>

        <View style={[styles.detailRow, styles.rowBorder]}>
          <View style={[styles.tile, { backgroundColor: BLUE_SOFT }]}>
            <Icon name="clipboard" size={15} color={NAVY} />
          </View>
          <Text style={[styles.detailTitle, styles.flex]}>Status</Text>
          <View style={[styles.statusPill, s.submitted && styles.statusPillDone]}>
            <Text style={[styles.statusPillText, s.submitted && styles.statusPillTextDone]}>{statusLabel}</Text>
          </View>
        </View>

        <View style={[styles.detailRow, styles.rowBorder]}>
          <View style={[styles.tile, { backgroundColor: TEAL_SOFT }]}>
            <Icon name="sync" size={15} color={TEAL_TEXT} />
          </View>
          <View style={styles.flex}>
            <Text style={styles.detailTitle}>Attempts</Text>
            <Text style={styles.detailSub}>{`${s.attemptsUsed} of ${attemptsMax}`}</Text>
          </View>
        </View>

        <Pressable
          style={[styles.detailRow, styles.rowBorder]}
          onPress={() => setRubricOpen(true)}
          accessibilityRole="button"
          accessibilityLabel="Open RACE rubric details">
          <View style={[styles.tile, { backgroundColor: BLUE_SOFT }]}>
            <Icon name="award" size={15} color={NAVY} />
          </View>
          <View style={styles.flex}>
            <Text style={styles.detailTitle}>{w.assessment || 'RACE rubric'}</Text>
            <Text style={styles.detailSub}>{`Weight · ${w.weight || w.countsToward || '10%'}`}</Text>
          </View>
        </Pressable>
      </View>

      <Modal visible={rubricOpen} transparent animationType="fade" onRequestClose={() => setRubricOpen(false)}>
        <View style={styles.modalScrim}>
          <View style={styles.modalCard}>
            <View style={styles.modalHead}>
              <Text style={styles.modalTitle}>RACE Assessment Rubric</Text>
              <Pressable onPress={() => setRubricOpen(false)} accessibilityRole="button" accessibilityLabel="Close rubric">
                <Icon name="close" size={18} color={BODY} />
              </Pressable>
            </View>
            {[
              ['Relevance', 'Applies the right mathematical/scientific concepts to the scenario asked.'],
              ['Accuracy', 'Carries out calculations correctly with exact units and values.'],
              ['Coherence', 'Presents clear, logical, step-by-step workings and explanations.'],
              ['Excellence', 'Demonstrates deep understanding, clear justification and polished communication.'],
            ].map(([name, desc]) => (
              <View key={name} style={styles.rubricItem}>
                <Text style={styles.rubricName}>{name}</Text>
                <Text style={styles.rubricDesc}>{desc}</Text>
              </View>
            ))}
          </View>
        </View>
      </Modal>
    </View>
  );
}

/** Screens 9 & 10: Submit Review ("Review your submission") and Submission Receipt ("Assignment submitted · MA-2041"). */
export function SubmitCenterCard({
  w,
  s,
  onJumpToWork,
}: {
  w: Work;
  s: WorkState;
  onJumpToWork: (workTab: WorkTab) => void;
}) {
  const attemptsMax = w.attempts?.max ?? 2;
  const textFile = s.submitFiles.find((f) => f.kind === 'text');
  const scanFile = s.submitFiles.find((f) => f.kind === 'image');
  const otherFiles = s.submitFiles.filter((f) => f.kind === 'other');
  const vivaSecs = s.vivaAttached ? Math.max(1, s.viva.seconds || 48) : 0;

  if (s.submitted) {
    const receipt = s.receiptCode || 'MA-2041';
    const timeLabel = s.submittedAtLabel || 'Today · 16:42';
    const attemptNum = Math.max(1, s.attemptsUsed);

    return (
      <View style={styles.cardInner}>
        <View style={styles.receiptBanner}>
          <View style={styles.receiptIconRing}>
            <Icon name="check" size={14} color={NAVY} />
          </View>
          <Text style={styles.receiptBannerTitle}>Assignment submitted</Text>
          <Text style={styles.receiptBannerMeta}>{`${timeLabel}   ·   Attempt ${attemptNum} of ${attemptsMax}`}</Text>
          <View style={styles.awaitingPill}>
            <Text style={styles.awaitingPillText}>Awaiting marking</Text>
          </View>
        </View>

        <Text style={styles.receiptHeading}>{`Submission receipt · ${receipt}`}</Text>

        <View style={styles.reviewList}>
          <View style={styles.reviewRow}>
            <View style={[styles.tile, { backgroundColor: BLUE_SOFT }]}>
              <Icon name="doc" size={16} color={NAVY} />
            </View>
            <View style={styles.flex}>
              <Text style={styles.reviewTitle}>{textFile?.name || 'Garden solution'}</Text>
              <Text style={styles.reviewMeta}>Saved copy</Text>
            </View>
          </View>

          <View style={[styles.reviewRow, styles.rowBorder]}>
            <View style={[styles.tile, { backgroundColor: TEAL_SOFT }]}>
              <Icon name="scan" size={16} color={TEAL_TEXT} />
            </View>
            <View style={styles.flex}>
              <Text style={styles.reviewTitle}>{scanFile?.name || 'Working pages'}</Text>
              <Text style={styles.reviewMeta}>{`${s.scanner.pages.length} ${s.scanner.pages.length === 1 ? 'scan' : 'scans'}`}</Text>
            </View>
          </View>

          <View style={[styles.reviewRow, styles.rowBorder]}>
            <View style={[styles.tile, { backgroundColor: BLUE_SOFT }]}>
              <Icon name="mic" size={16} color={NAVY} />
            </View>
            <View style={styles.flex}>
              <Text style={styles.reviewTitle}>Viva recording</Text>
              <Text style={styles.reviewMeta}>{vivaSecs > 0 ? `${vivaSecs} seconds` : 'Not attached'}</Text>
            </View>
          </View>

          {otherFiles.map((f) => (
            <View key={f.id} style={[styles.reviewRow, styles.rowBorder]}>
              <View style={[styles.tile, { backgroundColor: TEAL_SOFT }]}>
                <Icon name="paperclip" size={16} color={TEAL_TEXT} />
              </View>
              <View style={styles.flex}>
                <Text style={styles.reviewTitle}>{f.name}</Text>
                <Text style={styles.reviewMeta}>{f.size.replace(/\s*·\s*Uploaded$/, '')}</Text>
              </View>
            </View>
          ))}
        </View>

        <Pressable
          style={styles.backAssignBtn}
          onPress={() => router.push('/learn/assignments')}
          accessibilityRole="button">
          <Text style={styles.backAssignText}>Back to assignments</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={styles.cardInner}>
      <Text style={styles.cardHeading}>Review your submission</Text>

      <View style={styles.reviewList}>
        <View style={styles.reviewRow}>
          <View style={[styles.tile, { backgroundColor: TEAL_SOFT }]}>
            <Icon name="doc" size={16} color={TEAL_TEXT} />
          </View>
          <View style={styles.flex}>
            <Text style={styles.reviewTitle}>{textFile?.name || 'Garden solution'}</Text>
            <Text style={styles.reviewMeta}>{textFile?.size || 'Text · Saved'}</Text>
          </View>
          <Pressable style={styles.rowOutlineBtn} onPress={() => onJumpToWork('text')} accessibilityRole="button">
            <Text style={styles.rowOutlineText}>Edit</Text>
          </Pressable>
        </View>

        <View style={[styles.reviewRow, styles.rowBorder]}>
          <View style={[styles.tile, { backgroundColor: BLUE_SOFT }]}>
            <Icon name="scan" size={16} color={NAVY} />
          </View>
          <View style={styles.flex}>
            <Text style={styles.reviewTitle}>{scanFile?.name || 'Working pages'}</Text>
            <Text style={styles.reviewMeta}>{scanFile?.size || `${s.scanner.pages.length} scans · 1.8 MB`}</Text>
          </View>
          <Pressable style={styles.rowOutlineBtn} onPress={() => onJumpToWork('scanner')} accessibilityRole="button">
            <Text style={styles.rowOutlineText}>Edit</Text>
          </Pressable>
        </View>

        <View style={[styles.reviewRow, styles.rowBorder]}>
          <View style={[styles.tile, { backgroundColor: TEAL_SOFT }]}>
            <Icon name="mic" size={16} color={TEAL_TEXT} />
          </View>
          <View style={styles.flex}>
            <Text style={styles.reviewTitle}>Viva recording</Text>
            <Text style={styles.reviewMeta}>
              {vivaSecs > 0 ? `${mmss(vivaSecs)} · Audio` : 'Still required'}
            </Text>
          </View>
          <Pressable style={styles.rowOutlineBtn} onPress={() => onJumpToWork('viva')} accessibilityRole="button">
            <Text style={styles.rowOutlineText}>{vivaSecs > 0 ? 'Edit' : 'Record'}</Text>
          </Pressable>
        </View>

        {otherFiles.map((f) => (
          <View key={f.id} style={[styles.reviewRow, styles.rowBorder]}>
            <View style={[styles.tile, { backgroundColor: BLUE_SOFT }]}>
              <Icon name="paperclip" size={16} color={NAVY} />
            </View>
            <View style={styles.flex}>
              <Text style={styles.reviewTitle}>{f.name}</Text>
              <Text style={styles.reviewMeta}>{f.size}</Text>
            </View>
            <Pressable style={styles.moreBtn} onPress={() => onJumpToWork('files')} accessibilityRole="button" accessibilityLabel={`Manage ${f.name}`}>
              <Icon name="more" size={16} color={BODY} />
            </Pressable>
          </View>
        ))}
      </View>

      <View style={styles.noticeBox}>
        <Text style={styles.noticeText}>
          {`You are about to use attempt ${s.attemptsUsed + 1} of ${attemptsMax}. Your teacher will receive a copy of the work listed above.`}
        </Text>
      </View>

      <Pressable
        style={[styles.submitPrimaryBtn, s.submitting && styles.submitDisabled]}
        onPress={() => void s.submit()}
        disabled={s.submitting}
        accessibilityRole="button">
        <Icon name="send" size={14} color="#FFFFFF" />
        <Text style={styles.submitPrimaryText}>{s.submitting ? 'Submitting…' : 'Submit assignment'}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  cardInner: { gap: 12 },
  cardHeading: { fontSize: 16.5, fontWeight: '800', color: INK, letterSpacing: -0.2 },
  crumbs: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  crumb: { fontSize: 12.5, color: BODY, fontWeight: '500' },
  crumbP: { fontSize: 12 },
  crumbSep: { fontSize: 12.5, color: '#9CB0C7' },
  due: {
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: AMBER_SOFT,
  },
  dueSubmitted: { backgroundColor: TEAL_SOFT },
  dueP: { alignSelf: 'flex-start' },
  dueText: { fontSize: 12.5, fontWeight: '700', color: AMBER_TEXT },
  dueTextSubmitted: { color: TEAL_TEXT },
  dueTextP: { fontSize: 12 },
  progressWrap: { width: 240, gap: 6 },
  progressWrapCompact: { width: '100%', maxWidth: 260 },
  progressTop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  progressCount: { fontSize: 12.5, fontWeight: '600', color: INK },
  progressPct: { fontSize: 12.5, fontWeight: '700', color: BODY },
  progressTrack: { width: '100%', height: 4.5, borderRadius: 99, backgroundColor: '#DCE5F0', overflow: 'hidden' },
  progressTrackCompact: { width: '100%' },
  progressFill: { height: '100%', borderRadius: 99, backgroundColor: TEAL },
  scenarioText: { fontSize: 13.5, lineHeight: 20, color: BODY },
  diagramWrap: { alignItems: 'center', marginVertical: 4 },
  diagramImg: { width: '100%', height: 150 },
  steps: { gap: 0 },
  stepRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 11 },
  rowBorder: { borderTopWidth: 1, borderTopColor: '#EDF2F7' },
  tile: { width: 34, height: 34, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  stepTitle: { fontSize: 13.5, fontWeight: '700', color: INK },
  stepBody: { marginTop: 2, fontSize: 12.5, lineHeight: 17.5, color: MUTED },
  cbcBox: {
    marginTop: 4,
    padding: 14,
    borderRadius: 11,
    backgroundColor: SOFT_BG,
    gap: 6,
  },
  cbcTitle: { fontSize: 13, fontWeight: '700', color: INK },
  cbcBody: { fontSize: 12.5, lineHeight: 18, color: BODY },
  cbcTagRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
  cbcTag: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 7, backgroundColor: '#E7EEF6' },
  cbcTagText: { fontSize: 11.5, fontWeight: '600', color: INK },
  continueBtn: {
    marginTop: 4,
    alignSelf: 'flex-start',
    height: 38,
    paddingHorizontal: 18,
    borderRadius: 9,
    backgroundColor: NAVY,
    alignItems: 'center',
    justifyContent: 'center',
  },
  continueBtnText: { fontSize: 13.5, fontWeight: '700', color: '#FFFFFF' },
  resList: { gap: 0 },
  resRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 11 },
  resTitleStrong: { fontSize: 13.5, fontWeight: '700', color: INK },
  resMeta: { fontSize: 12, color: MUTED, marginTop: 1 },
  watchOutlineBtn: {
    height: 34,
    paddingHorizontal: 14,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#D6E0EC',
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  watchOutlineText: { fontSize: 12.5, fontWeight: '600', color: INK },
  checkList: { gap: 0 },
  checkRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 11 },
  checkRing: {
    width: 17,
    height: 17,
    borderRadius: 8.5,
    borderWidth: 1.5,
    borderColor: '#6D819A',
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkTitle: { fontSize: 13.5, fontWeight: '700', color: INK },
  checkSub: { marginTop: 2, fontSize: 12, color: MUTED },
  miniTrack: { height: 4.5, borderRadius: 99, backgroundColor: '#DCE5F0', overflow: 'hidden', marginTop: 2 },
  miniFill: { height: '100%', borderRadius: 99, backgroundColor: TEAL },
  vivaBtn: {
    alignSelf: 'flex-start',
    height: 38,
    paddingHorizontal: 16,
    borderRadius: 9,
    backgroundColor: NAVY,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 4,
  },
  vivaBtnText: { fontSize: 13, fontWeight: '700', color: '#FFFFFF' },
  fileList: { gap: 0 },
  fileRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 11 },
  fileName: { fontSize: 13.5, fontWeight: '700', color: INK },
  fileSize: { marginTop: 1, fontSize: 12, color: MUTED },
  detailsList: { gap: 0 },
  detailRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 11 },
  detailTitle: { fontSize: 13.5, fontWeight: '700', color: INK },
  detailSub: { marginTop: 1, fontSize: 12, color: MUTED },
  statusPill: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 7, backgroundColor: SOFT_BG },
  statusPillDone: { backgroundColor: BLUE_SOFT },
  statusPillText: { fontSize: 12, fontWeight: '700', color: NAVY },
  statusPillTextDone: { color: NAVY },
  reviewList: { gap: 0 },
  reviewRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 13 },
  reviewTitle: { fontSize: 14, fontWeight: '700', color: INK },
  reviewMeta: { marginTop: 2, fontSize: 12.5, color: MUTED },
  rowOutlineBtn: {
    height: 34,
    paddingHorizontal: 14,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#D6E0EC',
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowOutlineText: { fontSize: 12.5, fontWeight: '600', color: INK },
  moreBtn: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  noticeBox: { padding: 14, borderRadius: 10, backgroundColor: SOFT_BG, marginTop: 4 },
  noticeText: { fontSize: 13, lineHeight: 19, color: INK },
  submitPrimaryBtn: {
    alignSelf: 'flex-start',
    height: 40,
    paddingHorizontal: 18,
    borderRadius: 9,
    backgroundColor: NAVY,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 4,
  },
  submitDisabled: { opacity: 0.65 },
  submitPrimaryText: { fontSize: 13.5, fontWeight: '700', color: '#FFFFFF' },
  receiptBanner: {
    paddingVertical: 22,
    paddingHorizontal: 18,
    borderRadius: 12,
    backgroundColor: SOFT_BG,
    alignItems: 'center',
    gap: 8,
  },
  receiptIconRing: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: NAVY,
    alignItems: 'center',
    justifyContent: 'center',
  },
  receiptBannerTitle: { fontSize: 18, fontWeight: '800', color: INK },
  receiptBannerMeta: { fontSize: 13, color: BODY },
  awaitingPill: {
    marginTop: 2,
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 7,
    backgroundColor: '#E7EEF6',
  },
  awaitingPillText: { fontSize: 12, fontWeight: '700', color: NAVY },
  receiptHeading: { fontSize: 15, fontWeight: '800', color: INK, marginTop: 4 },
  backAssignBtn: {
    alignSelf: 'flex-start',
    height: 40,
    paddingHorizontal: 18,
    borderRadius: 9,
    backgroundColor: NAVY,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  backAssignText: { fontSize: 13.5, fontWeight: '700', color: '#FFFFFF' },
  modalScrim: {
    flex: 1,
    backgroundColor: 'rgba(13, 25, 42, 0.5)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    width: '100%',
    maxWidth: 460,
    borderRadius: 14,
    backgroundColor: '#FFFFFF',
    padding: 20,
    gap: 12,
    borderWidth: 1,
    borderColor: BORDER,
  },
  modalHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  modalTitle: { fontSize: 16.5, fontWeight: '700', color: INK },
  rubricItem: { paddingTop: 8, borderTopWidth: 1, borderTopColor: '#EDF2F8', gap: 3 },
  rubricName: { fontSize: 13.5, fontWeight: '700', color: NAVY },
  rubricDesc: { fontSize: 12.5, lineHeight: 18, color: BODY },
});
