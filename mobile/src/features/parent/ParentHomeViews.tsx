import { Image } from '@/components/picture';
import { LinearGradient } from 'expo-linear-gradient';
import { type Href, router } from 'expo-router';
import { createContext, type ReactNode, useContext, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Modal } from '@/components/ui/Modal';
import { PremiumTiles } from '@/features/portal/Premium';
import { LanguageMenu } from '@/components/shell/LanguageMenu';
import { Bar } from '@/features/learner/dashboard/DashParts';
import { ProgressRing } from '@/features/learner/exam/ExamNav';
import { FacePhoto } from '@/features/portal/FacePhoto';
import { distinctChildSchools } from '@/lib/family/links';
import { useSwitcher } from '@/lib/switcher-context';
import { type ParentChildProfile, type ParentHomeData, type ParentHomeLive, parentPage } from './home-data';
import { openMenuPage } from '@/lib/menu-nav';
import { BLUE, BODY, GREEN, INK, PARENT_HOME_REF_WIDTH } from './ParentHomeViews.styles';
import { phoneStyles } from './ParentHomeViews.phoneStyles';
import { ParentSheetContext, useParentSheet } from './ParentSheet';
import { AddChildClaimModal } from './ParentClaimModal';
import { Maple } from '@/constants/maple';
import { MapleLogo } from '@/components/brand/MapleLogo';
import { PAGE_TITLE } from '@/lib/fonts/type';
import { Overlay, Palette } from '@/constants/palette';

/** The child's initial in the welcome card, inside the photo's ring on a phone. */
const HERO_INITIAL = 60;

export { PARENT_HOME_REF_WIDTH };
export type { ParentHomeData };

/** The parent dashboard reference's desktop width (1280 wide, sidebar included). */

const WAVE_BARS = [6, 12, 9, 16, 20, 13, 8, 15, 22, 18, 10, 14, 19, 11, 7, 14, 17, 10, 13, 8, 5, 9];

/** Opens a page from one of the home's cards; the design build opens the sample pages as drawn. */
const OpenPage = createContext<(href: Href) => void>((href) => router.push(href));
const useOpenPage = () => useContext(OpenPage);

/** In a real build: the parent's own page for that address, showing the child on screen. */
const openForChild = (live: ParentHomeLive | undefined, child: ParentChildProfile) => (href: Href) => {
  if (!live) return router.push(href);
  live.onChooseChild(child.id);
  router.push(parentPage(String(href)) as Href);
};

function Card({ style, children }: { style?: object; children: ReactNode }) {
  const styles = useParentSheet();
  return <View style={[styles.card, style]}>{children}</View>;
}

/** The welcome card's photo of the child: their own picture, else their initial. */
function HeroChild({ child }: { child: ParentChildProfile }) {
  const styles = useParentSheet();
  const photo = child.heroPhoto ?? child.avatar;
  if (photo) return <Image source={photo} style={styles.heroChildPhoto} contentFit="cover" accessibilityLabel={`${child.fullName} smiling`} />;
  return (
    <View style={[styles.heroChildPhoto, extraStyles.heroInitial]}>
      <FacePhoto source={undefined} name={child.fullName} size={HERO_INITIAL} />
    </View>
  );
}

/** Left dark navy sidebar for the Parent Dashboard (Image 2). */
function ParentSidebar({ p }: { p: ParentHomeData }) {
  const styles = useParentSheet();
  const openPage = useOpenPage();
  return (
    <LinearGradient colors={[Palette.blue950d, Palette.blue950b]} style={styles.side}>
      <Pressable style={styles.logo} onPress={() => openMenuPage('/')} accessibilityRole="link">
        <MapleLogo markStyle={styles.leaf} />
      </Pressable>
      <View style={styles.nav} role="navigation" accessibilityLabel="Main menu">
        {p.nav.map((n) => {
          const on = n.label === 'Home';
          return (
            <Pressable
              key={n.label}
              style={[styles.navItem, on && styles.navOn]}
              onPress={() => openMenuPage(n.href)}
              accessibilityRole="link"
              accessibilityState={{ selected: on }}
              aria-current={on ? 'page' : undefined}>
              <Icon name={n.icon} size={16} color={Maple.surface} />
              <Text style={[styles.navText, on && styles.navTextOn]} numberOfLines={1}>
                {n.label}
              </Text>
              {n.badge ? (
                <View style={styles.navBadge}>
                  <Text style={styles.navBadgeText}>{n.badge}</Text>
                </View>
              ) : null}
            </Pressable>
          );
        })}
      </View>
      <LinearGradient colors={[Palette.blue900d, Maple.blueHover, Palette.blue700]} style={styles.explorePromo}>
        <Image decorative source={p.sidebarBooksArt} style={styles.promoArt} contentFit="cover" />
        <Text style={styles.promoTitle}>{'Explore. Learn.\nGrow.'}</Text>
        <Text style={styles.promoSub}>{'New subjects, books\nand live sessions\navailable now.'}</Text>
        <Pressable
          style={styles.promoBtn}
          onPress={() => openPage('/learn/explore')}
          accessibilityRole="button"
          accessibilityLabel="Explore Now">
          <Text style={styles.promoBtnText}>Explore Now</Text>
          <Icon name="arrowRight" size={12} color={INK} />
        </Pressable>
      </LinearGradient>
    </LinearGradient>
  );
}

