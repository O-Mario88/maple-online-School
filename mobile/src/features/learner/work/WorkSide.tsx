import { Image } from '@/components/picture';
import { router } from 'expo-router';
import { Fragment, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import type { IconName } from '@/lib/icons';

import type { Work, WorkState } from './useWork';

const NAVY = '#2A4A73';
const INK = '#13233A';
const BODY = '#4C607A';
const BORDER = '#DCE5F0';
const SOFT_BG = '#F4F8FC';
const GREEN = '#2B7A4B';
const GREEN_SOFT = '#E2F3E7';
const GREEN_TEXT = '#1B6B3B';
const AMBER_SOFT = '#FDECC8';
const AMBER_TEXT = '#8A4A0B';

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
            <Text style={[styles.crumb, phone && styles.crumbP, i === items.length - 1 && styles.crumbLast]}>{t}</Text>
          </Pressable>
        </Fragment>
      ))}
    </View>
  );
}

export function DueChip({ text, phone = false }: { text: string; phone?: boolean }) {
  return (
    <View style={[styles.due, phone && styles.dueP]}>
      <Icon name="calendar" size={13} color={AMBER_TEXT} />
      <Text style={[styles.dueText, phone && styles.dueTextP]}>{text}</Text>
    </View>
  );
}

export function ProgressInline({ s, compact = false }: { s: WorkState; compact?: boolean }) {
  const pct = Math.round((s.completedCount / s.totalCount) * 100);
  return (
    <View style={[styles.progressRow, compact && styles.progressRowCompact]}>
      <Text style={styles.progressLabel}>Your progress:</Text>
      <Text style={styles.progressCount}>{`${s.completedCount} of ${s.totalCount} completed`}</Text>
      <View style={[styles.progressTrack, compact && styles.progressTrackCompact]}>
        <View style={[styles.progressFill, { width: `${pct}%` }]} />
      </View>
      <Text style={styles.progressPct}>{`${pct}%`}</Text>
    </View>
  );
}

export function ProgressCard({ s }: { s: WorkState }) {
  return (
    <View style={styles.progressBox}>
      <ProgressInline s={s} compact />
    </View>
  );
}

export function InstructionsCard({ w }: { w: Work }) {
  const steps = w.steps?.length
    ? w.steps
    : (w.instructions ?? []).map((line, i) => {
        const [head, ...rest] = line.split(':');
        return rest.length ? { title: head.trim(), body: rest.join(':').trim() } : { title: `Step ${i + 1}`, body: line };
      });
  const tag = w.competencyTag || 'Problem solving';

  return (
    <View style={styles.cardInner}>
      <Text style={styles.cardHeading}>Instructions</Text>
      <Text style={styles.scenarioText}>
        <Text style={styles.scenarioBold}>Scenario: </Text>
        {w.scenario}
      </Text>

      <View style={styles.steps}>
        {steps.map((st, i) => (
          <View key={`${st.title}-${i}`} style={styles.stepRow}>
            <View style={styles.stepNum}>
              <Text style={styles.stepNumText}>{i + 1}</Text>
            </View>
            <View style={styles.flex}>
              <Text style={styles.stepTitle}>{st.title}</Text>
              <Text style={styles.stepBody}>{st.body}</Text>
            </View>
          </View>
        ))}
      </View>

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

      <View style={styles.cbcBox}>
        <View style={styles.cbcHead}>
          <Icon name="target" size={16} color={NAVY} />
          <Text style={styles.cbcTitle}>CBC competency</Text>
        </View>
        <Text style={styles.cbcBody}>{w.competency}</Text>
        <View style={styles.cbcTagRow}>
          <View style={styles.cbcTag}>
            <Text style={styles.cbcTagText}>{tag}</Text>
          </View>
        </View>
      </View>
    </View>
  );
}

