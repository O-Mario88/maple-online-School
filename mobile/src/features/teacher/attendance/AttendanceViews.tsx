import { Image } from '@/components/picture';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { Icon } from '@/components/icon';
import { PremiumTiles } from '@/features/portal/Premium';
import type { TeacherMe } from '@/features/teacher/frame/TeacherFrame';
import { BLUE, BODY, INK, MUTED, Panel } from '@/features/teacher/frame/TeacherParts';
import { toast } from '@/lib/toast';
import type { AttendanceStatusKey, EngagementLevelKey } from '@/mock/teacher-attendance';
import { initialsOf } from '@/features/command/kit/CommandFrame';
import type { Picture } from '@/components/picture';
import { type RegisterRowView, type RegisterView, type ReviewView, sessionLabel } from './attendance-data';
import { AddRecording } from './AddRecording';
import { ADD_RECORDING, NEEDS_REVIEW, NO_RECORDING, type PanelAction, panelFor } from './review-panels';
import { ReviewPanelView, SmallButton } from './ReviewPanelView';
import { ATTENDANCE_REF_WIDTH, s, s as deskS } from './AttendanceViews.styles';
import { phoneS } from './AttendanceViews.phoneStyles';
import { PhoneScroll } from '@/features/teacher/frame/PhoneScroll';
import { Maple } from '@/constants/maple';
import { PAGE_TITLE } from '@/lib/fonts/type';
import { useTitleType } from '@/lib/page-scale';

import { VideoQuestions } from './VideoQuestions';

export { ATTENDANCE_REF_WIDTH };

/** The register's controls on the Go API (real builds); without it the page is the design's sample. */
export interface RegisterLive {
  /** Keeps the rows' statuses, reasons and notes; answers why not, or nothing when it did. */
  save: (rows: RegisterRowView[]) => Promise<string | undefined>;
  /** Downloads the register as a CSV report; answers why not, or nothing when it did. */
  download: () => Promise<string | undefined>;
  /** Opens the class's recording at a point, in seconds. */
  play: (startsAt: number) => void;
  /** What the class left besides its register; read() asks for it, again() after it failed. */
  review: { data?: ReviewView; failed: boolean; read: () => void; again: () => void };
  /** Puts a recording with the class by its web address; answers why not, or nothing when it did. */
  addRecording: (url: string, seconds: number) => Promise<string | undefined>;
  /** The lesson the class taught, whose recording can hold questions. */
  lesson?: number;
}

const REGISTER_SIDE = 'Attendance & Engagement';
const NOTHING_LEFT: ReviewView = { questions: [], resources: [], changes: [] };
const PAGE_SIZE = 10;
const SAMPLE_NOTES = 'Lost internet connection at 10:20 but rejoined at 10:40';
const FILTERS: readonly (AttendanceStatusKey | 'All')[] = ['All', 'Present Engaged', 'Present Passive', 'Partial', 'Late', 'Absent', 'Excused'];

const STATUS_CYCLE: readonly AttendanceStatusKey[] = [
  'Present Engaged',
  'Present Passive',
  'Partial',
  'Late',
  'Absent',
  'Excused',
];

const STATUS_STYLE: Readonly<
  Record<AttendanceStatusKey, { bg: string; fg: string; badgeBg: string; glyph: string }>
> = {
  'Present Engaged': { bg: Maple.successSoft, fg: Maple.successText, badgeBg: Maple.successText, glyph: '✓' },
  'Present Passive': { bg: Maple.blueSelected, fg: Maple.blue, badgeBg: Maple.blue, glyph: '✓' },
  Partial: { bg: Maple.warningSoft, fg: Maple.warningText, badgeBg: Maple.warning, glyph: 'P' },
  Late: { bg: Maple.blueSelected, fg: Maple.blue, badgeBg: Maple.blue, glyph: '🕒' },
  Absent: { bg: Maple.errorSoft, fg: Maple.errorText, badgeBg: Maple.error, glyph: '✕' },
  Excused: { bg: Maple.blueSoft, fg: Maple.body, badgeBg: Maple.secondary, glyph: '●' },
};