/** Top header bar for the Parent Dashboard, displaying the active child's name/grade on the right and allowing portal switching. */
function ParentHeader({ p, child }: { p: ParentHomeData; child: ParentChildProfile }) {
  const styles = useParentSheet();
  const openPage = useOpenPage();
  const switcher = useSwitcher();
  return (
    <View style={styles.header}>
      <Pressable
        style={styles.listBtn}
        onPress={() => openPage('/more')}
        accessibilityRole="button"
        accessibilityLabel="Navigation menu">
        <Icon name="list" size={19} color={BLUE} />
      </Pressable>
      <View style={styles.search}>
        <Icon name="search" size={15} color={BLUE} />
        <TextInput
          style={styles.searchInput}
          placeholder="Search classes, assignments, resources, teachers, or topics..."
          placeholderTextColor={Maple.secondary}
          accessibilityLabel="Search"
        />
      </View>
      <View style={styles.flex} />
      <LanguageMenu style={styles.lang}>
        <Icon name="globe" size={17} color={INK} />
        <Text style={styles.langText}>English</Text>
        <Icon name="chevronDown" size={12} color={INK} />
      </LanguageMenu>
      <Pressable
        style={styles.bell}
        onPress={() => openPage('/messages')}
        accessibilityRole="button"
        accessibilityLabel={`Notifications, ${p.unreadNotifications} unread`}
        hitSlop={8}>
        <Icon name="bell" size={21} color={INK} />
        {p.unreadNotifications > 0 ? (
          <View style={styles.badge}>
            <Text style={styles.badgeText}>{p.unreadNotifications}</Text>
          </View>
        ) : null}
      </Pressable>
      <Pressable
        style={styles.me}
        onPress={switcher?.open}
        accessibilityRole="button"
        accessibilityHint="Opens the mode switcher" testID="signed-in-person">
        <FacePhoto source={child.avatar} name={child.fullName} size={36} />
        <View>
          <Text style={styles.meName}>{child.fullName}</Text>
          <View style={styles.meSubRow}>
            <Text style={styles.meGrade}>{child.tabGrade}</Text>
            <Icon name="chevronDown" size={10} color={BODY} />
          </View>
        </View>
        <Icon name="chevronDown" size={13} color={INK} />
      </Pressable>
    </View>
  );
}

/**
 * Hero Banner with "My Children" switcher bar:
 * Toggling any child immediately brings up that student's profile (even across different schools on the platform).
 */
