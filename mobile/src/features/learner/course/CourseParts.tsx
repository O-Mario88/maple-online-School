import { Image } from '@/components/picture';
import { router } from 'expo-router';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { DomainChip } from '@/features/learner/cbc/CbcParts';
import { Bar, panel } from '@/features/learner/dashboard/DashParts';
import { Maple } from '@/constants/maple';
import { Palette } from '@/constants/palette';
import { toast } from '@/lib/toast';

import type { Picture } from '@/components/picture';

import { completedText, type Course, type CourseLesson, type CourseModule, lessonHref } from './course-data';

/** The strip of squad faces the design draws, and how many members it pictures. */
const FACES_WIDTH = 196;
const FACES_HEIGHT = 37;
const SQUAD_FACES = 6;

export type { Course };

const INK = Maple.navy;
const BODY = Maple.body;
const BLUE = Maple.blue;
export { panel };

export function Tick({ size = 22 }: { size?: number }) {
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: Maple.successText, alignItems: 'center', justifyContent: 'center' }}>
      <Icon name="check" size={size * 0.62} color={Maple.surface} />
    </View>
  );
}

/** One module in the map: number, title, progress, offline download (when onSave is given) and open. */
export function ModuleCard({ m, on, saved, onPress, onSave, phone = false }: { m: CourseModule; on: boolean; saved: boolean; onPress: () => void; onSave?: () => void; phone?: boolean }) {
  const done = m.progress >= 1;
  return (
    <View style={[styles.module, phone && styles.moduleP, on && styles.moduleOn]}>
      <Pressable style={styles.mOpen} onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={`Module ${m.n}: ${m.title}`}>
      <Image decorative source={m.icon} style={phone ? styles.mIconP : styles.mIcon} />
      <View style={styles.flex}>
        <Text style={styles.mNum}>{`Module ${m.n}`}</Text>
        <Text style={[styles.mTitle, m.title.length > 26 && styles.mTitleLong]} numberOfLines={1}>
          {m.title}
        </Text>
        <View style={styles.mBarRow}>
          <View style={styles.flex}>
            <Bar value={m.progress} color={done ? Palette.teal700 : BLUE} track={Maple.disabledSurface} height={5} />
          </View>
          <Text style={styles.mPct}>{`${Math.round(m.progress * 100)}%`}</Text>
        </View>
      </View>
      </Pressable>
      {done ? (
        <Tick size={20} />
      ) : !onSave ? null : (
        <Pressable style={[styles.dl, saved && styles.dlOn]} onPress={onSave} accessibilityRole="button" accessibilityLabel={saved ? `Module ${m.n} saved for offline` : `Download module ${m.n} for offline`} hitSlop={6}>
          <Icon name={saved ? 'check' : 'download'} size={16} color={saved ? Maple.surface : BLUE} />
        </Pressable>
      )}
      <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`Open module ${m.n}`} hitSlop={6}>
        <Icon name="chevronRight" size={16} color={INK} />
      </Pressable>
    </View>
  );
}

/** The lesson page: this lesson's when it has an id (a real build), the sample's otherwise. */
const openLesson = (l: CourseLesson) => router.push(lessonHref(l.id, l.course));

export function LessonRow({ l }: { l: CourseLesson }) {
  const current = l.status === 'current';
  return (
    <View style={[styles.lesson, current && styles.lessonOn]}>
      <Image decorative source={l.thumb} style={styles.thumb} />
      <View style={styles.flex}>
        <Text style={styles.lTitle}>{l.title}</Text>
        <View style={styles.lMeta}>
          <Icon name={l.kind === 'Practice' ? 'clipboard' : 'play'} size={13} color={BODY} />
          <Text style={styles.lMetaText}>{l.length ? `${l.kind} • ${l.length}` : l.kind}</Text>
          {l.domain ? <DomainChip domain={l.domain} /> : null}
        </View>
      </View>
      {l.status === 'done' ? <Tick size={22} /> : null}
      {current ? (
        <Pressable style={styles.cont} accessibilityRole="button" onPress={() => openLesson(l)}>
          <Text style={styles.contText}>Continue</Text>
          <Icon name="arrowRight" size={15} color={Maple.surface} />
        </Pressable>
      ) : null}
      {l.status === 'todo' ? <View style={styles.todo} /> : null}
    </View>
  );
}

/** A thick ring showing a share (drawn with borders; good to the nearest quarter). */
export function Ring({ value, size = 92 }: { value: number; size?: number }) {
  const q = Math.round(value * 4);
  const c = (i: number) => (i < q ? BLUE : Maple.blueSelected);
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <View style={{ position: 'absolute', width: size, height: size, borderRadius: size / 2, borderWidth: 9, borderTopColor: c(0), borderRightColor: c(1), borderBottomColor: c(2), borderLeftColor: c(3), transform: [{ rotate: '45deg' }] }} />
      <Text style={styles.ringText}>{`${Math.round(value * 100)}%`}</Text>
    </View>
  );
}

