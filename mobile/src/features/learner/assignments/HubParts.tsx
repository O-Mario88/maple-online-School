/** The pieces of the Assignments page: the "Up next" banner, a row of work, the project cards and the subject cards. */
import { LinearGradient } from 'expo-linear-gradient';
import { type Href, router } from 'expo-router';
import { Fragment } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Image, type Picture, type Tone, toneColors } from '@/components/picture';
import { Maple, Radii, Space, TypeScale } from '@/constants/maple';
import type { IconName } from '@/lib/icons';

import { bannerDue, type SubjectCard, subjectOf } from './hub-data';
import type { WorkRow } from './work-data';

/** A project on the page's right-hand card. */
export interface ProjectCard {
  readonly id: string;
  readonly title: string;
  /** "Team A", or how the learner's team stands; null when the project has neither. */
  readonly team: string | null;
  readonly done: number;
  readonly total: number;
  readonly photo: Picture | null;
  readonly href: Href;
}

const TILE = 40;
const DOT = 18;
/** The banner art is drawn this wide beside the words, on screens with room for both. */
const ART_WIDTH = 620;
const PHOTO = { wide: { width: 136, height: 88 }, phone: { width: 96, height: 68 } } as const;

const SUBJECT_LOOKS: readonly { match: string; icon: IconName; tone: Tone }[] = [
  { match: 'math', icon: 'calculator', tone: 'blue' },
  { match: 'bio', icon: 'leaf', tone: 'green' },
  { match: 'eng', icon: 'book', tone: 'amber' },
  { match: 'geo', icon: 'globe', tone: 'green' },
  { match: 'phy', icon: 'atom', tone: 'blue' },
  { match: 'chem', icon: 'flask', tone: 'teal' },
];
const OTHER_LOOK = { icon: 'doc', tone: 'slate' } as const;

function SubjectTile({ subject }: { subject: string }) {
  const look = SUBJECT_LOOKS.find((s) => subject.toLowerCase().startsWith(s.match)) ?? OTHER_LOOK;
  const { bg, fg } = toneColors(look.tone);
  return (
    <View style={[styles.tile, { backgroundColor: bg }]}>
      <Icon name={look.icon} size={20} color={fg} />
    </View>
  );
}

export const openWork = (w: WorkRow) =>
  router.push(
    w.link
      ? (w.link as Href)
      : { pathname: w.state === 'graded' ? '/learn/assignments/[id]/feedback' : '/learn/assignments/[id]', params: { id: w.id } },
  );

/** Steps as joined circles, ticked as far as they are done: white on the banner, green on a card. */
function StepDots({ done, total, onBanner = false }: { done: number; total: number; onBanner?: boolean }) {
  return (
    <View style={styles.dots}>
      {Array.from({ length: total }, (_, i) => {
        const ticked = i < done;
        const line = onBanner ? styles.lineOnBanner : ticked ? styles.lineDone : styles.lineToDo;
        const dot = onBanner ? (ticked ? styles.dotOnBanner : styles.dotOnBannerOpen) : ticked ? styles.dotDone : styles.dotToDo;
        return (
          <Fragment key={i}>
            {i > 0 ? <View style={[styles.line, line]} /> : null}
            <View style={[styles.dot, dot]}>
              {ticked ? <Icon name="tick" size={11} color={onBanner ? Maple.blue : Maple.white} strokeWidth={3} /> : null}
            </View>
          </Fragment>
        );
      })}
    </View>
  );
}

