/**
 * Teacher Storefront & Growth Promotions Editor (/teach/storefront).
 * Standardized to match the learner side's smaller typography (<Type> / TypeScale),
 * flush PAGE_MAX_WIDTH + PAGE_GUTTER alignment on Maple.blueSoft, zero dead spaces,
 * and live Go backend persistence via GET/PUT /api/v1/teacher/storefront/.
 */
import { type Href, router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Linking, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Image } from '@/components/picture';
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
  useStandardPage,
} from '@/components/ui';
import { Sheet } from '@/components/ui/Sheet';
import { Switch } from '@/components/ui/switch';
import { Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { Panel } from '@/features/learner/home/DashboardKit';
import { PAGE_TITLE } from '@/lib/fonts/type';
import { PAGE_GUTTER, PAGE_MAX_WIDTH } from '@/lib/layout';
import { toast } from '@/lib/toast';
import type { StorefrontEditor } from '@/mock/teacher-storefront';

import { useSaveTeacherStorefront, useTeacherStorefrontApi } from './storefront-api';
import {
  buildStorefrontSavePayload,
  END_TIME_OPTIONS,
  formatDayCompact,
  fromApi,
  fromMock,
  initialsOf,
  normalizeHandle,
  type SaveStorefrontPayload,
  SESSION_MINUTE_OPTIONS,
  START_TIME_OPTIONS,
  type StorefrontPromotion,
  type StorefrontSubject,
  type StorefrontViewModel,
  type SubjectTone,
  subjectToneColors,
  TIMEZONE_OPTIONS,
  type TutoringDaySlot,
  validateHandle,
} from './storefront-data';

type PreviewTab = 'Overview' | 'Subjects' | 'Schedule' | 'Reviews';

async function copyText(text: string, label: string) {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      toast(`Copied ${label}.`);
      return;
    } catch {
      // Fallback below
    }
  }
  toast(`${label}: ${text}`);
}

export function LiveTeacherStorefrontScreen() {
  const query = useTeacherStorefrontApi();
  const save = useSaveTeacherStorefront();

  if (query.isPending && !query.data) {
    return (
      <PageScroll style={styles.scroll} contentContainerStyle={styles.container}>
        <Loading label="Loading your teacher storefront" />
      </PageScroll>
    );
  }

  if (query.isError && !query.data) {
    return (
      <PageScroll style={styles.scroll} contentContainerStyle={styles.container}>
        <Panel>
          <ErrorText message={query.error.message} />
          <View style={styles.retryRow}>
            <Button label="Try again" compact onPress={() => void query.refetch()} />
          </View>
        </Panel>
      </PageScroll>
    );
  }

  const vm = fromApi(query.data);

  return (
    <StorefrontBoard
      key={vm.handle}
      initial={vm}
      busy={save.isPending}
      onSave={async (payload) => {
        await save.mutateAsync(payload);
      }}
    />
  );
}

export function SampleTeacherStorefrontScreen({ sf }: { sf: StorefrontEditor }) {
  const initial = useMemo(() => fromMock(sf), [sf]);
  return (
    <StorefrontBoard
      initial={initial}
      busy={false}
      onSave={async () => {
        // Preview state is already held locally in the editor.
      }}
    />
  );
}

interface BoardProps {
  initial: StorefrontViewModel;
  busy: boolean;
  onSave: (payload: SaveStorefrontPayload) => Promise<void>;
}