export function ProgressCard({ c }: { c: Course }) {
  const b = c.progressBreakdown;
  const rows = [
    { dot: Palette.teal700, text: completedText(b.completed) },
    ...(b.inProgress === null ? [] : [{ dot: BLUE, text: `${b.inProgress} in progress` }]),
    { dot: Maple.borderStrong, text: `${b.notStarted} not started` },
  ];
  return (
    <View style={[styles.side, styles.progress]}>
      <Text style={styles.sideTitle}>Your Progress</Text>
      <View style={styles.progressRow}>
        <Ring value={c.progress} />
        <View style={styles.gap8}>
          {rows.map((r) => (
            <View key={r.text} style={styles.legend}>
              <View style={[styles.legendDot, { backgroundColor: r.dot }]} />
              <Text style={styles.legendText}>{r.text}</Text>
            </View>
          ))}
        </View>
      </View>
    </View>
  );
}

/** The squad's faces: the sample's strip, or a real squad's members' pictures side by side in the same space. */
function Faces({ faces }: { faces: NonNullable<Course['squad']>['faces'] }) {
  if (!Array.isArray(faces)) return <Image decorative source={faces as Picture} style={styles.facesImg} contentFit="contain" />;
  const width = FACES_WIDTH / Math.max(faces.length, SQUAD_FACES);
  return (
    <View style={[styles.facesImg, styles.facesRow]}>
      {faces.map((f, i) => (
        <Image key={i} decorative source={f} style={{ width, height: FACES_HEIGHT }} contentFit="cover" />
      ))}
    </View>
  );
}

export function SquadCard({ c, joined, onJoin, onOpen }: { c: Course; joined: boolean; onJoin: () => void; onOpen?: () => void }) {
  if (!c.squad) return null;
  return (
    <View style={styles.side}>
      <Pressable style={styles.squadHead} onPress={onOpen} disabled={!onOpen} accessibilityRole={onOpen ? 'link' : undefined} accessibilityLabel={onOpen ? 'Open the study squad' : undefined}>
        <Icon name="people" size={30} color={BLUE} />
        <View style={styles.flex}>
          <Text style={styles.squadTitle}>Cohort Study Squad</Text>
          <Text style={styles.small}>{`${c.squad.learners} learners in this cohort`}</Text>
        </View>
        <Icon name="arrowRight" size={16} color={BLUE} />
      </Pressable>
      <View style={styles.faces}>
        <Faces faces={c.squad.faces} />
        <Text style={styles.moreFaces}>{`+${c.squad.more}`}</Text>
      </View>
      <Pressable style={styles.join} onPress={onJoin} accessibilityRole="button">
        <Icon name={joined ? 'check' : 'people'} size={16} color={BLUE} />
        <Text style={styles.joinText}>{joined ? 'You’re in the squad' : 'Join Study Squad'}</Text>
      </Pressable>
    </View>
  );
}