/** The work to do next, on Maple Blue, beside a drawing of a curve and drawing instruments. */
export function UpNextBanner({ work, art, wide, phone }: { work: WorkRow; art: Picture | null; wide: boolean; phone: boolean }) {
  const started = work.state === 'draft' || work.stepsDone > 0;
  return (
    <LinearGradient colors={[Maple.blueHover, Maple.blue]} start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }} style={[styles.banner, phone && styles.bannerPhone]}>
      {wide && art ? <Image source={art} style={styles.art} contentFit="cover" decorative /> : null}
      <Text style={styles.kicker}>{`Up next  ·  ${bannerDue(work.due)}`}</Text>
      <Text style={[styles.bannerTitle, phone && styles.bannerTitlePhone]} numberOfLines={2}>
        {work.title}
      </Text>
      <View style={[styles.bannerRow, phone && styles.bannerRowPhone]}>
        {work.stepsTotal > 0 ? (
          <View style={[styles.steps, phone && styles.stepsPhone]}>
            <Text style={styles.stepsText}>{`${work.stepsDone} of ${work.stepsTotal} steps complete`}</Text>
            <StepDots done={work.stepsDone} total={work.stepsTotal} onBanner />
          </View>
        ) : null}
        <Pressable style={styles.resume} onPress={() => openWork(work)} accessibilityRole="button">
          <Text style={styles.resumeText}>{started ? 'Resume work' : 'Start work'}</Text>
          <Icon name="arrowRight" size={16} color={Maple.navy} />
        </Pressable>
      </View>
    </LinearGradient>
  );
}

function StateBadge({ work }: { work: WorkRow }) {
  const looks: Record<WorkRow['state'], { icon: IconName; label: string; good: boolean }> = {
    due: { icon: 'clock', label: 'Due', good: false },
    draft: { icon: 'edit', label: 'Draft', good: false },
    submitted: { icon: 'tick', label: 'Submitted', good: true },
    graded: { icon: 'award', label: work.score === undefined ? 'Marked' : `${work.score}/${work.max}`, good: true },
  };
  const { icon, label, good } = work.closed ? { icon: 'clock' as const, label: 'Closed', good: false } : looks[work.state];
  const color = good ? Maple.successText : Maple.warningText;
  return (
    <View style={[styles.badge, good ? styles.badgeGood : styles.badgeOpen]}>
      <Icon name={icon} size={14} color={color} />
      <Text style={[styles.badgeText, { color }]}>{label}</Text>
    </View>
  );
}

export function WorkListRow({ work, first, phone }: { work: WorkRow; first: boolean; phone: boolean }) {
  const when = (
    <View style={phone ? styles.whenPhone : styles.when}>
      <Icon name="calendar" size={14} color={Maple.secondary} />
      <Text style={styles.whenText} numberOfLines={1}>
        {work.due}
      </Text>
    </View>
  );
  return (
    <Pressable style={[styles.row, !first && styles.divider]} onPress={() => openWork(work)} accessibilityRole="button">
      <SubjectTile subject={subjectOf(work)} />
      <View style={styles.rowWords}>
        <Text style={styles.rowTitle} numberOfLines={1}>
          {work.title}
        </Text>
        <Text style={styles.rowSubject} numberOfLines={1}>
          {work.subject}
        </Text>
        {phone ? (
          <View style={styles.phoneMeta}>
            {when}
            <StateBadge work={work} />
          </View>
        ) : null}
      </View>
      {phone ? null : (
        <>
          {when}
          <View style={styles.badgeColumn}>
            <StateBadge work={work} />
          </View>
        </>
      )}
      <Icon name="chevronRight" size={16} color={Maple.secondary} />
    </Pressable>
  );
}

function CardHead({ title, link, href }: { title: string; link: string; href: Href }) {
  return (
    <View style={styles.cardHead}>
      <Text style={styles.cardTitle} accessibilityRole="header">
        {title}
      </Text>
      <Pressable style={styles.headLink} onPress={() => router.push(href)} accessibilityRole="link">
        <Text style={styles.headLinkText}>{link}</Text>
        <Icon name="arrowRight" size={16} color={Maple.blueText} />
      </Pressable>
    </View>
  );
}

