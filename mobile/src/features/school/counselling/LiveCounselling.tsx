/**
 * School Admin / Staff › Guidance & Counselling Workspace (`/admin/counselling`).
 *
 * Wired directly to `api/internal/counselling/` with strict confidentiality boundaries:
 * - Confidential Sessions (visible only to the signed-in counsellor who authored them)
 * - School Summary & Counsellor Roster (aggregate counts & due follow-ups for leaders only; never learner names or notes)
 * - Staff Guidance Guide (Maple's own guide following NCDC Guidance & Counselling page references)
 */
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { Icon } from '@/components/icon';
import { PageScroll } from '@/components/shell/PageScroll';
import { Button, EmptyState, ErrorText, Loading, Screen, useShell } from '@/components/ui';
import { AdminDesk, type AdminMe, AdminPhone, PageHead } from '@/features/school/kit/AdminKit';
import { BLUE, BODY, GREEN, LINE, MUTED, NAVY, RED, SOFT, WHITE } from '@/features/portal/tokens';
import { useMe } from '@/lib/auth/auth-context';
import { useUnreadCount } from '@/lib/inbox/queries';
import { PAGE_GUTTER, PAGE_TOP } from '@/lib/layout';
import { usePortal } from '@/lib/portal-context';
import { adminMe } from '@/lib/school/admin-me';
import { toast } from '@/lib/toast';
import { Maple } from '@/constants/maple';

import {
  type CounselSession,
  useCounsellingActions,
  useCounsellingGuide,
  useMyCounselling,
  useSchoolCounsellingSummary,
} from './counselling-api';

const TITLE = 'Counselling';
const SUBTITLE = 'Confidential learner support sessions, anonymous leadership summaries, and Maple staff guidance.';
const TABS = ['My Sessions', 'School Summary', 'Staff Guide'] as const;
type Tab = (typeof TABS)[number];

const AREAS: readonly { key: CounselSession['area']; label: string }[] = [
  { key: 'academic', label: 'Academic' },
  { key: 'career', label: 'Career' },
  { key: 'psychosocial', label: 'Psychosocial' },
];

function todayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function CounsellingWorkspace({ schoolId, person, teaching }: { schoolId: number | null; person: AdminMe; teaching: boolean }) {
  const { wide } = useShell();
  const guide = useCounsellingGuide();
  const mine = useMyCounselling();
  const summary = useSchoolCounsellingSummary(schoolId);
  const act = useCounsellingActions(schoolId);

  const [tab, setTab] = useState<Tab>('My Sessions');
  const [showForm, setShowForm] = useState(false);

  // Record session form state
  const [selectedSchoolId, setSelectedSchoolId] = useState<number | null>(null);
  const [heldOn, setHeldOn] = useState(todayIso);
  const [style, setStyle] = useState<'individual' | 'group'>('individual');
  const [area, setArea] = useState<CounselSession['area']>('academic');
  const [learnerIds, setLearnerIds] = useState<number[]>([]);
  const [notesAgreed, setNotesAgreed] = useState(false);
  const [notes, setNotes] = useState('');
  const [plan, setPlan] = useState('');
  const [referral, setReferral] = useState('');
  const [followUpOn, setFollowUpOn] = useState('');
  const [formErr, setFormErr] = useState<string | null>(null);

  const counselSchools = useMemo(() => mine.data?.schools ?? [], [mine.data]);
  const activeSchool = useMemo(
    () => counselSchools.find((s) => s.id === selectedSchoolId) ?? counselSchools[0] ?? null,
    [counselSchools, selectedSchoolId],
  );
  const sessions = useMemo(() => mine.data?.sessions ?? [], [mine.data]);

  const toggleLearner = (id: number) => {
    setLearnerIds((prev) => {
      if (style === 'individual') return prev[0] === id ? [] : [id];
      return prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
    });
  };

  const onRecordSession = async () => {
    setFormErr(null);
    if (!activeSchool) {
      setFormErr('You must be designated as a counsellor at a school to record sessions.');
      return;
    }
    if (style === 'individual' && learnerIds.length !== 1) {
      setFormErr('Select exactly one learner for an individual session.');
      return;
    }
    if (style === 'group' && learnerIds.length < 2) {
      setFormErr('Select at least two learners for a group session.');
      return;
    }
    if (notes.trim() && !notesAgreed) {
      setFormErr('Confirm that the learner agreed before recording session notes.');
      return;
    }
    try {
      await act.createSession.mutateAsync({
        school_id: activeSchool.id,
        held_on: heldOn.trim() || null,
        style,
        area,
        learner_ids: learnerIds,
        notes_agreed: notesAgreed,
        notes: notes.trim(),
        plan: plan.trim(),
        referral: referral.trim(),
        follow_up_on: followUpOn.trim() || null,
      });
      toast('Confidential counselling session recorded.');
      setLearnerIds([]);
      setNotesAgreed(false);
      setNotes('');
      setPlan('');
      setReferral('');
      setFollowUpOn('');
      setShowForm(false);
    } catch (e) {
      setFormErr(e instanceof Error ? e.message : 'Could not record counselling session.');
    }
  };

  const onCloseSession = async (s: CounselSession) => {
    try {
      await act.updateSession.mutateAsync({
        id: s.id,
        patch: {
          plan: s.plan,
          referral: s.referral,
          follow_up_on: s.follow_up_on,
          closed: true,
        },
      });
      toast('Counselling record closed.');
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Could not close session.');
    }
  };

  const loading = guide.isLoading || mine.isLoading;

  const body = loading ? (
    <Loading label="Loading counselling workspace" />
  ) : guide.isError && mine.isError ? (
    <View style={styles.state}>
      <ErrorText
        message={
          (mine.error instanceof Error && mine.error.message) ||
          (guide.error instanceof Error && guide.error.message) ||
          'Could not load counselling workspace.'
        }
      />
      <Button
        label="Try again"
        icon="sync"
        variant="secondary"
        onPress={() => {
          void guide.refetch();
          void mine.refetch();
          void summary.refetch();
        }}
      />
    </View>
  ) : (
    <View style={styles.stack}>
      {/* Confidentiality Banner */}
      <View style={styles.privacyBanner}>
        <Icon name="lock" size={18} color={BLUE} />
        <Text style={styles.privacyText}>
          Strict confidentiality: Session notes are visible only to the counsellor who recorded them. Leadership sees aggregate counts and anonymous follow-up reminders only. Learners, parents, report cards, and AI never access counselling records.
        </Text>
      </View>

      {/* Tabs */}
      <View style={styles.tabRow} accessibilityRole="tablist">
        {TABS.map((t) => {
          const on = tab === t;
          return (
            <Pressable
              key={t}
              style={[styles.tabPill, on && styles.tabPillOn]}
              onPress={() => setTab(t)}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}>
              <Text style={[styles.tabText, on && styles.tabTextOn]}>{t}</Text>
            </Pressable>
          );
        })}
      </View>

      {/* TAB 1: My Confidential Sessions */}
      {tab === 'My Sessions' ? (
        <View style={styles.stack}>
          {showForm && activeSchool ? (
            <View style={styles.card}>
              <View style={styles.cardHead}>
                <Text style={styles.cardTitle}>Record Confidential Session — {activeSchool.name}</Text>
                <Button label="Close" variant="secondary" onPress={() => setShowForm(false)} />
              </View>

              {counselSchools.length > 1 ? (
                <View style={styles.field}>
                  <Text style={styles.label}>School</Text>
                  <View style={styles.chipWrap}>
                    {counselSchools.map((s) => (
                      <Pressable accessibilityRole="button" accessibilityState={{ selected: activeSchool.id === s.id }}
                        key={s.id}
                        style={[styles.chip, activeSchool.id === s.id && styles.chipOn]}
                        onPress={() => {
                          setSelectedSchoolId(s.id);
                          setLearnerIds([]);
                        }}>
                        <Text style={[styles.chipText, activeSchool.id === s.id && styles.chipTextOn]}>{s.name}</Text>
                      </Pressable>
                    ))}
                  </View>
                </View>
              ) : null}

              <View style={styles.formGrid}>
                <View style={styles.field}>
                  <Text style={styles.label}>Session Date (YYYY-MM-DD)</Text>
                  <TextInput style={styles.input} value={heldOn} onChangeText={setHeldOn} placeholder="2026-12-20" placeholderTextColor={MUTED} />
                </View>
                <View style={styles.field}>
                  <Text style={styles.label}>Follow-up Date (optional, YYYY-MM-DD)</Text>
                  <TextInput style={styles.input} value={followUpOn} onChangeText={setFollowUpOn} placeholder="2026-12-27" placeholderTextColor={MUTED} />
                </View>
              </View>

              <View style={styles.field}>
                <Text style={styles.label}>Session Style</Text>
                <View style={styles.chipWrap}>
                  {(['individual', 'group'] as const).map((st) => (
                    <Pressable accessibilityRole="button" accessibilityState={{ selected: style === st }}
                      key={st}
                      style={[styles.chip, style === st && styles.chipOn]}
                      onPress={() => {
                        setStyle(st);
                        setLearnerIds([]);
                      }}>
                      <Text style={[styles.chipText, style === st && styles.chipTextOn]}>
                        {st === 'individual' ? 'Individual (1 learner)' : 'Group (2+ learners)'}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </View>

              <View style={styles.field}>
                <Text style={styles.label}>Guidance Area</Text>
                <View style={styles.chipWrap}>
                  {AREAS.map((a) => (
                    <Pressable accessibilityRole="button" accessibilityState={{ selected: area === a.key }} key={a.key} style={[styles.chip, area === a.key && styles.chipOn]} onPress={() => setArea(a.key)}>
                      <Text style={[styles.chipText, area === a.key && styles.chipTextOn]}>{a.label}</Text>
                    </Pressable>
                  ))}
                </View>
              </View>

              <View style={styles.field}>
                <Text style={styles.label}>Learners ({learnerIds.length} selected)</Text>
                {activeSchool.learners.length === 0 ? (
                  <Text style={styles.meta}>No learners found in this school roster yet.</Text>
                ) : (
                  <View style={styles.chipWrap}>
                    {activeSchool.learners.slice(0, 20).map((l) => {
                      const on = learnerIds.includes(l.id);
                      return (
                        <Pressable accessibilityRole="button" accessibilityState={{ selected: on }} key={l.id} style={[styles.chip, on && styles.chipOn]} onPress={() => toggleLearner(l.id)}>
                          <Text style={[styles.chipText, on && styles.chipTextOn]}>{l.name}</Text>
                        </Pressable>
                      );
                    })}
                  </View>
                )}
              </View>

              <Pressable accessibilityRole="button" accessibilityState={{ selected: notesAgreed }}
                style={[styles.chip, notesAgreed && styles.chipOn, { alignSelf: 'flex-start' }]}
                onPress={() => setNotesAgreed((v) => !v)}>
                <Text style={[styles.chipText, notesAgreed && styles.chipTextOn]}>
                  {notesAgreed ? '✓ Learner agreed to keeping written notes' : 'Tap to confirm learner agreed to notes'}
                </Text>
              </Pressable>

              {notesAgreed ? (
                <View style={styles.field}>
                  <Text style={styles.label}>Private Notes (only you can read this)</Text>
                  <TextInput
                    style={[styles.input, styles.textArea]}
                    value={notes}
                    onChangeText={setNotes}
                    multiline
                    placeholder="Record agreed session notes..."
                    placeholderTextColor={MUTED}
                  />
                </View>
              ) : null}

              <View style={styles.formGrid}>
                <View style={styles.field}>
                  <Text style={styles.label}>Agreed Next Step / Plan (optional)</Text>
                  <TextInput style={styles.input} value={plan} onChangeText={setPlan} placeholder="e.g. Weekly study schedule check-in" placeholderTextColor={MUTED} />
                </View>
                <View style={styles.field}>
                  <Text style={styles.label}>External Referral (where only, not why)</Text>
                  <TextInput style={styles.input} value={referral} onChangeText={setReferral} placeholder="e.g. School health clinic" placeholderTextColor={MUTED} />
                </View>
              </View>

              {formErr ? <ErrorText message={formErr} /> : null}
              <View style={styles.formActions}>
                <Button
                  label={act.createSession.isPending ? 'Saving...' : 'Save Confidential Record'}
                  icon="lock"
                  onPress={() => void onRecordSession()}
                  disabled={act.createSession.isPending}
                />
              </View>
            </View>
          ) : null}

          <View style={styles.card}>
            <View style={styles.cardHead}>
              <Text style={styles.cardTitle}>My Recorded Sessions ({sessions.length})</Text>
              {activeSchool && !showForm ? (
                <Button label="Record Session" icon="plus" onPress={() => setShowForm(true)} />
              ) : null}
            </View>
            {!activeSchool ? (
              <EmptyState
                icon="lock"
                title="Not designated as a school counsellor"
                body="School leaders can designate teachers as counsellors under the School Summary tab. Once designated, your private session workspace opens here."
              />
            ) : sessions.length === 0 ? (
              <EmptyState
                icon="chat"
                title="No counselling sessions recorded yet"
                body="Record individual or group sessions here. Notes stay strictly private to your account."
              />
            ) : (
              <View style={styles.list}>
                {sessions.map((s) => (
                  <View key={s.id} style={styles.sessionCard}>
                    <View style={styles.cardHead}>
                      <View style={styles.titleLine}>
                        <Text style={styles.bold}>{s.held_on}</Text>
                        <View style={[styles.badge, { backgroundColor: Maple.blueSoft }]}>
                          <Text style={[styles.badgeText, { color: BLUE }]}>{s.area}</Text>
                        </View>
                        <View style={[styles.badge, { backgroundColor: SOFT }]}>
                          <Text style={[styles.badgeText, { color: NAVY }]}>{s.style}</Text>
                        </View>
                        <View
                          style={[
                            styles.badge,
                            { backgroundColor: s.closed_at ? Maple.successSoft : Maple.warningSoft },
                          ]}>
                          <Text style={[styles.badgeText, { color: s.closed_at ? Maple.successText : Maple.warningText }]}>
                            {s.closed_at ? 'Closed' : 'Open'}
                          </Text>
                        </View>
                      </View>
                      {!s.closed_at ? (
                        <Button label="Close Record" variant="secondary" onPress={() => void onCloseSession(s)} />
                      ) : null}
                    </View>
                    <Text style={styles.meta}>
                      {s.school_name} · With: {s.learners.map((l) => l.name).join(', ')}
                      {s.follow_up_on ? ` · Follow-up: ${s.follow_up_on}` : ''}
                    </Text>
                    {s.notes ? <Text style={styles.bodyText}>{s.notes}</Text> : null}
                    {s.plan ? <Text style={styles.bodyText}>Plan: {s.plan}</Text> : null}
                    {s.referral ? <Text style={styles.meta}>Referred to: {s.referral}</Text> : null}
                  </View>
                ))}
              </View>
            )}
          </View>
        </View>
      ) : null}

      {/* TAB 2: School Leadership Summary */}
      {tab === 'School Summary' ? (
        summary.isLoading ? (
          <Loading label="Loading school summary" />
        ) : !summary.data ? (
          <View style={styles.card}>
            <EmptyState
              icon="shield"
              title="School leadership summary"
              body="Headteachers, deputy headteachers, and directors of studies see aggregate session counts, upcoming follow-ups, and counsellor designations here."
            />
          </View>
        ) : (
          <View style={styles.stack}>
            <View style={styles.kpiRow}>
              <View style={[styles.kpiCard, { borderLeftColor: BLUE }]}>
                <Text style={styles.kpiLabel}>Total Sessions</Text>
                <Text style={styles.kpiValue}>{summary.data.sessions}</Text>
                <Text style={styles.kpiSub}>
                  {summary.data.individual} individual · {summary.data.group} group
                </Text>
              </View>
              <View style={[styles.kpiCard, { borderLeftColor: GREEN }]}>
                <Text style={styles.kpiLabel}>By Guidance Area</Text>
                <Text style={styles.kpiValue}>
                  {summary.data.academic} / {summary.data.career} / {summary.data.psychosocial}
                </Text>
                <Text style={styles.kpiSub}>Academic · Career · Psychosocial</Text>
              </View>
              <View style={[styles.kpiCard, { borderLeftColor: Maple.warning }]}>
                <Text style={styles.kpiLabel}>Referrals & Follow-ups</Text>
                <Text style={styles.kpiValue}>{summary.data.referred}</Text>
                <Text style={styles.kpiSub}>
                  {summary.data.follow_ups.length} due follow-up group{summary.data.follow_ups.length === 1 ? '' : 's'}
                </Text>
              </View>
            </View>

            <View style={styles.card}>
              <Text style={styles.cardTitle}>Due & Overdue Follow-ups (Anonymous)</Text>
              {summary.data.follow_ups.length === 0 ? (
                <Text style={styles.meta}>No follow-ups due in the next 7 days.</Text>
              ) : (
                summary.data.follow_ups.map((f, idx) => (
                  <View key={`${f.counsellor}-${f.due_on}-${idx}`} style={styles.rowItem}>
                    <View>
                      <Text style={styles.bold}>{f.counsellor}</Text>
                      <Text style={styles.meta}>
                        {f.sessions} session{f.sessions === 1 ? '' : 's'} due on {f.due_on}
                      </Text>
                    </View>
                    <View
                      style={[
                        styles.badge,
                        { backgroundColor: f.overdue ? Maple.errorSoft : Maple.warningSoft },
                      ]}>
                      <Text style={[styles.badgeText, { color: f.overdue ? RED : Maple.warningText }]}>
                        {f.overdue ? 'Overdue' : 'Due soon'}
                      </Text>
                    </View>
                  </View>
                ))
              )}
            </View>

            <View style={styles.card}>
              <Text style={styles.cardTitle}>School Counsellors ({summary.data.counsellors.length})</Text>
              {summary.data.counsellors.length === 0 ? (
                <Text style={styles.meta}>No counsellors designated yet.</Text>
              ) : (
                summary.data.counsellors.map((c) => (
                  <View key={c.id} style={styles.rowItem}>
                    <View>
                      <Text style={styles.bold}>{c.name}</Text>
                      <Text style={styles.meta}>{c.by_role ? 'Assigned via Counsellor role' : 'Designated teacher'}</Text>
                    </View>
                    {!c.by_role ? (
                      <Button
                        label="Remove"
                        variant="secondary"
                        onPress={() =>
                          void act.unnameCounsellor
                            .mutateAsync(c.id)
                            .then(() => toast(`${c.name} removed from counsellors.`))
                            .catch((err) => toast(err instanceof Error ? err.message : 'Could not remove counsellor.'))
                        }
                      />
                    ) : null}
                  </View>
                ))
              )}

              {summary.data.nameable.length > 0 ? (
                <View style={[styles.stack, { marginTop: 8 }]}>
                  <Text style={styles.label}>Designate a Teacher to Counsel</Text>
                  <View style={styles.chipWrap}>
                    {summary.data.nameable.map((t) => (
                      <Pressable accessibilityRole="button"
                        key={t.id}
                        style={styles.chip}
                        onPress={() =>
                          void act.nameCounsellor
                            .mutateAsync(t.id)
                            .then(() => toast(`${t.name} designated as school counsellor.`))
                            .catch((err) => toast(err instanceof Error ? err.message : 'Could not designate counsellor.'))
                        }>
                        <Text style={styles.chipText}>+ {t.name}</Text>
                      </Pressable>
                    ))}
                  </View>
                </View>
              ) : null}
            </View>
          </View>
        )
      ) : null}

      {/* TAB 3: Staff Guidance Guide */}
      {tab === 'Staff Guide' ? (
        <View style={styles.stack}>
          {guide.data ? (
            <>
              <View style={styles.card}>
                <Text style={styles.cardTitle}>{guide.data.title}</Text>
                <Text style={styles.meta}>{guide.data.source}</Text>
              </View>
              {guide.data.sections.map((sec) => (
                <View key={sec.key} style={styles.card}>
                  <View style={styles.cardHead}>
                    <Text style={styles.cardTitle}>{sec.title}</Text>
                    <Text style={styles.meta}>{sec.pages}</Text>
                  </View>
                  {sec.points.map((pt, i) => (
                    <Text key={i} style={styles.bodyText}>
                      • {pt}
                    </Text>
                  ))}
                </View>
              ))}
            </>
          ) : (
            <ErrorText message="Could not load the staff guide." />
          )}
        </View>
      ) : null}
    </View>
  );

  const record = activeSchool ? (
    <Button
      label={showForm ? 'Hide Form' : 'Record Session'}
      icon="plus"
      onPress={() => {
        setTab('My Sessions');
        setShowForm((v) => !v);
      }}
    />
  ) : undefined;

  // A teacher who counsels works under their own header and menu; the school's is for its leaders.
  if (teaching) {
    return (
      <PageScroll style={styles.ground} contentContainerStyle={[styles.page, !wide && styles.pagePhone]}>
        <PageHead title={TITLE} subtitle={wide ? SUBTITLE : 'Confidential sessions and guide.'} right={record} phone={!wide} />
        {body}
      </PageScroll>
    );
  }
  return wide ? (
    <AdminDesk me={person} search="Search students, rosters, counselling, or school pages..." active="Counselling">
      <PageHead
        title={TITLE}
        subtitle={SUBTITLE}
        right={record}
      />
      {body}
    </AdminDesk>
  ) : (
    <AdminPhone me={person}>
      <PageHead title={TITLE} subtitle="Confidential sessions, summary & guide." phone />
      {body}
    </AdminPhone>
  );
}

export function LiveCounselling() {
  const me = useMe();
  const { portal } = usePortal();
  const unread = useUnreadCount();
  const membership = me.data?.memberships.find((m) => m.status === 'active');
  const schoolId = membership?.institution_id ?? null;

  if (!me.data) return <Loading label="Loading counselling workspace" />;
  if (me.data.role === 'student' || me.data.role === 'parent') {
    return (
      <Screen title={TITLE}>
        <EmptyState
          icon="lock"
          title="Staff workspace only"
          body="Guidance and counselling records are strictly for authorized school staff."
        />
      </Screen>
    );
  }
  const person = {
    ...adminMe(me.data, schoolId ?? 0, unread.data ?? 0),
    avatar: undefined,
  };
  return <CounsellingWorkspace schoolId={schoolId} person={person} teaching={portal === 'teacher'} />;
}

const PHONE_GUTTER = 18;
const styles = StyleSheet.create({
  ground: { backgroundColor: Maple.canvas },
  page: { paddingHorizontal: PAGE_GUTTER, paddingTop: PAGE_TOP, paddingBottom: 30, gap: 16 },
  pagePhone: { paddingHorizontal: PHONE_GUTTER },
  state: { alignItems: 'flex-start', gap: 12, paddingVertical: 20 },
  stack: { gap: 16 },
  privacyBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: Maple.blueSoft,
    borderWidth: 1,
    borderColor: Maple.blueLine,
    borderRadius: 10,
    padding: 12,
  },
  privacyText: { flex: 1, fontSize: 13, color: NAVY, lineHeight: 19 },
  tabRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tabPill: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, backgroundColor: WHITE, borderWidth: 1, borderColor: LINE },
  tabPillOn: { backgroundColor: NAVY, borderColor: NAVY },
  tabText: { fontSize: 13, fontWeight: '700', color: BODY },
  tabTextOn: { color: WHITE },
  card: {
    backgroundColor: WHITE,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: LINE,
    padding: 16,
    gap: 12,
  },
  cardHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 },
  cardTitle: { fontSize: 16, fontWeight: '800', color: NAVY },
  kpiRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 14 },
  kpiCard: {
    flex: 1,
    minWidth: 210,
    backgroundColor: WHITE,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: LINE,
    borderLeftWidth: 4,
    padding: 16,
    gap: 4,
  },
  kpiLabel: { fontSize: 12, fontWeight: '700', color: MUTED, textTransform: 'uppercase' },
  kpiValue: { fontSize: 22, fontWeight: '800', color: NAVY },
  kpiSub: { fontSize: 12, color: BODY },
  formGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  field: { flex: 1, minWidth: 220, gap: 6 },
  label: { fontSize: 12, fontWeight: '700', color: NAVY },
  input: {
    borderWidth: 1,
    borderColor: LINE,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: NAVY,
    backgroundColor: WHITE,
  },
  textArea: { minHeight: 84, textAlignVertical: 'top' },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8, borderWidth: 1, borderColor: LINE, backgroundColor: WHITE },
  chipOn: { borderColor: BLUE, backgroundColor: Maple.blueSoft },
  chipText: { fontSize: 12, fontWeight: '600', color: BODY },
  chipTextOn: { color: BLUE, fontWeight: '700' },
  formActions: { flexDirection: 'row', justifyContent: 'flex-end' },
  list: { gap: 12 },
  sessionCard: { borderWidth: 1, borderColor: LINE, borderRadius: 10, padding: 14, gap: 8, backgroundColor: WHITE },
  rowItem: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: LINE },
  titleLine: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  badge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999 },
  badgeText: { fontSize: 11, fontWeight: '700', textTransform: 'capitalize' },
  bold: { fontSize: 14, fontWeight: '700', color: NAVY },
  meta: { fontSize: 12, color: MUTED },
  bodyText: { fontSize: 14, color: BODY, lineHeight: 20 },
});