function ParentHeroBanner({
  p,
  childrenList,
  selectedId,
  onSelect,
  onOpenAddModal,
}: {
  p: ParentHomeData;
  childrenList: readonly ParentChildProfile[];
  selectedId: string;
  onSelect: (id: string) => void;
  onOpenAddModal: () => void;
}) {
  const styles = useParentSheet();
  const [weekOpen, setWeekOpen] = useState(false);
  const [weekRange, setWeekRange] = useState(p.weekRange);
  const weekOptions = p.weeks ?? [p.weekRange, '13 – 19 Oct 2026', '6 – 12 Oct 2026'];
  const activeChild = childrenList.find((c) => c.id === selectedId) ?? childrenList[0];
  return (
    <LinearGradient colors={[Maple.blueLine, Maple.blueSelected, Maple.blueSoft]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.hero}>
      <HeroChild child={activeChild} />
      <View style={styles.heroBody}>
        <View style={styles.heroTopRow}>
          <View style={styles.flex}>
            <Text style={styles.heroWelcome} {...PAGE_TITLE}>Welcome back!</Text>
            <Text style={styles.heroSub}>{`Here’s how ${activeChild.firstName}’s learning is going this week.`}</Text>
          </View>
          <View style={styles.weekRightCol}>
            <Pressable
              style={styles.weekDropdown}
              onPress={() => setWeekOpen(true)}
              accessibilityRole="button">
              <View style={styles.weekCalIcon}>
                <Icon name="calendar" size={15} color={BLUE} />
              </View>
              <View style={styles.weekText}>
                <Text style={styles.weekTitle}>This Week</Text>
                <Text style={styles.weekDate}>{weekRange}</Text>
              </View>
              <Icon name="chevronDown" size={13} color={INK} />
            </Pressable>
            <Image decorative source={p.heroBooksArt} style={styles.heroBooksImg} contentFit="cover" />
          </View>
        </View>

        <Modal visible={weekOpen} transparent animationType="fade" onRequestClose={() => setWeekOpen(false)}>
          <Pressable style={extraStyles.modalBackdrop} onPress={() => setWeekOpen(false)}>
            <View style={extraStyles.modalCard}>
              <Text style={extraStyles.modalTitle}>Select Week</Text>
              {weekOptions.map((wk) => {
                const active = wk === weekRange;
                return (
                  <Pressable
                    key={wk}
                    style={[extraStyles.weekOpt, active && extraStyles.weekOptOn]}
                    onPress={() => {
                      setWeekRange(wk);
                      setWeekOpen(false);
                    }}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: active }}>
                    <Text style={[extraStyles.weekOptText, active && extraStyles.weekOptTextOn]}>{wk}</Text>
                    {active ? <Icon name="check" size={16} color={BLUE} /> : null}
                  </Pressable>
                );
              })}
            </View>
          </Pressable>
        </Modal>

        <Text style={styles.myChildrenLabel}>My Children</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.childrenBar}>
          {childrenList.map((c) => {
            const on = c.id === activeChild.id;
            return (
              <Pressable
                key={c.id}
                style={[styles.childPill, on && styles.childPillOn]}
                onPress={() => onSelect(c.id)}
                accessibilityRole="radio"
                accessibilityState={{ checked: on }}>
                <FacePhoto source={c.avatar} name={c.fullName} size={28} />
                <View>
                  <Text style={[styles.childPillName, on && styles.childPillNameOn]}>{c.tabName}</Text>
                  {c.tabGrade ? <Text style={styles.childPillGrade}>{c.tabGrade}</Text> : null}
                </View>
              </Pressable>
            );
          })}
          <Pressable
            style={styles.addChildPill}
            onPress={onOpenAddModal}
            accessibilityRole="button"
            accessibilityLabel="Add Child via QR code or platform claim">
            <Icon name="plus" size={13} color={BLUE} />
            <Text style={styles.addChildText}>Add Child</Text>
          </Pressable>
        </ScrollView>
      </View>
    </LinearGradient>
  );
}