function StorefrontBoard({ initial, busy, onSave }: BoardProps) {
  const page = useStandardPage();
  const { wide } = useShell();

  const [displayName, setDisplayName] = useState(initial.displayName);
  const [handle, setHandle] = useState(initial.handle);
  const [roleTitle, setRoleTitle] = useState(initial.roleTitle);
  const [bio, setBio] = useState(initial.bio);
  const [introVideoUrl, setIntroVideoUrl] = useState(initial.introVideoUrl);
  const [published, setPublished] = useState(initial.published);
  const [timezone, setTimezone] = useState(initial.timezone);

  const [priceText, setPriceText] = useState(String(initial.tutoringPrice));
  const [sessionMinutes, setSessionMinutes] = useState(initial.tutoringMinutes);
  const [tutoringAvailable, setTutoringAvailable] = useState(initial.tutoringAvailable);

  const [subjects, setSubjects] = useState<StorefrontSubject[]>([...initial.subjects]);
  const [hours, setHours] = useState<TutoringDaySlot[]>([...initial.tutoringHours]);
  const [promotions, setPromotions] = useState<StorefrontPromotion[]>([...initial.promotions]);

  const { section } = useLocalSearchParams<{ section?: string }>();
  const [previewDevice, setPreviewDevice] = useState<'desktop' | 'mobile'>('desktop');
  const [previewTab, setPreviewTab] = useState<PreviewTab>(() =>
    section === 'reviews' ? 'Reviews' : section === 'schedule' ? 'Schedule' : section === 'subjects' ? 'Subjects' : 'Overview',
  );
  const [saveError, setSaveError] = useState<string | null>(null);

  // Sheet 1: Add Subject
  const [subjectSheetOpen, setSubjectSheetOpen] = useState(false);
  const [newSubTitle, setNewSubTitle] = useState('');
  const [newSubDesc, setNewSubDesc] = useState('');
  const [newSubTags, setNewSubTags] = useState('O-Level, Exam Prep');
  const [newSubTone, setNewSubTone] = useState<SubjectTone>('blue');
  const [newSubErr, setNewSubErr] = useState<string | null>(null);

  // Sheet 2: Edit Day Hours
  const [editingDay, setEditingDay] = useState<TutoringDaySlot | null>(null);

  // Sheet 3: Add Promotion
  const [promoSheetOpen, setPromoSheetOpen] = useState(false);
  const [promoTitle, setPromoTitle] = useState('');
  const [promoDiscount, setPromoDiscount] = useState('15');
  const [promoDesc, setPromoDesc] = useState('');
  const [promoValid, setPromoValid] = useState('1 Nov – 31 Dec 2026');
  const [promoErr, setPromoErr] = useState<string | null>(null);

  const cleanHandle = handle.trim().toLowerCase().replace(/^@+/, '');
  const handleIssue = handle.trim() ? validateHandle(handle) : null;
  const publicUrl = `maple.school/@${cleanHandle || 'teacher'}`;
  const featuredSubjects = useMemo(() => subjects.filter((s) => s.featured), [subjects]);
  const activePromo = useMemo(() => promotions.find((p) => p.active) ?? null, [promotions]);

  // Chunk subjects into strict rows (3 per row on wide desktop, 1 on narrow) for even alignment.
  const subjectRows = useMemo(() => {
    const size = wide ? 3 : 1;
    const rows: StorefrontSubject[][] = [];
    for (let i = 0; i < subjects.length; i += size) rows.push(subjects.slice(i, i + size));
    return rows;
  }, [subjects, wide]);

  const handleSave = async () => {
    setSaveError(null);
    const built = buildStorefrontSavePayload({
      displayName,
      handle,
      roleTitle,
      bio,
      introVideoUrl,
      published,
      timezone,
      tutoringPrice: Number(priceText),
      tutoringCurrency: initial.tutoringCurrency,
      tutoringMinutes: sessionMinutes,
      tutoringAvailable,
      subjects,
      tutoringHours: hours,
      promotions,
    });
    if (built.error || !built.payload) {
      setSaveError(built.error ?? 'Check your storefront details.');
      return;
    }
    try {
      await onSave(built.payload);
      toast(`Saved storefront (${publicUrl}).`);
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : 'Could not save storefront.');
    }
  };

  const addSubject = () => {
    const title = newSubTitle.trim();
    if (!title) {
      setNewSubErr('Enter a subject title.');
      return;
    }
    const tags = newSubTags
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean)
      .slice(0, 3);
    setNewSubErr(null);
    setSubjects((prev) => [
      ...prev,
      {
        id: `sub-${Date.now()}`,
        title,
        description: newSubDesc.trim() || 'Structured curriculum-aligned lessons and practice.',
        tags: tags.length > 0 ? tags : ['Online'],
        tone: newSubTone,
        icon: newSubTone === 'good' ? 'book' : newSubTone === 'warning' ? 'grid' : 'chart',
        featured: true,
      },
    ]);
    setNewSubTitle('');
    setNewSubDesc('');
    setSubjectSheetOpen(false);
    toast(`Added "${title}" to storefront.`);
  };

  const saveDaySlot = () => {
    if (!editingDay) return;
    setHours((prev) => prev.map((d) => (d.day === editingDay.day ? editingDay : d)));
    setEditingDay(null);
    toast(`Updated ${editingDay.day} tutoring hours.`);
  };

  const addPromotion = () => {
    const title = promoTitle.trim();
    const pct = Number(promoDiscount);
    if (!title) {
      setPromoErr('Enter a promotion title.');
      return;
    }
    if (!Number.isFinite(pct) || pct < 1 || pct > 90) {
      setPromoErr('Discount must be between 1% and 90%.');
      return;
    }
    setPromoErr(null);
    setPromotions((prev) => [
      {
        id: `promo-${Date.now()}`,
        active: true,
        title,
        discount_percent: Math.round(pct),
        description: promoDesc.trim() || `Save ${Math.round(pct)}% on your first booked session.`,
        valid_range: promoValid.trim() || 'Limited time offer',
      },
      ...prev,
    ]);
    setPromoTitle('');
    setPromoDesc('');
    setPromoSheetOpen(false);
    toast(`Created promotion "${title}".`);
  };

  const openPublicPage = () => {
    const target = cleanHandle || initial.handle;
    if (!target) return toast('Choose your storefront address first, then save.');
    // Only a saved, published storefront has a public page (audit A113).
    if (!initial.published) return toast('Your storefront isn’t published yet. Turn it on and save it, then open its public page.');
    router.push(`/@${target}` as Href);
  };

  return (
    <PageScroll style={styles.scroll} contentContainerStyle={[styles.container, page.box]}>
      {/* Compact Header Strip */}
      <View style={styles.headerRow}>
        <View style={styles.headerLeft}>
          <View style={styles.titleLine}>
            <Text style={[page.title, styles.pageTitle]} {...PAGE_TITLE}>
              Teacher Storefront
            </Text>
            <Badge label={published ? 'Published' : 'Hidden'} tone={published ? 'good' : 'neutral'} />
          </View>
          <Type role="meta">
            Customize your public profile, showcase your subjects, set tutoring hours, and launch promotions.
          </Type>
        </View>

        <View style={styles.headerActions}>
          <Tap
            label={`Copy ${publicUrl}`}
            onPress={() => void copyText(`https://${publicUrl}`, 'storefront link')}
            style={styles.urlPill}>
            <Icon name="link" size={13} color={Maple.blue} />
            <Text style={[TypeScale.meta, { color: Maple.blue }]}>{publicUrl}</Text>
          </Tap>
          <Button
            label="Public View"
            icon="eye"
            variant="secondary"
            compact
            onPress={openPublicPage}
          />
          <Button
            label="Save Changes"
            icon="check"
            compact
            busy={busy}
            onPress={() => void handleSave()}
          />
        </View>
      </View>

      {saveError ? (
        <Panel style={styles.errorBanner}>
          <ErrorText message={saveError} />
        </Panel>
      ) : null}

      {/* Main 2-Column Aligned Workspace */}
      <View style={[styles.layout, wide && styles.layoutWide]}>
        {/* LEFT EDITOR COLUMN */}
        <View style={styles.editorCol}>
          {/* 1. Profile Basics & Tutoring Offer */}
          <Panel style={styles.card}>
            <View style={styles.cardHead}>
              <View style={styles.flexOne}>
                <Type role="cardTitle">Profile Basics</Type>
                <Type role="meta">What learners and parents see at the top of your public page.</Type>
              </View>
              <View style={styles.switchInline}>
                <Type role="meta">{published ? 'Public' : 'Draft'}</Type>
                <Switch
                  value={published}
                  onValueChange={setPublished}
                  trackColor={{ true: Maple.blue, false: Maple.border }}
                  accessibilityLabel="Publish storefront"
                />
              </View>
            </View>

            <View style={[styles.profileTop, wide && styles.profileTopWide]}>
              <View style={styles.avatarBox}>
                {initial.avatar ? (
                  <Image decorative source={initial.avatar} style={styles.avatarImg} contentFit="cover" />
                ) : (
                  <View style={styles.avatarFallback}>
                    <Type role="sectionTitle">{initialsOf(displayName)}</Type>
                  </View>
                )}
                <Badge label={`★ ${initial.rating > 0 ? initial.rating.toFixed(1) : 'New'}`} tone="warning" />
              </View>

              <View style={styles.profileFields}>
                <View style={[styles.twoColRow, wide && styles.twoColRowWide]}>
                  <View style={styles.flexOne}>
                    <Field
                      label="Display Name"
                      value={displayName}
                      onChangeText={setDisplayName}
                      maxLength={50}
                      placeholder="e.g. Sarah N."
                    />
                  </View>
                  <View style={styles.flexOne}>
                    <Field
                      label="@username"
                      value={handle}
                      onChangeText={(v) => setHandle(normalizeHandle(v))}
                      maxLength={40}
                      placeholder="sarahn"
                    />
                    {handleIssue ? <ErrorText message={handleIssue} /> : null}
                  </View>
                </View>

                <Field
                  label="Role / Teaching Title"
                  value={roleTitle}
                  onChangeText={setRoleTitle}
                  maxLength={120}
                  placeholder="e.g. Mathematics Teacher & Online Tutor"
                />
              </View>
            </View>

            {/* 1-on-1 Tutoring Rate Strip */}
            <View style={styles.tutorStrip}>
              <View style={styles.priceWrap}>
                <Field
                  label={`1-on-1 Rate (${initial.tutoringCurrency})`}
                  value={priceText}
                  onChangeText={setPriceText}
                  keyboardType="numeric"
                  placeholder="40000"
                />
              </View>

              <View style={styles.durationWrap}>
                <Type role="label">Session Length</Type>
                <View style={styles.chipRow}>
                  {SESSION_MINUTE_OPTIONS.map((mins) => {
                    const on = sessionMinutes === mins;
                    return (
                      <Tap
                        key={mins}
                        selected={on}
                        onPress={() => setSessionMinutes(mins)}
                        style={[styles.chip, on && styles.chipOn]}>
                        <Text style={[TypeScale.meta, { color: on ? Maple.blue : Maple.body }]}>
                          {mins} min
                        </Text>
                      </Tap>
                    );
                  })}
                </View>
              </View>

              <View style={styles.availWrap}>
                <Type role="label">Accepting Bookings</Type>
                <View style={styles.switchInline}>
                  <Switch
                    value={tutoringAvailable}
                    onValueChange={setTutoringAvailable}
                    trackColor={{ true: Maple.successText, false: Maple.border }}
                    accessibilityLabel="Accepting 1-on-1 tutoring bookings"
                  />
                  <Type role="meta">{tutoringAvailable ? 'Open' : 'Paused'}</Type>
                </View>
              </View>
            </View>
          </Panel>

          {/* 2. Bio & Intro Video Split Row */}
          <View style={[styles.splitRow, wide && styles.splitRowWide]}>
            <Panel style={[styles.card, styles.bioPanel]}>
              <View style={styles.cardHead}>
                <Type role="cardTitle">Bio & Introduction</Type>
                <Type role="meta">{bio.length}/500</Type>
              </View>
              <Field
                label="About You"
                value={bio}
                onChangeText={setBio}
                multiline
                maxLength={500}
                placeholder="Share your teaching approach, exam experience, and what learners gain in your classes..."
              />
            </Panel>

            <Panel style={[styles.card, styles.videoPanel]}>
              <View style={styles.videoTop}>
                <View style={styles.cardHead}>
                  <Type role="cardTitle">Intro Video</Type>
                  <Badge label={introVideoUrl.trim() ? 'Linked' : 'Optional'} tone={introVideoUrl.trim() ? 'good' : 'neutral'} />
                </View>
                <View style={styles.videoPreviewBox}>
                  <View style={styles.videoPlayBadge}>
                    <Icon name="playFill" size={16} color={Maple.white} />
                  </View>
                  <Type role="label" lines={1}>
                    {introVideoUrl.trim() ? 'Teacher Intro Video Ready' : 'Add a 1–2 min intro video'}
                  </Type>
                  <Type role="meta" lines={1}>
                    {introVideoUrl.trim() || 'Helps families connect with your teaching style.'}
                  </Type>
                </View>
                <Field
                  label="Video URL"
                  value={introVideoUrl}
                  onChangeText={setIntroVideoUrl}
                  placeholder="https://maple.school/videos/intro.mp4"
                />
              </View>
              {introVideoUrl.trim() ? (
                <Button
                  label="Test Video Link"
                  icon="play"
                  variant="secondary"
                  compact
                  onPress={() => void Linking.openURL(introVideoUrl.trim()).catch(() => toast('Could not open video URL.'))}
                />
              ) : null}
            </Panel>
          </View>

          {/* 3. Featured Subjects */}
          <Panel style={styles.card}>
            <View style={styles.cardHead}>
              <View style={styles.flexOne}>
                <Type role="cardTitle">Featured Subjects</Type>
                <Type role="meta">
                  {featuredSubjects.length} of {subjects.length} featured on your public storefront.
                </Type>
              </View>
              <Button
                label="Add Subject"
                icon="plus"
                variant="secondary"
                compact
                onPress={() => {
                  setNewSubErr(null);
                  setSubjectSheetOpen(true);
                }}
              />
            </View>

            {subjects.length === 0 ? (
              <EmptyState
                icon="book"
                title="No subjects listed yet"
                body="Add the subjects and exam levels you teach so learners can find you."
              />
            ) : (
              <View style={styles.subGrid}>
                {subjectRows.map((row, rIdx) => (
                  <View key={rIdx} style={[styles.subRow, wide && styles.subRowWide]}>
                    {row.map((sub) => {
                      const colors = subjectToneColors(sub.tone);
                      return (
                        <View key={sub.id} style={styles.subjectCard}>
                          <View style={styles.subjectTop}>
                            <View style={styles.subjectHeader}>
                              <View style={[styles.subjectIcon, { backgroundColor: colors.bg }]}>
                                <Icon name={sub.icon} size={14} color={colors.fg} />
                              </View>
                              <View style={styles.flexOne}>
                                <Type role="label" lines={1}>
                                  {sub.title}
                                </Type>
                              </View>
                              <Tap
                                label={`Remove ${sub.title}`}
                                onPress={() => setSubjects((prev) => prev.filter((x) => x.id !== sub.id))}
                                style={styles.iconBtn}>
                                <Icon name="close" size={12} color={Maple.muted} />
                              </Tap>
                            </View>
                            <Type role="meta" lines={2}>
                              {sub.description}
                            </Type>
                            <View style={styles.tagWrap}>
                              {sub.tags.map((tg) => (
                                <View key={tg} style={styles.tagChip}>
                                  <Type role="meta">{tg}</Type>
                                </View>
                              ))}
                            </View>
                          </View>

                          <View style={styles.subjectFooter}>
                            <Type role="meta">Featured</Type>
                            <Switch
                              value={sub.featured}
                              onValueChange={() =>
                                setSubjects((prev) =>
                                  prev.map((x) => (x.id === sub.id ? { ...x, featured: !x.featured } : x)),
                                )
                              }
                              trackColor={{ true: Maple.blue, false: Maple.border }}
                              accessibilityLabel={`Feature ${sub.title}`}
                            />
                          </View>
                        </View>
                      );
                    })}
                    {wide && row.length < 3
                      ? Array.from({ length: 3 - row.length }).map((_, spIdx) => (
                          <View key={`sp-${spIdx}`} style={styles.spacer} />
                        ))
                      : null}
                  </View>
                ))}
              </View>
            )}
          </Panel>

          {/* 4. Tutoring Hours + Growth Promotions Split Row (fills height flush with preview) */}
          <View style={[styles.splitRow, wide && styles.splitRowWide, wide && styles.splitRowFill]}>
            {/* Available Tutoring Hours */}
            <Panel style={[styles.card, styles.hoursPanel]}>
              <View style={styles.cardHead}>
                <View style={styles.flexOne}>
                  <Type role="cardTitle">Available Tutoring Hours</Type>
                  <Type role="meta">Tap any day to customize your 1-on-1 availability.</Type>
                </View>
              </View>

              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
                {TIMEZONE_OPTIONS.map((tz) => {
                  const on = timezone === tz;
                  return (
                    <Tap
                      key={tz}
                      label={tz}
                      selected={on}
                      onPress={() => setTimezone(tz)}
                      style={[styles.chip, on && styles.chipOn]}>
                      <Text style={[TypeScale.meta, { color: on ? Maple.blue : Maple.body }]}>{tz}</Text>
                    </Tap>
                  );
                })}
              </ScrollView>

              <View style={styles.daysGrid}>
                {hours.map((slot) => (
                  <Tap
                    key={slot.day}
                    label={`Edit ${slot.day} hours`}
                    onPress={() => setEditingDay({ ...slot })}
                    style={[styles.dayCard, slot.available ? styles.dayCardOn : styles.dayCardOff]}>
                    <Text
                      style={[
                        TypeScale.label,
                        { color: slot.available ? Maple.blue : Maple.muted },
                      ]}>
                      {slot.day}
                    </Text>
                    <Type role="meta" lines={1}>
                      {formatDayCompact(slot)}
                    </Type>
                  </Tap>
                ))}
              </View>
            </Panel>

            {/* Growth Promotions */}
            <Panel style={[styles.card, styles.promoPanel]}>
              <View style={styles.cardHead}>
                <View style={styles.flexOne}>
                  <Type role="cardTitle">Growth Promotions</Type>
                  <Type role="meta">Special offers to attract new learners.</Type>
                </View>
                <Button
                  label="New Offer"
                  icon="plus"
                  variant="secondary"
                  compact
                  onPress={() => {
                    setPromoErr(null);
                    setPromoSheetOpen(true);
                  }}
                />
              </View>

              {promotions.length === 0 ? (
                <Type role="meta">No active promotions yet. Create an introductory discount to boost bookings.</Type>
              ) : (
                <View style={styles.promoList}>
                  {promotions.map((p) => (
                    <View key={p.id} style={[styles.promoCard, p.active && styles.promoCardActive]}>
                      <View style={styles.promoTop}>
                        <Badge label={p.active ? 'Active' : 'Paused'} tone={p.active ? 'good' : 'neutral'} />
                        <View style={styles.promoActions}>
                          <Switch
                            value={p.active}
                            onValueChange={() =>
                              setPromotions((prev) =>
                                prev.map((x) => (x.id === p.id ? { ...x, active: !x.active } : x)),
                              )
                            }
                            trackColor={{ true: Maple.successText, false: Maple.border }}
                            accessibilityLabel={`Toggle ${p.title}`}
                          />
                          <Tap
                            label={`Delete ${p.title}`}
                            onPress={() => setPromotions((prev) => prev.filter((x) => x.id !== p.id))}
                            style={styles.iconBtn}>
                            <Icon name="close" size={12} color={Maple.muted} />
                          </Tap>
                        </View>
                      </View>
                      <View style={styles.promoBody}>
                        <View style={styles.discountTile}>
                          <Text style={[TypeScale.label, { color: Maple.successText }]}>
                            {p.discount_percent}%
                          </Text>
                        </View>
                        <View style={styles.flexOne}>
                          <Type role="label">{p.title}</Type>
                          <Type role="meta">{p.description}</Type>
                          <Type role="meta">{p.valid_range}</Type>
                        </View>
                      </View>
                    </View>
                  ))}
                </View>
              )}
            </Panel>
          </View>
        </View>

        {/* RIGHT COLUMN: LIVE PUBLIC PROFILE PREVIEW */}
        <Panel style={[styles.previewPanel, wide && styles.previewPanelWide]}>
          <View style={styles.previewTopWrap}>
            <View style={styles.cardHead}>
              <View style={styles.flexOne}>
                <Type role="cardTitle">Public Profile Preview</Type>
                <Type role="meta">Live view for students & parents.</Type>
              </View>
              <View style={styles.deviceToggle}>
                {(['desktop', 'mobile'] as const).map((dev) => {
                  const on = previewDevice === dev;
                  return (
                    <Tap
                      key={dev}
                      label={`Preview as ${dev}`}
                      selected={on}
                      onPress={() => setPreviewDevice(dev)}
                      style={[styles.deviceBtn, on && styles.deviceBtnOn]}>
                      <Text style={[TypeScale.meta, { color: on ? Maple.blue : Maple.muted }]}>
                        {dev === 'desktop' ? 'Desktop' : 'Mobile'}
                      </Text>
                    </Tap>
                  );
                })}
              </View>
            </View>

            {/* Preview Frame */}
            <View style={[styles.previewFrame, previewDevice === 'mobile' && styles.previewFrameMobile]}>
              {/* Deep Navy Storefront Hero */}
              <View style={styles.previewHero}>
                <View style={styles.previewHeroTop}>
                  {initial.avatar ? (
                    <Image decorative source={initial.avatar} style={styles.previewAvatar} contentFit="cover" />
                  ) : (
                    <View style={styles.previewAvatarBlank}>
                      <Text aria-hidden style={[TypeScale.label, { color: Maple.white }]}>{initialsOf(displayName)}</Text>
                    </View>
                  )}
                  <View style={styles.flexOne}>
                    <Type role="cardTitle" tone="onDark" lines={1}>
                      {displayName.trim() || 'Teacher Name'}
                    </Type>
                    <Text style={[TypeScale.meta, { color: Maple.onBlueMuted }]} numberOfLines={1}>
                      {roleTitle.trim() || 'Online Teacher'}
                    </Text>
                    <Text style={[TypeScale.meta, { color: Maple.onBlueMuted }]} numberOfLines={1}>
                      @{cleanHandle || 'teacher'}
                    </Text>
                  </View>
                </View>

                <View style={styles.previewMetrics}>
                  <View style={styles.metricPill}>
                    <Icon name="star" size={11} color={Maple.warning} />
                    <Text style={[TypeScale.meta, { color: Maple.white }]}>
                      {initial.rating > 0 ? `${initial.rating.toFixed(1)} (${initial.reviewsCount})` : 'New'}
                    </Text>
                  </View>
                  <View style={styles.metricPill}>
                    <Icon name="people" size={11} color={Maple.white} />
                    <Text style={[TypeScale.meta, { color: Maple.white }]}>
                      {initial.studentsCount} students
                    </Text>
                  </View>
                  <View style={styles.metricPill}>
                    <Text style={[TypeScale.meta, { color: Maple.white }]}>
                      {initial.tutoringCurrency} {Number(priceText || 0).toLocaleString()}/{sessionMinutes}m
                    </Text>
                  </View>
                </View>
              </View>

              {/* Preview Sub-Tabs */}
              <View style={styles.previewTabs} role="tablist" accessibilityLabel="Storefront preview">
                {(['Overview', 'Subjects', 'Schedule', 'Reviews'] as const).map((tb) => {
                  const on = previewTab === tb;
                  return (
                    <Tap
                      key={tb}
                      role="tab"
                      selected={on}
                      label={tb}
                      onPress={() => setPreviewTab(tb)}
                      style={[styles.previewTab, on && styles.previewTabOn]}>
                      <Text style={[TypeScale.meta, { color: on ? Maple.blue : Maple.muted }]}>{tb}</Text>
                    </Tap>
                  );
                })}
              </View>

              {/* Preview Tab Content */}
              <View style={styles.previewContent}>
                {activePromo ? (
                  <View style={styles.previewPromoStrip}>
                    <Icon name="sparkle" size={13} color={Maple.successText} />
                    <View style={styles.flexOne}>
                      <Text style={[TypeScale.label, { color: Maple.successText }]}>
                        {activePromo.title} ({activePromo.discount_percent}% off)
                      </Text>
                      <Type role="meta" lines={2}>
                        {activePromo.description}
                      </Type>
                    </View>
                  </View>
                ) : null}

                {previewTab === 'Overview' ? (
                  <>
                    <View style={styles.previewSection}>
                      <Type role="label">About {displayName.trim() || 'me'}</Type>
                      <Type role="meta">
                        {bio.trim() || 'Add your teaching bio to introduce yourself to families.'}
                      </Type>
                    </View>
                    <View style={styles.previewSection}>
                      <Type role="label">Featured Subjects ({featuredSubjects.length})</Type>
                      {featuredSubjects.map((sub) => (
                        <View key={sub.id} style={styles.previewSubRow}>
                          <Type role="label" lines={1}>
                            {sub.title}
                          </Type>
                          <Type role="meta" lines={1}>
                            {sub.tags.join(' · ')}
                          </Type>
                        </View>
                      ))}
                    </View>
                  </>
                ) : null}

                {previewTab === 'Subjects' ? (
                  <View style={styles.previewSection}>
                    {featuredSubjects.length === 0 ? (
                      <Type role="meta">Toggle at least one subject to Featured to showcase it here.</Type>
                    ) : (
                      featuredSubjects.map((sub) => (
                        <View key={sub.id} style={styles.previewSubCard}>
                          <Type role="label">{sub.title}</Type>
                          <Type role="meta">{sub.description}</Type>
                        </View>
                      ))
                    )}
                  </View>
                ) : null}

                {previewTab === 'Schedule' ? (
                  <View style={styles.previewSection}>
                    <Type role="meta">{timezone}</Type>
                    {hours.map((slot) => (
                      <View key={slot.day} style={styles.previewScheduleRow}>
                        <Type role="label">{slot.day}</Type>
                        <Type role="meta">
                          {slot.available && slot.start && slot.end
                            ? `${slot.start} – ${slot.end}`
                            : 'Unavailable'}
                        </Type>
                      </View>
                    ))}
                  </View>
                ) : null}

                {previewTab === 'Reviews' ? (
                  <View style={styles.previewSection}>
                    {initial.reviews.length === 0 ? (
                      <Type role="meta">Student reviews appear here automatically after completed sessions.</Type>
                    ) : (
                      initial.reviews.map((rev, i) => (
                        <View key={i} style={styles.previewSubCard}>
                          <View style={styles.reviewHead}>
                            <Type role="label">{rev.learner}</Type>
                            <Badge label={`★ ${rev.rating}.0`} tone="warning" />
                          </View>
                          <Type role="meta">{rev.text}</Type>
                        </View>
                      ))
                    )}
                  </View>
                ) : null}
              </View>
            </View>
          </View>

          {/* Anchored Bottom Actions */}
          <View style={styles.previewFooter}>
            <Button
              label="Open Public Page"
              icon="eye"
              variant="secondary"
              compact
              onPress={openPublicPage}
            />
            <Button
              label="Save & Publish"
              icon="check"
              compact
              busy={busy}
              onPress={() => void handleSave()}
            />
          </View>
        </Panel>
      </View>

      {/* Sheet 1: Add Subject */}
      <Sheet visible={subjectSheetOpen} onClose={() => setSubjectSheetOpen(false)} title="Add Featured Subject">
        <View style={styles.sheetBody}>
          <Field
            label="Subject Title"
            value={newSubTitle}
            onChangeText={setNewSubTitle}
            placeholder="e.g. A-Level Pure Mathematics"
          />
          <Field
            label="Short Description"
            value={newSubDesc}
            onChangeText={setNewSubDesc}
            placeholder="What learners achieve in this subject..."
          />
          <Field
            label="Tags (comma-separated)"
            value={newSubTags}
            onChangeText={setNewSubTags}
            placeholder="O-Level, Exam Prep"
          />
          <View style={styles.chipRow}>
            {(['blue', 'warning', 'good'] as const).map((t) => {
              const on = newSubTone === t;
              return (
                <Tap
                  key={t}
                  label={`Color ${t}`}
                  selected={on}
                  onPress={() => setNewSubTone(t)}
                  style={[styles.chip, on && styles.chipOn]}>
                  <Text style={[TypeScale.meta, { color: on ? Maple.blue : Maple.body }]}>{t}</Text>
                </Tap>
              );
            })}
          </View>
          <ErrorText message={newSubErr} />
          <Button label="Add Subject" icon="plus" onPress={addSubject} />
        </View>
      </Sheet>

      {/* Sheet 2: Edit Day Hours */}
      <Sheet
        visible={Boolean(editingDay)}
        onClose={() => setEditingDay(null)}
        title={editingDay ? `${editingDay.day} Tutoring Hours` : 'Edit Hours'}>
        {editingDay ? (
          <View style={styles.sheetBody}>
            <View style={styles.cardHead}>
              <Type role="label">Available on {editingDay.day}</Type>
              <Switch
                value={editingDay.available}
                onValueChange={(v) =>
                  setEditingDay((prev) =>
                    prev
                      ? {
                          ...prev,
                          available: v,
                          start: v ? prev.start || '3:00 PM' : null,
                          end: v ? prev.end || '8:00 PM' : null,
                        }
                      : null,
                  )
                }
                trackColor={{ true: Maple.blue, false: Maple.border }}
                accessibilityLabel={`Available on ${editingDay.day}`}
              />
            </View>

            {editingDay.available ? (
              <>
                <View style={styles.sheetField}>
                  <Type role="label">Start Time</Type>
                  <View style={styles.chipWrap}>
                    {START_TIME_OPTIONS.map((tm) => {
                      const on = editingDay.start === tm;
                      return (
                        <Tap
                          key={tm}
                          label={tm}
                          selected={on}
                          onPress={() => setEditingDay((prev) => (prev ? { ...prev, start: tm } : null))}
                          style={[styles.chip, on && styles.chipOn]}>
                          <Text style={[TypeScale.meta, { color: on ? Maple.blue : Maple.body }]}>{tm}</Text>
                        </Tap>
                      );
                    })}
                  </View>
                </View>

                <View style={styles.sheetField}>
                  <Type role="label">End Time</Type>
                  <View style={styles.chipWrap}>
                    {END_TIME_OPTIONS.map((tm) => {
                      const on = editingDay.end === tm;
                      return (
                        <Tap
                          key={tm}
                          label={tm}
                          selected={on}
                          onPress={() => setEditingDay((prev) => (prev ? { ...prev, end: tm } : null))}
                          style={[styles.chip, on && styles.chipOn]}>
                          <Text style={[TypeScale.meta, { color: on ? Maple.blue : Maple.body }]}>{tm}</Text>
                        </Tap>
                      );
                    })}
                  </View>
                </View>
              </>
            ) : null}

            <Button label="Save Day Hours" icon="check" onPress={saveDaySlot} />
          </View>
        ) : null}
      </Sheet>

      {/* Sheet 3: Add Promotion */}
      <Sheet visible={promoSheetOpen} onClose={() => setPromoSheetOpen(false)} title="New Growth Promotion">
        <View style={styles.sheetBody}>
          <Field
            label="Offer Title"
            value={promoTitle}
            onChangeText={setPromoTitle}
            placeholder="e.g. 15% Off Holiday Revision Pack"
          />
          <Field
            label="Discount (%)"
            value={promoDiscount}
            onChangeText={setPromoDiscount}
            keyboardType="numeric"
            placeholder="15"
          />
          <Field
            label="Description"
            value={promoDesc}
            onChangeText={setPromoDesc}
            multiline
            placeholder="Explain who qualifies and how learners claim it..."
          />
          <Field
            label="Valid Dates"
            value={promoValid}
            onChangeText={setPromoValid}
            placeholder="1 Nov – 31 Dec 2026"
          />
          <ErrorText message={promoErr} />
          <Button label="Create Promotion" icon="plus" onPress={addPromotion} />
        </View>
      </Sheet>
    </PageScroll>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1, backgroundColor: Maple.canvas },
  container: {
    width: '100%',
    maxWidth: PAGE_MAX_WIDTH,
    alignSelf: 'center',
    paddingHorizontal: PAGE_GUTTER,
    paddingVertical: Space.lg,
    gap: Space.md,
  },
  flexOne: { flex: 1, minWidth: 0 },
  retryRow: { marginTop: Space.sm, alignSelf: 'flex-start' },
  errorBanner: { padding: Space.sm, borderColor: Maple.error },

  headerRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Space.sm,
  },
  headerLeft: { flex: 1, minWidth: 220, gap: 2 },
  pageTitle: { color: Maple.navy, fontWeight: '800' },
  titleLine: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  headerActions: { flexShrink: 1, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Space.xs },
  urlPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.xxs,
    paddingHorizontal: Space.sm,
    paddingVertical: Space.xs,
    borderRadius: Radii.control,
    borderWidth: 1,
    borderColor: Maple.blueLine,
    backgroundColor: Maple.surface,
  },

  layout: { gap: Space.md },
  layoutWide: { flexDirection: 'row', alignItems: 'stretch' },
  editorCol: { flex: 1, minWidth: 0, gap: Space.md },

  card: { padding: Space.md, gap: Space.md },
  cardHead: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Space.xs,
  },
  switchInline: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },

  profileTop: { gap: Space.md },
  profileTopWide: { flexDirection: 'row', alignItems: 'flex-start' },
  avatarBox: { alignItems: 'center', gap: Space.xs },
  avatarImg: { width: 72, height: 72, borderRadius: Radii.pill },
  avatarFallback: {
    width: 72,
    height: 72,
    borderRadius: Radii.pill,
    backgroundColor: Maple.blueSelected,
    alignItems: 'center',
    justifyContent: 'center',
  },
  profileFields: { flex: 1, minWidth: 0, gap: Space.sm },
  twoColRow: { gap: Space.sm },
  twoColRowWide: { flexDirection: 'row', alignItems: 'flex-start' },

  tutorStrip: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'flex-start',
    gap: Space.md,
    paddingTop: Space.sm,
    borderTopWidth: 1,
    borderTopColor: Maple.border,
  },
  priceWrap: { width: 170 },
  durationWrap: { flex: 1, minWidth: 180, gap: Space.xs },
  availWrap: { gap: Space.xs },

  splitRow: { gap: Space.md },
  splitRowWide: { flexDirection: 'row', alignItems: 'stretch' },
  splitRowFill: { flex: 1 },
  bioPanel: { flex: 1.35, minWidth: 0 },
  videoPanel: { flex: 1, minWidth: 0, justifyContent: 'space-between' },
  videoTop: { gap: Space.sm },
  videoPreviewBox: {
    padding: Space.sm,
    borderRadius: Radii.control,
    backgroundColor: Maple.blueSoft,
    borderWidth: 1,
    borderColor: Maple.blueLine,
    alignItems: 'center',
    gap: Space.xxs,
  },
  videoPlayBadge: {
    width: 34,
    height: 34,
    borderRadius: Radii.pill,
    backgroundColor: Maple.blue,
    alignItems: 'center',
    justifyContent: 'center',
  },

  subGrid: { gap: Space.sm },
  subRow: { gap: Space.sm },
  subRowWide: { flexDirection: 'row', alignItems: 'stretch' },
  subjectCard: {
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
  subjectTop: { gap: Space.xs },
  subjectHeader: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  subjectIcon: {
    width: 28,
    height: 28,
    borderRadius: Radii.control,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconBtn: { padding: Space.xxs },
  tagWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.xxs },
  tagChip: {
    paddingHorizontal: Space.xs,
    paddingVertical: 2,
    borderRadius: Radii.control,
    backgroundColor: Maple.surface,
    borderWidth: 1,
    borderColor: Maple.border,
  },
  subjectFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: Space.xs,
    borderTopWidth: 1,
    borderTopColor: Maple.border,
  },
  spacer: { flex: 1, minWidth: 0 },

  hoursPanel: { flex: 1.25, minWidth: 0 },
  promoPanel: { flex: 1, minWidth: 0 },
  daysGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.xs },
  dayCard: {
    flexGrow: 1,
    minWidth: 78,
    paddingVertical: Space.xs,
    paddingHorizontal: Space.xs,
    borderRadius: Radii.control,
    borderWidth: 1,
    alignItems: 'center',
    gap: 2,
  },
  dayCardOn: { backgroundColor: Maple.blueSoft, borderColor: Maple.blueLine },
  dayCardOff: { backgroundColor: Maple.canvas, borderColor: Maple.border },

  promoList: { gap: Space.xs },
  promoCard: {
    padding: Space.sm,
    borderRadius: Radii.control,
    borderWidth: 1,
    borderColor: Maple.border,
    backgroundColor: Maple.canvas,
    gap: Space.xs,
  },
  promoCardActive: {
    backgroundColor: Maple.successSoft,
    borderColor: Maple.successText,
  },
  promoTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  promoActions: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  promoBody: { flexDirection: 'row', alignItems: 'flex-start', gap: Space.sm },
  discountTile: {
    width: 36,
    height: 36,
    borderRadius: Radii.control,
    backgroundColor: Maple.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },

  /* Right Preview Column */
  previewPanel: { padding: Space.md, gap: Space.md, justifyContent: 'space-between' },
  previewPanelWide: { width: 390 },
  previewTopWrap: { gap: Space.md },
  deviceToggle: {
    flexDirection: 'row',
    borderRadius: Radii.control,
    borderWidth: 1,
    borderColor: Maple.border,
    backgroundColor: Maple.canvas,
    padding: 2,
    gap: 2,
  },
  deviceBtn: { paddingHorizontal: Space.xs, paddingVertical: Space.xxs, borderRadius: Radii.control },
  deviceBtnOn: { backgroundColor: Maple.surface },

  previewFrame: {
    borderRadius: Radii.card,
    borderWidth: 1,
    borderColor: Maple.border,
    backgroundColor: Maple.surface,
    overflow: 'hidden',
  },
  previewFrameMobile: {
    maxWidth: 300,
    alignSelf: 'center',
    width: '100%',
  },
  previewHero: {
    backgroundColor: Maple.navyDeep,
    padding: Space.md,
    gap: Space.sm,
  },
  previewHeroTop: { flexDirection: 'row', alignItems: 'center', gap: Space.sm },
  previewAvatar: { width: 48, height: 48, borderRadius: Radii.pill },
  previewAvatarBlank: {
    width: 48,
    height: 48,
    borderRadius: Radii.pill,
    backgroundColor: Maple.blue,
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewMetrics: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.xs },
  metricPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.xxs,
    paddingHorizontal: Space.xs,
    paddingVertical: 3,
    borderRadius: Radii.pill,
    backgroundColor: Maple.navy,
  },

  previewTabs: {
    flexDirection: 'row',
    borderBottomWidth: 1,
    borderBottomColor: Maple.border,
    paddingHorizontal: Space.xs,
  },
  previewTab: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: Space.xs,
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
  },
  previewTabOn: { borderBottomColor: Maple.blue },

  previewContent: { padding: Space.sm, gap: Space.sm },
  previewPromoStrip: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Space.xs,
    padding: Space.xs,
    borderRadius: Radii.control,
    backgroundColor: Maple.successSoft,
  },
  previewSection: { gap: Space.xs },
  previewSubRow: {
    paddingVertical: Space.xxs,
    borderBottomWidth: 1,
    borderBottomColor: Maple.canvas,
  },
  previewSubCard: {
    padding: Space.xs,
    borderRadius: Radii.control,
    backgroundColor: Maple.canvas,
    gap: 2,
  },
  previewScheduleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: Space.xxs,
    borderBottomWidth: 1,
    borderBottomColor: Maple.canvas,
  },
  reviewHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },

  previewFooter: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Space.xs,
    paddingTop: Space.sm,
    borderTopWidth: 1,
    borderTopColor: Maple.border,
  },

  chipRow: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.xs },
  chip: {
    paddingHorizontal: Space.sm,
    paddingVertical: Space.xs,
    borderRadius: Radii.control,
    borderWidth: 1,
    borderColor: Maple.border,
    backgroundColor: Maple.surface,
  },
  chipOn: { backgroundColor: Maple.blueSelected, borderColor: Maple.blueLine },

  sheetBody: { gap: Space.sm },
  sheetField: { gap: Space.xs },
});