export function ResourcesCard({ w, s }: { w: Work; s: WorkState }) {
  const act = (action: string, title: string) => {
    const low = action.toLowerCase();
    if (low === 'watch') router.push('/learn/lesson');
    else if (low.includes('chat')) router.push('/messages');
    else s.toast(`${title.replace(/:$/, '')} downloaded • available offline`);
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
          const iconName: IconName = isWatch ? 'video' : isChat ? 'chatBubble' : 'doc';
          return (
            <Pressable
              key={`${r.title}-${idx}`}
              style={[styles.resRow, idx > 0 && styles.resRowBorder]}
              onPress={() => act(r.action, r.title)}
              accessibilityRole="button"
              accessibilityLabel={`${r.action}: ${r.title} ${r.meta}`}>
              <View style={styles.resIconBox}>
                {isDownload ? (
                  <View style={styles.pdfBadge}>
                    <Text style={styles.pdfText}>PDF</Text>
                  </View>
                ) : (
                  <Icon name={iconName} size={18} color={NAVY} />
                )}
              </View>
              <View style={styles.flex}>
                {isChat ? (
                  <>
                    <Text style={styles.resTitleStrong}>{r.title}</Text>
                    <Text style={styles.resMeta}>{r.meta}</Text>
                  </>
                ) : (
                  <Text style={styles.resInline}>
                    <Text style={styles.resTitleStrong}>{`${r.title} `}</Text>
                    <Text style={styles.resMeta}>{r.meta}</Text>
                  </Text>
                )}
              </View>
              {isWatch ? (
                <View style={styles.watchBtn}>
                  <Icon name="playFill" size={11} color="#FFFFFF" />
                  <Text style={styles.watchBtnText}>Watch</Text>
                </View>
              ) : isDownload ? (
                <View style={styles.downloadBtn}>
                  <Icon name="download" size={12} color={INK} />
                  <Text style={styles.downloadBtnText}>Download</Text>
                </View>
              ) : (
                <Icon name="arrowRight" size={16} color={BODY} />
              )}
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export function SubmitButton({ s, phone = false }: { s: WorkState; phone?: boolean }) {
  const readyVisual = s.ready && !s.submitted;
  return (
    <Pressable
      style={[
        styles.submitBtn,
        phone && styles.submitBtnP,
        s.submitted ? styles.submitBtnDone : readyVisual ? styles.submitBtnReady : styles.submitBtnMuted,
      ]}
      onPress={() => void s.submit()}
      disabled={s.submitting}
      accessibilityRole="button"
      accessibilityState={{ disabled: s.submitted || s.submitting }}>
      <Icon name={s.submitted ? 'check' : 'upload'} size={15} color={s.submitted || readyVisual ? '#FFFFFF' : '#7C8FA6'} />
      <Text style={[styles.submitBtnText, (s.submitted || readyVisual) && styles.submitBtnTextOn]}>
        {s.submitted ? 'Assignment submitted' : s.submitting ? 'Submitting…' : 'Submit assignment'}
      </Text>
    </Pressable>
  );
}

export function ChecklistCard({ s }: { s: WorkState }) {
  const vivaDone = s.checkItems.some((c) => c.key === 'viva' && c.done);
  return (
    <View style={styles.cardInner}>
      <Text style={styles.cardHeading}>Assignment checklist</Text>
      <View style={styles.checkList}>
        {s.checkItems.map((c) => (
          <Pressable
            key={c.key}
            style={styles.checkRow}
            onPress={() => s.toggleCheck(c.key)}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: c.done }}>
            <View style={[styles.checkCircle, c.done && styles.checkCircleDone]}>
              {c.done ? <Icon name="check" size={12} color="#FFFFFF" /> : null}
            </View>
            <View style={styles.flex}>
              <Text style={styles.checkTitle}>{c.title}</Text>
              <Text style={styles.checkSub}>{c.sub}</Text>
            </View>
          </Pressable>
        ))}
      </View>

      <Pressable
        style={styles.vivaBtn}
        onPress={() => s.setTab('viva')}
        accessibilityRole="button"
        accessibilityLabel="Record viva">
        <Icon name="mic" size={15} color="#FFFFFF" />
        <Text style={styles.vivaBtnText}>{vivaDone ? 'Review viva' : 'Record viva'}</Text>
      </Pressable>

      <SubmitButton s={s} />

      {s.submitted ? (
        <Pressable
          style={styles.feedbackLink}
          onPress={() => router.push({ pathname: '/learn/assignments/[id]/feedback', params: { id: 'm7' } })}
          accessibilityRole="link">
          <Text style={styles.feedbackLinkText}>View sample graded feedback</Text>
          <Icon name="arrowRight" size={13} color={NAVY} />
        </Pressable>
      ) : null}
    </View>
  );
}

export function FilesCard({ s }: { w?: Work; s: WorkState }) {
  const jumpForKind = (kind: string) => {
    if (kind === 'image') s.setTab('scanner');
    else if (kind === 'video') s.setTab('viva');
    else if (kind === 'other') s.setTab('files');
    else s.setTab('text');
  };

  return (
    <View style={styles.cardInner}>
      <Text style={styles.cardHeading}>Files to submit</Text>
      <View style={styles.fileList}>
        {s.submitFiles.map((f, idx) => (
          <View key={f.id} style={[styles.fileRow, idx > 0 && styles.resRowBorder]}>
            <View style={styles.fileIconBox}>
              <Icon name={f.kind === 'image' ? 'image' : f.kind === 'video' ? 'mic' : 'doc'} size={17} color={NAVY} />
            </View>
            <View style={styles.flex}>
              <Text style={styles.fileName} numberOfLines={2}>
                {f.name}
              </Text>
              <Text style={styles.fileSize}>{f.size}</Text>
            </View>
            <Pressable
              style={styles.editChip}
              onPress={() => jumpForKind(f.kind)}
              accessibilityRole="button"
              accessibilityLabel={`Edit ${f.name}`}>
              <Icon name="edit" size={12} color={INK} />
              <Text style={styles.editChipText}>Edit</Text>
            </Pressable>
          </View>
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
          <View style={styles.detailLeft}>
            <Icon name="doc" size={15} color={BODY} />
            <Text style={styles.detailLabel}>Status</Text>
          </View>
          <View style={[styles.statusPill, s.submitted && styles.statusPillDone]}>
            <Text style={[styles.statusPillText, s.submitted && styles.statusPillTextDone]}>{statusLabel}</Text>
          </View>
        </View>

        <View style={[styles.detailRow, styles.detailBorder]}>
          <View style={styles.detailLeft}>
            <Icon name="sync" size={15} color={BODY} />
            <Text style={styles.detailLabel}>Attempts</Text>
          </View>
          <Text style={styles.detailValue}>{`${s.attemptsUsed} / ${attemptsMax}`}</Text>
        </View>

        <Pressable
          style={[styles.detailRow, styles.detailBorder]}
          onPress={() => setRubricOpen(true)}
          accessibilityRole="button"
          accessibilityLabel="Open RACE rubric details">
          <View style={styles.detailLeft}>
            <Icon name="book" size={15} color={BODY} />
            <Text style={styles.detailLabel}>{w.assessment || 'RACE rubric'}</Text>
          </View>
          <Icon name="arrowRight" size={15} color={INK} />
        </Pressable>

        <View style={[styles.detailRow, styles.detailBorder]}>
          <View style={styles.detailLeft}>
            <Icon name="balance" size={15} color={BODY} />
            <Text style={styles.detailLabel}>Weight</Text>
          </View>
          <Text style={styles.detailValue}>{w.weight || w.countsToward || '10%'}</Text>
        </View>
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

const styles = StyleSheet.create({
  flex: { flex: 1 },
  cardInner: { gap: 12 },
  cardHeading: { fontSize: 16.5, fontWeight: '700', color: INK, letterSpacing: -0.2 },
  crumbs: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  crumb: { fontSize: 13, color: '#456080', fontWeight: '500' },
  crumbP: { fontSize: 12 },
  crumbLast: { color: '#456080' },
  crumbSep: { fontSize: 13, color: '#9CB0C7' },
  due: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 6,
    backgroundColor: AMBER_SOFT,
  },
  dueP: { alignSelf: 'flex-start' },
  dueText: { fontSize: 12.5, fontWeight: '600', color: AMBER_TEXT },
  dueTextP: { fontSize: 12 },
  progressBox: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: BORDER,
  },
  progressRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  progressRowCompact: { flexWrap: 'wrap', gap: 6, width: '100%' },
  progressLabel: { fontSize: 12.5, color: BODY },
  progressCount: { fontSize: 12.5, fontWeight: '700', color: INK },
  progressTrack: { width: 150, height: 8, borderRadius: 99, backgroundColor: '#DCE5F0', overflow: 'hidden' },
  progressTrackCompact: { width: 64 },
  progressFill: { height: '100%', borderRadius: 99, backgroundColor: NAVY },
  progressPct: { fontSize: 12.5, fontWeight: '700', color: INK },
  scenarioText: { fontSize: 13, lineHeight: 19, color: INK },
  scenarioBold: { fontWeight: '700', color: INK },
  steps: { gap: 12, marginTop: 2 },
  stepRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  stepNum: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: '#E5EEF8',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  stepNumText: { fontSize: 12, fontWeight: '700', color: NAVY },
  stepTitle: { fontSize: 13, fontWeight: '700', color: INK },
  stepBody: { marginTop: 2, fontSize: 12.5, lineHeight: 18, color: BODY },
  diagramWrap: {
    marginTop: 4,
    borderRadius: 8,
    overflow: 'hidden',
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
  },
  diagramImg: { width: '100%', height: 158 },
  cbcBox: {
    marginTop: 2,
    padding: 12,
    borderRadius: 8,
    backgroundColor: SOFT_BG,
    borderWidth: 1,
    borderColor: BORDER,
    gap: 6,
  },
  cbcHead: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  cbcTitle: { fontSize: 13, fontWeight: '700', color: INK },
  cbcBody: { fontSize: 12, lineHeight: 17.5, color: BODY },
  cbcTagRow: { flexDirection: 'row', justifyContent: 'flex-end', marginTop: 2 },
  cbcTag: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 6, backgroundColor: GREEN_SOFT },
  cbcTagText: { fontSize: 11.5, fontWeight: '600', color: GREEN_TEXT },
  resList: { gap: 0 },
  resRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10 },
  resRowBorder: { borderTopWidth: 1, borderTopColor: '#EDF2F8' },
  resIconBox: { width: 26, alignItems: 'center', justifyContent: 'center' },
  pdfBadge: {
    paddingHorizontal: 4,
    paddingVertical: 2,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: '#9FB1C6',
    backgroundColor: '#F8FAFD',
  },
  pdfText: { fontSize: 8.5, fontWeight: '700', color: NAVY },
  resInline: { fontSize: 12.5, lineHeight: 17.5 },
  resTitleStrong: { fontSize: 12.5, fontWeight: '700', color: INK },
  resMeta: { fontSize: 12, color: BODY, lineHeight: 17 },
  watchBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    height: 30,
    borderRadius: 6,
    backgroundColor: NAVY,
  },
  watchBtnText: { fontSize: 12, fontWeight: '600', color: '#FFFFFF' },
  downloadBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    height: 30,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#CBD7E6',
    backgroundColor: '#FFFFFF',
  },
  downloadBtnText: { fontSize: 12, fontWeight: '600', color: INK },
  checkList: { gap: 12 },
  checkRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  checkCircle: {
    width: 21,
    height: 21,
    borderRadius: 10.5,
    borderWidth: 1.5,
    borderColor: '#BCCBDD',
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  checkCircleDone: { borderColor: GREEN, backgroundColor: GREEN },
  checkTitle: { fontSize: 13, fontWeight: '700', color: INK },
  checkSub: { marginTop: 2, fontSize: 11.5, lineHeight: 16, color: BODY },
  vivaBtn: {
    height: 40,
    borderRadius: 7,
    backgroundColor: NAVY,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 4,
  },
  vivaBtnText: { fontSize: 13.5, fontWeight: '600', color: '#FFFFFF' },
  submitBtn: {
    height: 40,
    borderRadius: 7,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  submitBtnP: { height: 44 },
  submitBtnMuted: { backgroundColor: '#E8EEF5', borderWidth: 1, borderColor: '#D6E0EC' },
  submitBtnReady: { backgroundColor: NAVY },
  submitBtnDone: { backgroundColor: GREEN },
  submitBtnText: { fontSize: 13.5, fontWeight: '600', color: '#7C8FA6' },
  submitBtnTextOn: { color: '#FFFFFF' },
  feedbackLink: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, marginTop: 2 },
  feedbackLinkText: { fontSize: 12, fontWeight: '600', color: NAVY },
  fileList: { gap: 0 },
  fileRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10 },
  fileIconBox: { width: 22, alignItems: 'center', justifyContent: 'center' },
  fileName: { fontSize: 12.5, fontWeight: '600', color: INK },
  fileSize: { marginTop: 2, fontSize: 11.5, color: BODY },
  editChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    height: 28,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#CBD7E6',
    backgroundColor: '#FFFFFF',
  },
  editChipText: { fontSize: 12, fontWeight: '600', color: INK },
  detailsList: { gap: 0 },
  detailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
  },
  detailBorder: { borderTopWidth: 1, borderTopColor: '#EDF2F8' },
  detailLeft: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  detailLabel: { fontSize: 13, color: BODY, fontWeight: '500' },
  detailValue: { fontSize: 13.5, fontWeight: '700', color: INK },
  statusPill: { paddingHorizontal: 10, paddingVertical: 3, borderRadius: 6, backgroundColor: AMBER_SOFT },
  statusPillDone: { backgroundColor: GREEN_SOFT },
  statusPillText: { fontSize: 12, fontWeight: '700', color: AMBER_TEXT },
  statusPillTextDone: { color: GREEN_TEXT },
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
    borderRadius: 12,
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