export function BadgesCard({ c }: { c: Course }) {
  if (c.badges.length === 0) return null;
  return (
    <View style={styles.side}>
      <View style={styles.squadHead}>
        <Text style={[styles.sideTitle, styles.flex]}>Module Achievements</Text>
        <Text style={styles.seeAll}>See All</Text>
      </View>
      <View style={styles.badges}>
        {c.badges.map((b) => (
          <View key={b.title} style={styles.badge}>
            <Image decorative source={b.icon} style={styles.badgeIcon} contentFit="contain" />
            <Text style={styles.badgeTitle}>{b.title}</Text>
            <Text style={styles.badgeDetail}>{b.detail}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

/** A resource opens where its teacher keeps it, or in the Library. */
function openResource(r: Course['resources'][number]) {
  if (r.url) void Linking.openURL(r.url).catch(() => toast(`Couldn't open ${r.title}.`));
  else if (r.id) router.push({ pathname: '/learn/library/[id]', params: { id: r.id } });
}

export function ResourcesCard({ c }: { c: Course }) {
  if (c.resources.length === 0) return null;
  return (
    <View style={styles.resources}>
      <Text style={styles.sideTitle}>Module Resources</Text>
      <View style={styles.files}>
        {c.resources.map((r) => (
          <Pressable
            key={r.id ?? r.title}
            style={styles.file}
            disabled={!r.id}
            onPress={() => openResource(r)}
            accessibilityRole={r.id ? 'link' : undefined}
            accessibilityLabel={r.id ? `Open ${r.title}` : undefined}
          >
            <View style={styles.fileTop}>
              <Image decorative source={r.icon} style={styles.fileIcon} />
              <View style={styles.flex}>
                <Text style={styles.fileTitle} numberOfLines={1}>
                  {r.title}
                </Text>
                <Text style={styles.fileMeta}>{r.meta}</Text>
              </View>
            </View>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  gap8: { gap: 10 },
  module: { height: 78, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 12, ...panel, borderRadius: 11, borderWidth: 1, borderColor: Maple.disabledSurface },
  moduleP: { height: 66, paddingHorizontal: 10 },
  moduleOn: { borderWidth: 2, borderColor: Maple.blue, backgroundColor: Maple.blueSoft },
  mOpen: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 },
  mIcon: { width: 50, height: 50, borderRadius: 25 },
  mIconP: { width: 42, height: 42, borderRadius: 21 },
  mNum: { fontSize: 11.5, color: INK },
  mTitle: { marginTop: 2, fontSize: 13.5, color: INK },
  mTitleLong: { fontSize: 11.5 },
  mBarRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 6 },
  mPct: { width: 32, fontSize: 11, color: INK, textAlign: 'right' },
  dl: { width: 32, height: 32, borderRadius: 16, borderWidth: 1, borderColor: Maple.border, alignItems: 'center', justifyContent: 'center', backgroundColor: Maple.surface },
  dlOn: { backgroundColor: BLUE, borderColor: BLUE },
  lesson: { height: 68, flexDirection: 'row', alignItems: 'center', gap: 13, paddingHorizontal: 7, borderRadius: 8, borderWidth: 1, borderColor: Maple.disabledSurface, backgroundColor: Maple.surface },
  lessonOn: { borderWidth: 2, borderColor: Maple.blue, backgroundColor: Maple.blueSoft },
  thumb: { width: 76, height: 54, borderRadius: 4 },
  lTitle: { fontSize: 13.5, fontWeight: '500', color: INK },
  lMeta: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 5 },
  lMetaText: { fontSize: 12, color: BODY },
  cont: { width: 118, height: 38, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: 6, backgroundColor: Maple.blue },
  contText: { fontSize: 13.5, fontWeight: '500', color: Maple.surface },
  todo: { width: 18, height: 18, borderRadius: 9, backgroundColor: Maple.blueSelected, marginRight: 16 },
  ringText: { fontSize: 18, fontWeight: '700', color: INK },
  side: { padding: 16, paddingTop: 18, ...panel, borderRadius: 13 },
  progress: { backgroundColor: Maple.blueSoft },
  sideTitle: { fontSize: 15.5, fontWeight: '700', color: INK },
  progressRow: { flexDirection: 'row', alignItems: 'center', gap: 22, marginTop: 10 },
  legend: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  legendDot: { width: 8, height: 8, borderRadius: 4 },
  legendText: { fontSize: 11, color: INK },
  squadHead: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  squadTitle: { fontSize: 14, fontWeight: '600', color: INK },
  small: { marginTop: 3, fontSize: 11, color: BODY },
  faces: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 14 },
  facesImg: { width: FACES_WIDTH, height: FACES_HEIGHT },
  facesRow: { flexDirection: 'row', overflow: 'hidden' },
  moreFaces: { width: 30, height: 30, borderRadius: 15, backgroundColor: Maple.blueSoft, textAlign: 'center', lineHeight: 30, fontSize: 11, color: BLUE, overflow: 'hidden' },
  join: { height: 38, marginTop: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, borderRadius: 7, backgroundColor: Maple.blueSoft },
  joinText: { fontSize: 12.5, fontWeight: '500', color: BLUE },
  seeAll: { fontSize: 11.5, color: BLUE },
  badges: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 14 },
  badge: { width: 76, alignItems: 'center' },
  badgeIcon: { width: 52, height: 54 },
  badgeTitle: { marginTop: 6, fontSize: 10.5, color: INK, textAlign: 'center' },
  badgeDetail: { marginTop: 3, fontSize: 10.5, color: BODY, textAlign: 'center' },
  resources: { padding: 16, ...panel, borderRadius: 13 },
  files: { flexDirection: 'row', gap: 10, marginTop: 14 },
  file: { flex: 1, height: 78, padding: 10, borderRadius: 6, borderWidth: 1, borderColor: Maple.disabledSurface },
  fileTop: { flexDirection: 'row', gap: 8 },
  fileIcon: { width: 22, height: 22 },
  fileTitle: { fontSize: 10.5, fontWeight: '500', color: INK },
  fileMeta: { marginTop: 3, fontSize: 9, color: BODY },
});