export function ProjectWork({ projects, phone }: { projects: readonly ProjectCard[]; phone: boolean }) {
  return (
    <View style={styles.card}>
      <CardHead title="Project work" link="All projects" href="/learn/projects" />
      <View>
        {projects.map((p, i) => (
          <Pressable key={p.id} style={[styles.project, i > 0 && styles.divider]} onPress={() => router.push(p.href)} accessibilityRole="button">
            <View style={[styles.photo, phone && styles.photoPhone]}>
              {p.photo ? <Image source={p.photo} style={StyleSheet.absoluteFill} contentFit="cover" decorative /> : <Icon name="target" size={20} color={Maple.blue} />}
            </View>
            <View style={styles.projectWords}>
              <Text style={styles.projectTitle} numberOfLines={2}>
                {p.title}
              </Text>
              {p.team ? (
                <View style={styles.team}>
                  <Icon name="people" size={14} color={Maple.body} />
                  <Text style={styles.teamText}>{p.team}</Text>
                </View>
              ) : null}
              <Text style={styles.milestones}>{`Milestones: ${p.done} of ${p.total}`}</Text>
              <StepDots done={p.done} total={p.total} />
            </View>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

export function SubjectPracticeCards({ cards, columns }: { cards: readonly SubjectCard[]; columns: 1 | 2 | 4 }) {
  return (
    <View style={styles.card}>
      <CardHead title="Activities & exercises in your subjects" link="Subject library" href="/learn/subjects" />
      <View style={styles.subjects}>
        {cards.map((c) => (
          <View key={c.key} style={columns === 4 ? styles.quarter : columns === 2 ? styles.half : styles.whole}>
            <Pressable
              style={styles.subject}
              onPress={() => router.push({ pathname: '/learn/subjects/[key]', params: { key: c.key } })}
              accessibilityRole="button">
              <View style={styles.subjectTop}>
                <SubjectTile subject={c.name} />
                <View style={styles.rowWords}>
                  <Text style={styles.rowTitle} numberOfLines={1}>
                    {c.name}
                  </Text>
                  <Text style={styles.rowSubject} numberOfLines={1}>
                    {c.detail}
                  </Text>
                </View>
                <Icon name="chevronRight" size={16} color={Maple.secondary} />
              </View>
              <View style={styles.counts}>
                <View style={styles.count}>
                  <Icon name="doc" size={14} color={Maple.secondary} />
                  <Text style={styles.countText}>{c.activities}</Text>
                </View>
                <View style={styles.count}>
                  <Icon name="puzzle" size={14} color={Maple.secondary} />
                  <Text style={styles.countText}>{c.exercises}</Text>
                </View>
              </View>
            </Pressable>
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  tile: { width: TILE, height: TILE, borderRadius: Radii.controlLarge, alignItems: 'center', justifyContent: 'center' },

  dots: { flexDirection: 'row', alignItems: 'center' },
  dot: { width: DOT, height: DOT, borderRadius: Radii.pill, alignItems: 'center', justifyContent: 'center' },
  dotOnBanner: { backgroundColor: Maple.white },
  dotOnBannerOpen: { borderWidth: 1.5, borderColor: Maple.white },
  dotDone: { backgroundColor: Maple.success },
  dotToDo: { borderWidth: 1.5, borderColor: Maple.blueLine, backgroundColor: Maple.white },
  line: { width: 22, height: 2 },
  lineOnBanner: { backgroundColor: Maple.onBlueMuted },
  lineDone: { backgroundColor: Maple.success },
  lineToDo: { backgroundColor: Maple.borderStrong },

  banner: { minHeight: 144, borderRadius: Radii.card, paddingHorizontal: Space.xl, paddingVertical: Space.lg, overflow: 'hidden', justifyContent: 'center', gap: Space.xxs },
  bannerPhone: { padding: Space.md, minHeight: 0 },
  art: { position: 'absolute', right: 0, top: 0, bottom: 0, width: ART_WIDTH, height: '100%' },
  kicker: { ...TypeScale.button, color: Maple.onBlueMuted },
  bannerTitle: { ...TypeScale.displayTitlePhone, color: Maple.white },
  bannerTitlePhone: TypeScale.displayCard,
  bannerRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: Space.md, marginTop: Space.xs },
  bannerRowPhone: { gap: Space.sm },
  steps: { flexDirection: 'row', alignItems: 'center', gap: Space.md },
  stepsPhone: { flexWrap: 'wrap', gap: Space.sm },
  stepsText: { ...TypeScale.label, color: Maple.white },
  resume: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Space.xs, minHeight: 40, paddingHorizontal: Space.md, borderRadius: Radii.control, backgroundColor: Maple.white },
  resumeText: { ...TypeScale.button, color: Maple.navy },

  card: { padding: Space.lg, borderRadius: Radii.card, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface },
  cardHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: Space.xs, marginBottom: Space.sm },
  cardTitle: { ...TypeScale.sectionTitle, color: Maple.navy, flexShrink: 1 },
  headLink: { flexDirection: 'row', alignItems: 'center', gap: Space.xs, minHeight: 32 },
  headLinkText: { ...TypeScale.button, color: Maple.blueText },
  divider: { borderTopWidth: 1, borderTopColor: Maple.border },

  row: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, paddingVertical: Space.sm },
  rowWords: { flex: 1, minWidth: 0 },
  rowTitle: { ...TypeScale.body, fontWeight: '600', color: Maple.navy },
  rowSubject: { ...TypeScale.meta, color: Maple.secondary },
  when: { width: 160, flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  phoneMeta: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Space.xs, marginTop: Space.xxs },
  whenPhone: { flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: Space.xxs },
  whenText: { ...TypeScale.meta, fontWeight: '500', color: Maple.body, flexShrink: 1 },
  badgeColumn: { width: 108, alignItems: 'flex-end' },
  badge: { flexDirection: 'row', alignItems: 'center', gap: Space.xxs, paddingHorizontal: Space.xs, paddingVertical: Space.xxs, borderRadius: Radii.pill },
  badgeOpen: { backgroundColor: Maple.warningSoft },
  badgeGood: { backgroundColor: Maple.successSoft },
  badgeText: { ...TypeScale.meta, fontWeight: '600' },

  project: { flexDirection: 'row', alignItems: 'center', gap: Space.md, paddingVertical: Space.sm },
  photo: { ...PHOTO.wide, borderRadius: Radii.controlLarge, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: Maple.blueSoft },
  photoPhone: PHOTO.phone,
  projectWords: { flex: 1, minWidth: 0, gap: Space.xxs },
  projectTitle: { ...TypeScale.body, fontWeight: '600', color: Maple.navy },
  team: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: Space.xxs, paddingHorizontal: Space.xs, paddingVertical: 2, borderRadius: Radii.control, backgroundColor: Maple.blueSoft },
  teamText: { ...TypeScale.meta, fontWeight: '500', color: Maple.body },
  milestones: { ...TypeScale.meta, fontWeight: '500', color: Maple.body },

  subjects: { flexDirection: 'row', flexWrap: 'wrap', margin: -Space.xxs - 2 },
  quarter: { width: '25%', padding: Space.xxs + 2 },
  half: { width: '50%', padding: Space.xxs + 2 },
  whole: { width: '100%', padding: Space.xxs + 2 },
  subject: { flexGrow: 1, gap: Space.sm, padding: Space.md, borderRadius: Radii.tile, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.subtle },
  subjectTop: { flexDirection: 'row', alignItems: 'center', gap: Space.sm },
  counts: { flexDirection: 'row', flexWrap: 'wrap', columnGap: Space.md, rowGap: Space.xxs, paddingTop: Space.xs, borderTopWidth: 1, borderTopColor: Maple.border },
  count: { flexDirection: 'row', alignItems: 'center', gap: Space.xxs },
  countText: { ...TypeScale.meta, fontWeight: '500', color: Maple.body },
});