/** Active child profile summary card + 4 separate subject cards row below it (updates dynamically when toggled!). */
function StudentProfileOverviewCard({ child, phone = false }: { child: ParentChildProfile; phone?: boolean }) {
  const styles = useParentSheet();
  const openPage = useOpenPage();
  return (
    <>
      <Card>
        <View style={styles.profileTopRow}>
          {/* Student Avatar + Name + Grade/School + Active Learner Badge */}
          <View style={styles.profileIdentity}>
            <FacePhoto source={child.avatar} name={child.fullName} size={phone ? 68 : 82} />
            <View style={styles.profileTextCol}>
              <Text style={styles.profileName}>{child.fullName}</Text>
              <Text style={styles.profileSchool}>{child.gradeAndSchool}</Text>
              <View style={styles.activeLearnerBadge}>
                <View style={styles.activeCheckDot}>
                  <Icon name="check" size={9} color={Maple.surface} />
                </View>
                <Text style={styles.activeLearnerText}>{child.statusBadge}</Text>
              </View>
            </View>
          </View>

          {/* Green Weekly Highlight Box */}
          <View style={styles.greatWeekBox}>
            <View style={styles.greatWeekStar}>
              <Icon name="star" size={16} color={Maple.surface} />
            </View>
            <View style={styles.flex}>
              <Text style={styles.greatWeekTitle}>{child.weekSummaryTitle}</Text>
              <Text style={styles.greatWeekBody}>{child.weekSummaryBody}</Text>
            </View>
          </View>

          {/* Circular Completion Ring + Achievements & Weekly Delta */}
          <View style={styles.completionCluster}>
            <View style={styles.ringWrap}>
              <ProgressRing value={child.overallCompletion / 100} size={78} stroke={7} color={GREEN} track={Maple.successSoft} labelSize={15} />
              <Text style={styles.ringSubLabel}>{'Overall\nCompletion'}</Text>
            </View>
            <View style={styles.clusterStatsCol}>
              <View style={styles.clusterStatItem}>
                <Icon name="star" size={18} color={Maple.warning} />
                <View>
                  <Text style={styles.clusterStatNum}>{child.achievementsCount}</Text>
                  <Text style={styles.clusterStatLabel}>Achievements</Text>
                </View>
              </View>
              {child.weeklyDelta ? (
                <View style={styles.clusterStatItem}>
                  <View style={styles.upArrowBox}>
                    <Icon name="chart" size={12} color={Maple.surface} />
                  </View>
                  <View>
                    <Text style={[styles.clusterStatNum, { color: GREEN }]}>{child.weeklyDelta}</Text>
                    <Text style={styles.clusterStatLabel}>vs. last week</Text>
                  </View>
                </View>
              ) : null}
            </View>
          </View>
        </View>
      </Card>

      {/* 4 Separate White Subject Cards Row (matching Image 2); premium tiles on phones */}
      {phone ? (
        <PremiumTiles
          title="Subject Performance"
          subtitle="This term's scores by subject."
          minHeight={140}
          items={child.subjects.map((s) => ({ label: s.subject, value: s.score, icon: s.icon, tone: 'blue' as const, color: s.color, delta: s.delta, caption: 'this term', onPress: () => openPage('/learn/progress') }))}
        />
      ) : (
      <View style={styles.subjectsRow}>
        {child.subjects.map((s) => (
          <Pressable
            key={s.id}
            style={styles.subjectCard}
            onPress={() => openPage('/learn/progress')}
            accessibilityRole="link">
            <View style={[styles.subjectIconTile, { backgroundColor: s.color }]}>
              <Icon name={s.icon} size={18} color={Maple.surface} />
            </View>
            <View>
              <Text style={styles.subjectCardName}>{s.subject}</Text>
              <View style={styles.subjectCardScoreRow}>
                <Text style={styles.subjectCardScore}>{s.score}</Text>
                {s.delta ? <Text style={styles.subjectCardDelta}>{`↑${s.delta}`}</Text> : null}
              </View>
            </View>
          </Pressable>
        ))}
      </View>
      )}
    </>
  );
}

/** Voice note card from the active child's teacher. */
function ParentTeacherVoiceCard({ child }: { child: ParentChildProfile }) {
  const styles = useParentSheet();
  const [playing, setPlaying] = useState(false);
  const m = child.teacherMessage;
  // A child whose home is built from their records has no teacher's voice note: the card is left out.
  if (!m.quote && !m.heading) return null;
  return (
    <Card>
      <View style={styles.voiceRow}>
        <FacePhoto source={m.avatar} name={m.teacherName} size={52} />
        <View style={styles.voiceMeta}>
          <Text style={styles.voiceTitle}>{m.heading}</Text>
          <Text style={styles.voiceSub}>{m.teacherName}</Text>
          <Text style={styles.voiceSub}>{m.teacherRole}</Text>
        </View>
        <View style={styles.voicePlayer}>
          <Pressable
            style={styles.playCircle}
            onPress={() => setPlaying((prev) => !prev)}
            accessibilityRole="button"
            accessibilityLabel={playing ? 'Pause voice message' : 'Play voice message'}>
            <Icon name={playing ? 'pause' : 'playFill'} size={13} color={Maple.surface} />
          </Pressable>
          <View style={styles.waveWrap}>
            {WAVE_BARS.map((h, i) => (
              <View
                key={i}
                style={[
                  styles.waveBar,
                  {
                    height: h,
                    backgroundColor: playing || i < 12 ? BLUE : Maple.borderStrong,
                  },
                ]}
              />
            ))}
          </View>
          <Text style={styles.voiceDuration}>{playing ? '0:07 / 0:20' : m.duration}</Text>
        </View>
        <View style={styles.quoteBubble}>
          <Text style={styles.quoteGlyph}>“</Text>
          <Text style={styles.quoteBody}>{m.quote}</Text>
        </View>
      </View>
    </Card>
  );
}