/**
 * Image 2 — Post-Class Attendance & Engagement Register (`/(teacher)/attendance/[sessionId]`).
 * Reviews auto-calculated attendance statuses, allows audited manual overrides with reason codes,
 * and previews auto-generated recording chapters.
 */
export function AttendanceDesk({ r, phone = false, live }: { r: RegisterView; me: TeacherMe; phone?: boolean; live?: RegisterLive }) {
  // Phones: the same page without the class menu, stacked in one column.
  const s = phone ? phoneS : deskS;
  // On a desk the title is written so it is the Accounting page's 32 on screen; a phone has its own 27.
  const type = useTitleType();
  const [rows, setRows] = useState<RegisterRowView[]>(r.students);
  // Live: the rows changed since the register was saved, and the status the Filter shows.
  const [dirty, setDirty] = useState<Record<string, boolean>>({});
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>('All');
  const [busy, setBusy] = useState(false);
  // Live: when the API answers with the register again (after a save), its rows replace the page's, but for any the
  // teacher has changed and not yet saved.
  const dirtyRef = useRef(dirty);
  useEffect(() => {
    dirtyRef.current = dirty;
  }, [dirty]);
  useEffect(() => {
    if (!live) return;
    setRows((prev) => r.students.map((st) => (dirtyRef.current[st.id] ? (prev.find((p) => p.id === st.id) ?? st) : st)));
  }, [live, r.students]);
  const [selectedIds, setSelectedIds] = useState<Record<string, boolean>>({});
  const [activeTab, setActiveTab] = useState<
    'Attendance Register' | 'Engagement Analytics' | 'Participation Details' | 'Notes & Follow-up'
  >('Attendance Register');
  const [query, setQuery] = useState('');
  const [activeSide, setActiveSide] = useState(REGISTER_SIDE);
  const [page, setPage] = useState(1);
  const [adding, setAdding] = useState(false);

  // What the side menu, or the tabs over the register, have open.
  const showing = activeSide === REGISTER_SIDE ? activeTab : activeSide;
  const recorded = live ? Boolean(r.recordingUrl) : true;
  const left = live ? live.review.data : r.review;
  const waiting = NEEDS_REVIEW.includes(showing) && !left;
  const panel = panelFor(showing, { r, rows, review: left ?? NOTHING_LEFT, recorded });
  const open = (name: string) => {
    if (NEEDS_REVIEW.includes(name)) live?.review.read();
  };
  const play = () => (live ? live.play(0) : toast('Playing class recording from 00:00.'));
  const act = (does: PanelAction) => {
    if (does === 'play') play();
    else if (does === 'add-recording') setAdding(true);
    else router.push(does);
  };

  // Manual Override state: the sample opens on James T. (row #4); a live register on the first learner the
  // teacher gave a reason for, or its first learner.
  const first = live ? (r.students.find((st) => st.reasonCode) ?? r.students[0]) : undefined;
  const reasonIndex = (code?: string) => Math.max(0, code ? r.reasonCodes.indexOf(code) : 0);
  const [overrideStudentId, setOverrideStudentId] = useState<string>(first?.id ?? 'st-4');
  const [overrideStatus, setOverrideStatus] = useState<AttendanceStatusKey>(first?.status ?? 'Partial');
  const [overrideReasonIdx, setOverrideReasonIdx] = useState(reasonIndex(first?.reasonCode));
  const [overrideNotes, setOverrideNotes] = useState(live ? (first?.overrideNotes ?? '') : SAMPLE_NOTES);

  const overrideStudent: RegisterRowView | undefined =
    rows.find((st) => st.id === overrideStudentId) ?? rows[3] ?? rows[0];

  const selectStudentForOverride = (st: RegisterRowView) => {
    setOverrideStudentId(st.id);
    setOverrideStatus(st.status);
    setOverrideNotes(st.overrideNotes ?? (live ? '' : SAMPLE_NOTES));
    if (live) setOverrideReasonIdx(reasonIndex(st.reasonCode));
  };

  const cycleRowStatus = (st: RegisterRowView) => {
    const idx = STATUS_CYCLE.indexOf(st.status);
    const nextStatus = STATUS_CYCLE[(idx + 1) % STATUS_CYCLE.length];
    setRows((prev) =>
      prev.map((item) => (item.id === st.id ? { ...item, status: nextStatus } : item)),
    );
    setDirty((prev) => ({ ...prev, [st.id]: true }));
    setOverrideStudentId(st.id);
    setOverrideStatus(nextStatus);
  };

  // Live: keeps the rows on the API, then forgets they changed.
  const keep = async (changed: RegisterRowView[], done: string) => {
    if (!live) return;
    if (!changed.length) {
      toast('There are no changes to save.');
      return;
    }
    setBusy(true);
    const refused = await live.save(changed);
    setBusy(false);
    if (refused) {
      toast(refused);
      return;
    }
    setDirty((prev) => Object.fromEntries(Object.entries(prev).filter(([id]) => !changed.some((c) => c.id === id))));
    toast(done);
  };

  const applyManualOverride = () => {
    if (!overrideStudent) return;
    const reason = r.reasonCodes[overrideReasonIdx % r.reasonCodes.length];
    const updated = { ...overrideStudent, status: overrideStatus, reasonCode: reason, overrideNotes };
    setRows((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
    const done = `Audited override saved for ${updated.name}: ${overrideStatus} (${reason}).`;
    if (live) void keep([updated], done);
    else toast(done);
  };

  const saveChanges = () => {
    if (!live) {
      toast('Saved attendance register changes.');
      return;
    }
    const changed = rows.filter((st) => dirty[st.id]);
    void keep(changed, `Saved ${changed.length} ${changed.length === 1 ? 'change' : 'changes'} to the register.`);
  };

  const download = async () => {
    if (!live) {
      toast('Downloaded attendance & engagement CSV report.');
      return;
    }
    const refused = await live.download();
    toast(refused ?? 'Downloaded attendance & engagement CSV report.');
  };

  const nextFilter = () => {
    if (!live) {
      toast('Filtered attendance register.');
      return;
    }
    const next = FILTERS[(FILTERS.indexOf(filter) + 1) % FILTERS.length];
    setFilter(next);
    setPage(1);
    toast(next === 'All' ? 'Showing every student.' : `Showing ${next} students.`);
  };

  const bulkMark = () => {
    if (!live) {
      toast('Marked selected students Present Engaged.');
      return;
    }
    const chosen = rows.filter((st) => selectedIds[st.id]);
    if (!chosen.length) {
      toast('Select students first.');
      return;
    }
    setRows((prev) => prev.map((st) => (selectedIds[st.id] ? { ...st, status: 'Present Engaged' } : st)));
    setDirty((prev) => ({ ...prev, ...Object.fromEntries(chosen.map((st) => [st.id, true])) }));
    toast(`Marked ${chosen.length} selected ${chosen.length === 1 ? 'student' : 'students'} Present Engaged. Save Changes to keep it.`);
  };

  const filtered = rows.filter(
    (st) =>
      (!query.trim() || st.name.toLowerCase().includes(query.trim().toLowerCase())) &&
      (filter === 'All' || st.status === filter),
  );
  // The sample lists ten of the learners it counts; a live register pages through all of them.
  const total = live ? filtered.length : Number(r.kpis.find((k) => k.id === 'total')?.value ?? filtered.length);
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const shown = live ? filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE) : filtered;
  const firstShown = total ? (live ? (page - 1) * PAGE_SIZE + 1 : 1) : 0;
  const lastShown = live ? (page - 1) * PAGE_SIZE + shown.length : Math.min(PAGE_SIZE, total);

  return (
    <View style={s.page}>
      {/* Page Header: the title starts at the page's left edge, above the class menu */}
      <View style={s.headerRow}>
        <View style={{ flex: 1, gap: 3 }}>
          <Text style={phone ? s.pageTitle : [s.pageTitle, type.title]} {...PAGE_TITLE}>
            Attendance & Engagement Register
          </Text>
          <View style={s.metaRow}>
            <Text style={s.metaText}>
              {r.dateLabel}   •   {r.timeLabel}   •   {r.course}
            </Text>
            <View style={s.completedPill}>
              <Text style={s.completedPillText}>{live ? sessionLabel(r) : 'Session Completed'}</Text>
            </View>
          </View>
        </View>

        <View style={s.headerBtns}>
          <Pressable accessibilityRole="button"
            style={s.outlineBtn}
            onPress={() => void download()}>
            <Icon name="download" size={13} color={INK} />
            <Text style={s.outlineBtnText}>Download Report</Text>
          </Pressable>
          <Pressable accessibilityRole="button"
            style={s.saveBtn}
            disabled={busy}
            accessibilityState={{ busy }}
            onPress={saveChanges}>
            <Text style={s.saveBtnText}>Save Changes</Text>
          </Pressable>
        </View>
      </View>

      {/* 7 KPI Summary Cards: across the page on a desk, so each has room for its label */}
      {phone ? null : (
        <View style={s.kpiRow}>
          {r.kpis.map((k) => (
            <View key={k.id} style={s.kpiCard}>
              {k.icon ? (
                k.id === 'engaged' ? (
                  <Icon name={k.icon} size={22} color={k.color} />
                ) : (
                  <View style={[s.kpiIconCircle, { backgroundColor: k.color }]}>
                    <Icon name={k.icon} size={13} color={Maple.surface} />
                  </View>
                )
              ) : null}
              <View style={{ gap: 1 }}>
                <Text style={s.kpiVal}>{k.value}</Text>
                <Text style={s.kpiLabel}>{k.label}</Text>
              </View>
            </View>
          ))}
        </View>
      )}

      <View style={s.body}>
        {/* Left Sidebar with Course Header */}
        <View style={s.leftSide}>
          <Pressable accessibilityRole="button"
            style={s.backRow}
            onPress={() => router.push('/teach/calendar')}>
            <Icon name="arrowLeft" size={13} color={BLUE} />
            <Text style={s.backText}>Back to Live Classes</Text>
          </Pressable>

          <View style={s.courseCard}>
            <Thumb source={r.courseThumb} style={s.courseThumb} />
            <View style={{ flex: 1, gap: 1 }}>
              <Text style={s.courseTitle}>{r.course}</Text>
              <Text style={s.courseSub}>{r.topic}</Text>
            </View>
          </View>

          <View style={s.sideList}>
            {r.sideNav.map((item) => {
              const on = item.label === activeSide;
              return (
                <Pressable accessibilityRole="button" accessibilityState={{ selected: on }}
                  key={item.label}
                  style={[s.sideItem, on && s.sideItemOn]}
                  onPress={() => {
                    setActiveSide(item.label);
                    open(item.label);
                  }}>
                  <Icon name={item.icon} size={15} color={on ? BLUE : Maple.body} />
                  <Text style={[s.sideText, on && s.sideTextOn]} numberOfLines={1}>
                    {item.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        {/* Center Main Column */}
        <View style={s.centerCol}>
          {/* 7 KPI Summary Cards, as tiles on a phone */}
          {phone ? (
            <PremiumTiles title="Today's Register" subtitle="Attendance and engagement for this class." minHeight={132} items={r.kpis.map((k) => ({ label: k.label, value: k.value, icon: k.icon ?? 'people', tone: 'blue' as const, color: k.color }))} />
          ) : null}

          {/* Main Register Table Card */}
          {activeSide !== REGISTER_SIDE && panel ? (
            <Panel style={s.tableCard}>
              <ReviewPanelView panel={panel} waiting={waiting} failed={live?.review.failed} onRetry={live?.review.again} onAct={act} phone={phone} />
            </Panel>
          ) : (
          <Panel style={s.tableCard}>
            {/* Tabs + Search / Filter / Bulk Actions */}
            <View style={s.tableTopBar}>
              <PhoneScroll phone={phone}>
                  <View style={s.tabsRow}>
                  {(
                    [
                      'Attendance Register',
                      'Engagement Analytics',
                      'Participation Details',
                      'Notes & Follow-up',
                    ] as const
                  ).map((t) => {
                    const on = activeTab === t;
                    return (
                      <Pressable accessibilityRole="button" accessibilityState={{ selected: on }}
                        key={t}
                        style={[s.tabBtn, on && s.tabBtnOn]}
                        onPress={() => {
                          setActiveTab(t);
                          open(t);
                        }}>
                        <Text style={[s.tabBtnText, on && s.tabBtnTextOn]}>{t}</Text>
                      </Pressable>
                    );
                  })}
                </View>
              </PhoneScroll>

              {panel ? null : (
              <View style={s.tableControls}>
                <View style={s.searchBox}>
                  <Icon name="search" size={12} color={MUTED} />
                  <TextInput
                    value={query}
                    onChangeText={setQuery}
                    placeholder="Search students..."
                    accessibilityLabel="Search students"
                    placeholderTextColor={MUTED}
                    style={s.searchInput}
                  />
                </View>

                <Pressable accessibilityRole="button"
                  style={s.filterBtn}
                  onPress={nextFilter}>
                  <Icon name="list" size={11} color={INK} />
                  <Text style={s.filterBtnText}>Filter</Text>
                </Pressable>

                <Pressable accessibilityRole="button"
                  style={s.filterBtn}
                  onPress={bulkMark}>
                  <Text style={s.filterBtnText}>Bulk Actions</Text>
                  <Icon name="chevronDown" size={10} color={INK} />
                </Pressable>
              </View>
              )}
            </View>
            {panel ? <ReviewPanelView panel={panel} waiting={waiting} failed={live?.review.failed} onRetry={live?.review.again} onAct={act} phone={phone} /> : (
              <>

            {/* Table Header */}
            <View style={s.thRow}>
              <View style={s.colCheck}>
                <View style={s.checkbox} />
              </View>
              <Text style={[s.thText, s.colNum]}>#</Text>
              <Text style={[s.thText, s.colStudent]}>Student</Text>
              <Text style={[s.thText, s.colStatus]}>Attendance Status</Text>
              <Text style={[s.thText, s.colEngage]}>Engagement Level</Text>
              <Text style={[s.thText, s.colTime]}>Join Time</Text>
              <Text style={[s.thText, s.colTime]}>Leave Time</Text>
              <Text style={[s.thText, s.colDur]}>Duration</Text>
              <Text style={[s.thText, s.colAct]}>Actions</Text>
            </View>

            {/* Table Rows */}
            {shown.map((st) => {
              const checked = Boolean(selectedIds[st.id]);
              const isSelectedOverride = st.id === overrideStudent?.id;
              const stStyle = STATUS_STYLE[st.status];
              return (
                <Pressable accessible={false} focusable={false}
                  key={st.id}
                  style={[s.trRow, isSelectedOverride && s.trRowHighlighted]}
                  onPress={() => selectStudentForOverride(st)}>
                  <Pressable accessibilityRole="checkbox" accessibilityState={{ checked }} accessibilityLabel={`Select ${st.name}`}
                    style={s.colCheck}
                    onPress={() =>
                      setSelectedIds((prev) => ({ ...prev, [st.id]: !prev[st.id] }))
                    }>
                    <View style={[s.checkbox, checked && s.checkboxOn]}>
                      {checked ? <Text style={s.checkboxTick}>✓</Text> : null}
                    </View>
                  </Pressable>

                  <Text style={[s.tdNum, s.colNum]}>{st.num}</Text>

                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ selected: isSelectedOverride }}
                    accessibilityHint="Opens their attendance to correct"
                    style={[s.studentCell, s.colStudent]}
                    onPress={() => selectStudentForOverride(st)}>
                    <Face source={st.photo} name={st.name} style={s.avatar} />
                    <View style={{ gap: 1 }}>
                      <Text style={s.studentName}>{st.name}</Text>
                      <Text style={s.studentCohort}>{st.cohort}</Text>
                    </View>
                  </Pressable>

                  <View style={s.colStatus}>
                    <Pressable accessibilityRole="button"
                      style={[s.statusPill, { backgroundColor: stStyle.bg }]}
                      onPress={() => cycleRowStatus(st)}>
                      <View style={[s.statusGlyphCircle, { backgroundColor: stStyle.badgeBg }]}>
                        <Text aria-hidden style={s.statusGlyphText}>{stStyle.glyph}</Text>
                      </View>
                      <Text style={[s.statusPillText, { color: stStyle.fg }]}>{st.status}</Text>
                      <View style={{ flex: 1 }} />
                      <Icon name="chevronDown" size={9} color={stStyle.fg} />
                    </Pressable>
                  </View>

                  <View style={[s.engageCell, s.colEngage]}>
                    {st.engagementPct != null ? (
                      <>
                        <SignalBars level={st.engagementLevel} />
                        <Text style={s.engageLabel}>{st.engagementLevel}</Text>
                        <Text style={s.engagePct}>{st.engagementPct}%</Text>
                      </>
                    ) : (
                      <Text style={s.tdMuted}>—</Text>
                    )}
                  </View>

                  <Text style={[s.tdText, s.colTime]}>{st.joinTime}</Text>
                  <Text style={[s.tdText, s.colTime]}>{st.leaveTime}</Text>
                  <Text style={[s.tdText, s.colDur]}>{st.duration}</Text>

                  <View style={[s.colAct, { alignItems: 'center' }]}>
                    <Text style={s.dotsMenu}>⋮</Text>
                  </View>
                </Pressable>
              );
            })}

            {/* Pagination Footer */}
            <View style={s.paginationRow}>
              <Text style={s.paginationInfo}>
                Showing {firstShown}–{lastShown} of {total} students
              </Text>

              <View style={s.pageBtns}>
                {Array.from({ length: pageCount }, (_, i) => i + 1).map((n) => {
                  const on = page === n;
                  return (
                    <Pressable accessibilityRole="button" accessibilityState={{ selected: on }}
                      key={n}
                      style={[s.pageBtn, on && s.pageBtnOn]}
                      onPress={() => setPage(n)}>
                      <Text style={[s.pageBtnText, on && s.pageBtnTextOn]}>{n}</Text>
                    </Pressable>
                  );
                })}
                <Pressable accessibilityRole="button" accessibilityLabel="Next page"
                  style={s.pageBtn}
                  onPress={() => setPage((p) => (p < pageCount ? p + 1 : 1))}>
                  <Icon name="arrowRight" size={11} color={INK} />
                </Pressable>
              </View>

              <View style={s.rowsPerPage}>
                <Text style={s.paginationInfo}>Rows per page</Text>
                <View style={s.rowsSelect}>
                  <Text style={s.rowsSelectText}>10</Text>
                  <Icon name="chevronDown" size={9} color={INK} />
                </View>
              </View>
            </View>
              </>
            )}
          </Panel>
          )}
        </View>

        {/* Right Column: Recording & Chapters + Manual Override */}
        <View style={s.rightCol}>
          {/* Top Card: Recording & Chapters */}
          <Panel style={s.rightCard}>
            <Text style={s.rightCardTitle}>Recording & Chapters</Text>

            {recorded ? null : (
              <>
                <Text style={s.noRecording}>{NO_RECORDING}</Text>
                <SmallButton label={ADD_RECORDING.label} onPress={() => setAdding(true)} />
              </>
            )}
            {recorded ? (
              <>
            {/* Video Preview Box */}
            <View style={s.videoBox}>
              <Thumb source={r.videoThumb} style={StyleSheet.absoluteFill} />
              {/* The sample's board is drawn over its picture; a real recording's picture is its own board. */}
              {live ? null : (
                <View style={s.videoBoardOverlay}>
                  <Text style={s.videoBoardEq}>x² − 5x + 6 = 0</Text>
                  <Text style={s.videoBoardSub}>(x − 2)(x − 3) = 0</Text>
                  <Text style={s.videoBoardSub}>x = 2  or  x = 3</Text>
                </View>
              )}
              <Pressable
                style={s.playOverlayCircle}
                accessibilityRole="button"
                accessibilityLabel="Play the class recording"
                onPress={play}>
                <Icon name="playFill" size={18} color={Maple.surface} />
              </Pressable>

              <View style={s.videoControlsBar}>
                <View style={s.videoScrubberTrack}>
                  <View style={s.videoScrubberDot} />
                </View>
                <View style={s.videoControlsBottomRow}>
                  <Icon name="playFill" size={10} color={Maple.surface} />
                  <Text style={s.videoTimeText}>0:00 / {r.recordingLength ?? '1:00:00'}</Text>
                  <View style={{ flex: 1 }} />
                  <View style={s.speedChip}>
                    <Text style={s.speedChipText}>1x</Text>
                  </View>
                  <View style={s.speedChip}>
                    <Text style={s.speedChipText}>1x</Text>
                  </View>
                  <Icon name="expand" size={10} color={Maple.surface} />
                </View>
              </View>
            </View>

            <Text style={s.chaptersSubTitle}>Auto-Generated Chapters</Text>

            <View style={s.chaptersList}>
              {r.chapters.map((ch) => (
                <Pressable accessibilityRole="button"
                  key={ch.id}
                  style={s.chapterRow}
                  onPress={() =>
                    live
                      ? live.play(ch.startsAt ?? 0)
                      : toast(`Jumped recording to ${ch.timestamp} — ${ch.title.replace('\n', ' ')}`)
                  }>
                  <Text style={s.chapterTime}>{ch.timestamp}</Text>
                  <Thumb source={ch.thumb} style={s.chapterThumb} />
                  <View style={{ flex: 1 }}>
                    <Text style={s.chapterTitle}>{ch.title}</Text>
                    <Text style={s.chapterDur}>{ch.duration}</Text>
                  </View>
                  <Text style={s.dotsMenu}>⋮</Text>
                </Pressable>
              ))}
            </View>
              </>
            ) : null}
            {recorded && live?.lesson ? <VideoQuestions lesson={live.lesson} /> : null}
            {live ? <AddRecording visible={adding} onClose={() => setAdding(false)} add={live.addRecording} /> : null}
          </Panel>

          {/* Bottom Card: Audited Manual Override */}
          <Panel style={s.rightCard}>
            <View style={s.overrideHeader}>
              <Text style={s.rightCardTitle}>Manual Override</Text>
              <Icon name="close" size={12} color={MUTED} />
            </View>

            {overrideStudent ? (
              <View style={s.overrideStudentRow}>
                <Face source={overrideStudent.photo} name={overrideStudent.name} style={s.overrideAvatar} />
                <View>
                  <Text style={s.overrideName}>{overrideStudent.name}</Text>
                  <Text style={s.overrideCohort}>{overrideStudent.cohort}</Text>
                </View>
              </View>
            ) : null}

            <View style={s.overrideSelectsRow}>
              <View style={{ flex: 1, gap: 4 }}>
                <Text style={s.overrideFieldLabel}>Attendance Status</Text>
                <Pressable accessibilityRole="button"
                  style={s.overrideDropdown}
                  onPress={() => {
                    const idx = STATUS_CYCLE.indexOf(overrideStatus);
                    setOverrideStatus(STATUS_CYCLE[(idx + 1) % STATUS_CYCLE.length]);
                  }}>
                  <View
                    style={[
                      s.statusGlyphCircle,
                      { backgroundColor: STATUS_STYLE[overrideStatus].badgeBg },
                    ]}>
                    <Text aria-hidden style={s.statusGlyphText}>
                      {STATUS_STYLE[overrideStatus].glyph}
                    </Text>
                  </View>
                  <Text style={s.overrideDropdownText} numberOfLines={1}>
                    {overrideStatus}
                  </Text>
                  <Icon name="chevronDown" size={9} color={BODY} />
                </Pressable>
              </View>

              <View style={{ flex: 1, gap: 4 }}>
                <Text style={s.overrideFieldLabel}>Reason Code</Text>
                <Pressable accessibilityRole="button"
                  style={s.overrideDropdown}
                  onPress={() => setOverrideReasonIdx((i) => i + 1)}>
                  <Text style={s.overrideDropdownText} numberOfLines={1}>
                    {r.reasonCodes[overrideReasonIdx % r.reasonCodes.length]}
                  </Text>
                  <Icon name="chevronDown" size={9} color={BODY} />
                </Pressable>
              </View>
            </View>

            <View style={{ gap: 4 }}>
              <Text style={s.overrideFieldLabel}>Notes (optional)</Text>
              <TextInput
                value={overrideNotes}
                onChangeText={setOverrideNotes}
                accessibilityLabel="Notes (optional)"
                multiline
                style={s.overrideNotesInput}
              />
            </View>

            <View style={s.overrideBtnsRow}>
              <Pressable accessibilityRole="button"
                style={s.overrideCancelBtn}
                onPress={() => overrideStudent && selectStudentForOverride(overrideStudent)}>
                <Text style={s.overrideCancelText}>Cancel</Text>
              </Pressable>
              <Pressable accessibilityRole="button" style={s.overrideUpdateBtn} disabled={busy} accessibilityState={{ busy }} onPress={applyManualOverride}>
                <Text style={s.overrideUpdateText}>Update</Text>
              </Pressable>
            </View>
          </Panel>
        </View>
      </View>
    </View>
  );
}

export function AttendancePhone({ r, me, live }: { r: RegisterView; me: TeacherMe; live?: RegisterLive }) {
  return (
    <ScrollView automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" style={{ flex: 1, backgroundColor: Maple.canvas }}>
      <AttendanceDesk r={r} me={me} phone live={live} />
    </ScrollView>
  );
}

type PictureStyle = Parameters<typeof Image>[0]['style'];

/** A picture, or the frame it sits in when the class has none. */
function Thumb({ source, style }: { source?: Picture; style: PictureStyle }) {
  if (source === undefined) return <View style={[style as object, { backgroundColor: Maple.blueSoft }]} />;
  return <Image decorative source={source} style={style} contentFit="cover" />;
}

/** A learner's photo, or their initials when they have none. */
function Face({ source, name, style }: { source?: Picture; name: string; style: PictureStyle }) {
  if (source !== undefined) return <Image decorative source={source} style={style} contentFit="cover" />;
  return (
    <View style={[style as object, { backgroundColor: Maple.blueSoft, alignItems: 'center', justifyContent: 'center' }]}>
      <Text aria-hidden style={{ fontSize: 11, fontWeight: '800', color: INK }}>{initialsOf(name)}</Text>
    </View>
  );
}

function SignalBars({ level }: { level: EngagementLevelKey }) {
  const color =
    level === 'High' ? Maple.successText : level === 'Medium' ? Maple.warning : Maple.error;
  const activeCount = level === 'High' ? 3 : level === 'Medium' ? 2 : 1;
  return (
    <View style={s.signalWrap}>
      {[5, 8, 11].map((h, idx) => (
        <View
          key={h}
          style={[
            s.signalBar,
            {
              height: h,
              backgroundColor: idx < activeCount ? color : Maple.borderStrong,
            },
          ]}
        />
      ))}
    </View>
  );
}