/** Upcoming Activities + Recent Work side-by-side cards for the active child. */
function ActivitiesAndRecentRow({ child }: { child: ParentChildProfile }) {
  const styles = useParentSheet();
  const openPage = useOpenPage();
  return (
    <View style={styles.twoColRow}>
      {/* Left: Upcoming Activities */}
      <Card style={styles.halfCard}>
        <View style={styles.cardHeaderRow}>
          <View style={[styles.headerIconTile, { backgroundColor: Maple.blueSoft }]}>
            <Icon name="calendar" size={15} color={BLUE} />
          </View>
          <View style={styles.flex}>
            <Text style={styles.cardHeaderTitle}>Upcoming Activities</Text>
            <Text style={styles.cardHeaderSub}>Classes, assignments and important dates.</Text>
          </View>
          <Pressable style={styles.viewAllLink} onPress={() => openPage('/learn/live')} accessibilityRole="link">
            <Text style={styles.viewAllText}>View All</Text>
            <Icon name="chevronRight" size={11} color={BLUE} />
          </Pressable>
        </View>
        <View style={styles.listStack}>
          {child.upcomingActivities.map((a) => (
            <Pressable
              key={a.id}
              style={styles.activityItem}
              onPress={() => openPage(a.href)}
              accessibilityRole="link">
              <View style={styles.activityDateBadge}>
                <Text style={styles.activityDow}>{a.dow}</Text>
                <Text style={styles.activityDate}>{a.date}</Text>
              </View>
              <View style={[styles.activityDot, { backgroundColor: a.dotColor }]} />
              <View style={styles.flex}>
                <Text style={styles.activityTitle} numberOfLines={2}>
                  {a.title}
                </Text>
                <Text style={styles.activityTime}>{a.time}</Text>
              </View>
              <View style={[styles.activityRightIcon, { backgroundColor: a.rightBg }]}>
                <Icon name={a.rightIcon} size={13} color={a.rightColor} />
              </View>
            </Pressable>
          ))}
        </View>
      </Card>

      {/* Right: Recent Work */}
      <Card style={styles.halfCard}>
        <View style={styles.cardHeaderRow}>
          <View style={[styles.headerIconTile, { backgroundColor: Maple.blueSoft }]}>
            <Icon name="clipboard" size={15} color={Maple.blue} />
          </View>
          <View style={styles.flex}>
            <Text style={styles.cardHeaderTitle}>Recent Work</Text>
            <Text style={styles.cardHeaderSub}>Detailed status, submissions and feedback.</Text>
          </View>
          <Pressable style={styles.viewAllLink} onPress={() => openPage('/learn/assignments')} accessibilityRole="link">
            <Text style={styles.viewAllText}>View All</Text>
            <Icon name="chevronRight" size={11} color={BLUE} />
          </Pressable>
        </View>
        <View style={styles.listStack}>
          {child.recentWork.map((w) => {
            const graded = w.status === 'Graded';
            return (
              <Pressable
                key={w.id}
                style={styles.workItem}
                onPress={() => openPage(w.href)}
                accessibilityRole="link">
                <View style={[styles.workIconBox, { backgroundColor: w.iconBg }]}>
                  <Icon name="clipboard" size={14} color={w.iconColor} />
                </View>
                <View style={styles.flex}>
                  <Text style={styles.activityTitle} numberOfLines={3}>
                    {w.title}
                  </Text>
                  <Text style={styles.activityTime}>{w.subject}</Text>
                </View>
                <View style={[styles.statusBadge, graded ? styles.statusGraded : styles.statusSubmitted]}>
                  <Text style={[styles.statusBadgeText, graded ? styles.statusGradedText : styles.statusSubmittedText]}>{w.status}</Text>
                </View>
                <Text style={styles.workScore} numberOfLines={1}>{w.score}</Text>
                <Icon name="chevronRight" size={12} color={BODY} />
              </Pressable>
            );
          })}
        </View>
      </Card>
    </View>
  );
}

/** Bottom "This Week's Achievements" 4-tile card. */
function ParentAchievementsCard({ child }: { child: ParentChildProfile }) {
  const styles = useParentSheet();
  const openPage = useOpenPage();
  return (
    <Card>
      <View style={styles.cardHeaderRow}>
        <View style={[styles.headerIconTile, { backgroundColor: Maple.successSoft }]}>
          <Icon name="trophy" size={15} color={GREEN} />
        </View>
        <View style={styles.flex}>
          <Text style={styles.cardHeaderTitle}>{"This Week's Achievements"}</Text>
          <Text style={styles.cardHeaderSub}>{`Celebrate ${child.firstName}'s progress!`}</Text>
        </View>
        <Pressable style={styles.viewAllLink} onPress={() => openPage('/learn/passport')} accessibilityRole="link">
          <Text style={styles.viewAllText}>View All</Text>
          <Icon name="chevronRight" size={11} color={BLUE} />
        </Pressable>
      </View>
      <View style={styles.achievementsGrid}>
        {child.achievements.map((a) => (
          <View key={a.id} style={styles.achievementTile}>
            <View style={[styles.achievementIconBox, { backgroundColor: a.bg }]}>
              <Icon name={a.icon} size={17} color={a.color} />
            </View>
            <View style={styles.flex}>
              <Text style={styles.achievementTitle}>{a.title.replace(/\n/g, ' ')}</Text>
              {a.sub ? <Text style={styles.achievementSub}>{a.sub}</Text> : null}
            </View>
          </View>
        ))}
      </View>
    </Card>
  );
}

/** Right column rail for the Parent Dashboard: Home Learning Tips, Continue Reading, Completed, Quick Links. */
function ParentRightRail({ p, child }: { p: ParentHomeData; child: ParentChildProfile }) {
  const styles = useParentSheet();
  const openPage = useOpenPage();
  const [moreTips, setMoreTips] = useState(false);
  const cr = child.continueReading;
  const extraTips = [
    `Review ${child.firstName}'s graded feedback together before the next class.`,
    'Keep a quiet, distraction-free study corner for 25 minutes each afternoon.',
  ];
  const visibleTips = moreTips ? [...child.homeTips.items, ...extraTips] : child.homeTips.items;
  return (
    <View style={styles.rightCol}>
      {/* Home Learning Tips (left out while the child has none) */}
      {child.homeTips.items.length === 0 ? null : (
      <Card style={styles.tipsCard}>
        <View style={styles.cardHeaderRow}>
          <View style={[styles.headerIconTile, { backgroundColor: Maple.warningSoft }]}>
            <Icon name="sparkle" size={16} color={Maple.warning} />
          </View>
          <View style={styles.flex}>
            <Text style={styles.cardHeaderTitle}>Home Learning Tips</Text>
            <Text style={styles.cardHeaderSub}>{child.homeTips.subtitle}</Text>
          </View>
        </View>
        <View style={styles.tipsList}>
          {visibleTips.map((tip) => (
            <View key={tip} style={styles.tipItem}>
              <View style={styles.tipCheckCircle}>
                <Icon name="check" size={9} color={Maple.surface} />
              </View>
              <Text style={styles.tipText}>{tip}</Text>
            </View>
          ))}
        </View>
        <Pressable
          style={styles.moreTipsBtn}
          onPress={() => setMoreTips((v) => !v)}
          accessibilityRole="button"
          accessibilityLabel={moreTips ? 'Show Fewer Tips' : 'View More Tips'}>
          <Icon name="book" size={13} color={BLUE} />
          <Text style={styles.moreTipsText}>{moreTips ? 'Show Fewer Tips' : 'View More Tips'}</Text>
        </Pressable>
      </Card>
      )}

      {/* Continue Reading (left out while the child is reading nothing) */}
      {!cr.title ? null : (
      <Card>
        <View style={styles.cardHeaderRow}>
          <Icon name="book" size={15} color={BLUE} />
          <Text style={styles.cardHeaderTitle}>Continue Reading</Text>
          <View style={styles.flex} />
          <Pressable style={styles.viewAllLink} onPress={() => openPage('/learn/library')} accessibilityRole="link">
            <Text style={styles.viewAllText}>See All</Text>
            <Icon name="chevronRight" size={11} color={BLUE} />
          </Pressable>
        </View>
        <Pressable
          style={styles.readingRow}
          onPress={() => openPage('/learn/library')}
          accessibilityRole="link">
          <Image decorative source={cr.thumb} style={styles.readingThumb} contentFit="cover" />
          <View style={styles.flex}>
            <Text style={styles.readingTitle} numberOfLines={2}>
              {cr.title}
            </Text>
            <Text style={styles.readingMeta}>{cr.meta}</Text>
            <View style={styles.readingBarRow}>
              <View style={styles.flex}>
                <Bar value={cr.progress} color={BLUE} track={Maple.border} height={6} />
              </View>
              <Text style={styles.readingPct}>{cr.percentLabel}</Text>
            </View>
          </View>
          <View style={styles.readingPlayBtn}>
            <Icon name="playFill" size={10} color={BLUE} />
          </View>
        </Pressable>
      </Card>
      )}

      {/* Completed (left out while the child has finished no book) */}
      {child.completedReading.length === 0 ? null : (
      <Card>
        <View style={styles.cardHeaderRow}>
          <View style={styles.completedHeaderDot}>
            <Icon name="check" size={10} color={Maple.surface} />
          </View>
          <Text style={styles.cardHeaderTitle}>Completed</Text>
          <View style={styles.flex} />
          <Pressable style={styles.viewAllLink} onPress={() => openPage('/learn/library')} accessibilityRole="link">
            <Text style={styles.viewAllText}>See All</Text>
            <Icon name="chevronRight" size={11} color={BLUE} />
          </Pressable>
        </View>
        <View style={styles.completedList}>
          {child.completedReading.map((b) => (
            <Pressable
              key={b.id}
              style={styles.completedRow}
              onPress={() => openPage('/learn/library')}
              accessibilityRole="link">
              <Image decorative source={b.thumb} style={styles.completedThumb} contentFit="cover" />
              <View style={styles.flex}>
                <Text style={styles.readingTitle} numberOfLines={2}>
                  {b.title}
                </Text>
                <Text style={styles.readingMeta} numberOfLines={2}>
                  {b.meta}
                </Text>
              </View>
              <View style={styles.completedGreenCheck}>
                <Icon name="check" size={10} color={Maple.surface} />
              </View>
            </Pressable>
          ))}
        </View>
      </Card>
      )}

      {/* Quick Links */}
      <Card>
        <View style={styles.cardHeaderRow}>
          <Icon name="bolt" size={15} color={Maple.warning} />
          <Text style={styles.cardHeaderTitle}>Quick Links</Text>
        </View>
        <View style={styles.quickGrid}>
          {p.quickLinks.map((q) => (
            <Pressable
              key={q.id}
              style={styles.quickTile}
              onPress={() => openPage(q.href)}
              accessibilityRole="link"
              accessibilityLabel={q.label.replace('\n', ' ')}>
              <View style={[styles.quickIconCircle, { backgroundColor: q.bg }]}>
                <Icon name={q.icon} size={16} color={q.color} />
              </View>
              <Text style={styles.quickTileLabel}>{q.label}</Text>
            </Pressable>
          ))}
        </View>
      </Card>
    </View>
  );
}

/** Desktop Parent Dashboard (`ParentHomeDesk`) matching Image 2. */
export function ParentHomeDesk({ p, live }: { p: ParentHomeData; live?: ParentHomeLive }) {
  const styles = useParentSheet();
  const [localChildren, setLocalChildren] = useState<readonly ParentChildProfile[]>(p.childrenProfiles);
  const [selectedId, setSelectedId] = useState<string>(p.childrenProfiles[0]?.id ?? '');
  const [showAddModal, setShowAddModal] = useState(false);

  const childrenList = live ? p.childrenProfiles : localChildren;
  const activeChild = childrenList.find((c) => c.id === selectedId) ?? childrenList[0];
  const schools = distinctChildSchools(childrenList);
  const alreadyLinked = childrenList.some((c) => c.id === p.claimableChild.id);

  const choose = (id: string) => {
    setSelectedId(id);
    live?.onChooseChild(id);
  };

  const handleLinkChild = (claimed: ParentChildProfile, token?: string) => {
    if (live) {
      if (!alreadyLinked) {
        live.onClaimChild(token || claimed.claimToken || claimed.id);
      }
      setSelectedId(claimed.id);
      setShowAddModal(false);
      return;
    }
    if (!localChildren.some((c) => c.id === claimed.id)) {
      setLocalChildren((prev) => [...prev, claimed]);
    }
    setSelectedId(claimed.id);
    setShowAddModal(false);
  };

  return (
    <OpenPage.Provider value={openForChild(live, activeChild)}>
    <View style={styles.canvas}>
      <ParentSidebar p={p} />
      <ParentHeader p={p} child={activeChild} />
      <View style={styles.body}>
        <View style={styles.centerCol}>
          <ParentHeroBanner
            p={p}
            childrenList={childrenList}
            selectedId={selectedId}
            onSelect={choose}
            onOpenAddModal={() => setShowAddModal((v) => !v)}
          />
          {showAddModal ? (
            <AddChildClaimModal
              claimable={p.claimableChild}
              alreadyLinked={alreadyLinked}
              schools={schools}
              onClose={() => setShowAddModal(false)}
              onLinkChild={handleLinkChild}
            />
          ) : null}
          <StudentProfileOverviewCard child={activeChild} />
          <ParentTeacherVoiceCard child={activeChild} />
          <ActivitiesAndRecentRow child={activeChild} />
          <ParentAchievementsCard child={activeChild} />
        </View>
        <ParentRightRail p={p} child={activeChild} />
      </View>
    </View>
    </OpenPage.Provider>
  );
}

/** Mobile Parent Dashboard (`ParentHomePhone`) with full multi-child switching and cross-school QR/login claiming. */
export function ParentHomePhone({ p, live }: { p: ParentHomeData; live?: ParentHomeLive }) {
  const styles = useParentSheet();
  const [localChildren, setLocalChildren] = useState<readonly ParentChildProfile[]>(p.childrenProfiles);
  const [selectedId, setSelectedId] = useState<string>(p.childrenProfiles[0]?.id ?? '');
  const [showAddModal, setShowAddModal] = useState(false);

  const childrenList = live ? p.childrenProfiles : localChildren;
  const activeChild = childrenList.find((c) => c.id === selectedId) ?? childrenList[0];
  const schools = distinctChildSchools(childrenList);
  const alreadyLinked = childrenList.some((c) => c.id === p.claimableChild.id);

  const choose = (id: string) => {
    setSelectedId(id);
    live?.onChooseChild(id);
  };

  const handleLinkChild = (claimed: ParentChildProfile, token?: string) => {
    if (live) {
      if (!alreadyLinked) {
        live.onClaimChild(token || claimed.claimToken || claimed.id);
      }
      setSelectedId(claimed.id);
      setShowAddModal(false);
      return;
    }
    if (!localChildren.some((c) => c.id === claimed.id)) {
      setLocalChildren((prev) => [...prev, claimed]);
    }
    setSelectedId(claimed.id);
    setShowAddModal(false);
  };

  return (
    <OpenPage.Provider value={openForChild(live, activeChild)}>
    <ParentSheetContext.Provider value={phoneStyles}>
      <View style={styles.phoneRoot}>
        <ScrollView automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" contentContainerStyle={styles.phoneScroll}>
          <ParentHeroBanner
            p={p}
            childrenList={childrenList}
            selectedId={selectedId}
            onSelect={choose}
            onOpenAddModal={() => setShowAddModal((v) => !v)}
          />
          {showAddModal ? (
            <AddChildClaimModal
              claimable={p.claimableChild}
              alreadyLinked={alreadyLinked}
              schools={schools}
              onClose={() => setShowAddModal(false)}
              onLinkChild={handleLinkChild}
            />
          ) : null}
          <StudentProfileOverviewCard child={activeChild} phone />
          <ParentTeacherVoiceCard child={activeChild} />
          <ActivitiesAndRecentRow child={activeChild} />
          <ParentAchievementsCard child={activeChild} />
          <ParentRightRail p={p} child={activeChild} />
        </ScrollView>
      </View>
    </ParentSheetContext.Provider>
    </OpenPage.Provider>
  );
}

const extraStyles = StyleSheet.create({
  heroInitial: { alignItems: 'center', justifyContent: 'center' },
  modalBackdrop: { flex: 1, backgroundColor: Overlay.blackA45, alignItems: 'center', justifyContent: 'center', padding: 20 },
  modalCard: { width: '100%', maxWidth: 320, borderRadius: 16, backgroundColor: Maple.surface, padding: 18, gap: 10, borderWidth: 1, borderColor: Maple.border },
  modalTitle: { fontSize: 17, fontWeight: '800', color: INK },
  weekOpt: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14, paddingVertical: 11, borderRadius: 10, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface },
  weekOptOn: { borderColor: BLUE, backgroundColor: Maple.blueSoft },
  weekOptText: { fontSize: 14.5, fontWeight: '600', color: INK },
  weekOptTextOn: { color: BLUE },
});
