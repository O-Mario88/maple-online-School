/**
 * Apply to Teach on Maple (/teachers/apply, Dec 2026 references 28–32). A signed-out visitor is asked to
 * create a teacher account or sign in, so the application is kept on their account as they go. A teacher
 * fills five steps; each move between steps saves the answers as a draft, and the review step submits them
 * once both confirmations are ticked. A submitted or approved application is shown read-only; a declined
 * one shows Maple's reason and can be changed and sent again.
 */
import { router } from 'expo-router';
import { type ComponentRef, type ReactNode, type RefObject, useMemo, useRef } from 'react';
import { type ScrollView, StyleSheet, Text, View } from 'react-native';
import { useWindowDimensions } from '@/lib/window-size';
import { SafeAreaView } from 'react-native-safe-area-context';

import { PageScroll } from '@/components/shell/PageScroll';
import { Button, Loading } from '@/components/ui';
import { Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { LightOnly } from '@/hooks/use-theme';
import { useAuth } from '@/lib/auth/auth-context';
import { mockData } from '@/lib/mock';

import type { Gutter } from '../../about/AboutHero';
import { HomeNav, navInsets } from '../../HomeNav';
import { CARD_SHADOW, PUBLIC_WIDE } from '../../palette';
import { BUILT_IN_TEACHERS, type TeachersPage } from '../teachers';
import { useSiteTeachers } from '../teachers-api';
import { canEdit } from './application';
import { useTeacherApplication } from './application-api';
import { ApplyForm } from './ApplyForm';
import { ApplyHero, HelpCard } from './ApplyFrame';
import { IconTile, OutlineButton } from './FormParts';

const SIDE_WIDTH = 340;
const OVERLAP_WIDE = Space.huge * 2;
const OVERLAP_PHONE = Space.huge;

export type Scroller = ComponentRef<typeof ScrollView>;

function Notice({ icon, title, body, children }: { icon: Parameters<typeof IconTile>[0]['icon']; title: string; body: string; children?: ReactNode }) {
  return (
    <View style={s.notice}>
      <IconTile icon={icon} size={Space.huge + Space.xs} />
      <Text style={s.noticeTitle} accessibilityRole="header">
        {title}
      </Text>
      <Text style={s.noticeBody}>{body}</Text>
      {children ? <View style={s.actions}>{children}</View> : null}
    </View>
  );
}

function SignedOut() {
  return (
    <Notice
      icon="userPlus"
      title="Create your teacher account to apply"
      body="Your application is kept on your Maple account as you go, so you can finish it later. Create a teacher account, or sign in if you already have one.">
      <Button label="Create a teacher account" icon="userPlus" onPress={() => router.push('/sign-up?role=teacher')} />
      <OutlineButton label="Sign in to apply" icon="arrowRight" onPress={() => router.push('/sign-in')} />
    </Notice>
  );
}

interface BodyProps {
  page: TeachersPage;
  wide: boolean;
  scroller: RefObject<Scroller | null>;
}

/** What a signed-in visitor sees: their application, or why they can't apply. */
function Signed({ page, wide, scroller }: BodyProps) {
  const state = useTeacherApplication(true);
  if (state.status === 'loading') return <Loading label="Loading your application" />;
  if (state.status === 'failed') {
    return (
      <Notice icon="alert" title="Your application didn't load" body="Check your connection and try again.">
        <Button label="Try again" icon="restart" onPress={state.retry} />
      </Notice>
    );
  }
  if (state.status === 'not_teacher') {
    return <Notice icon="cap" title="Apply with a teacher account" body="Only a teacher account can apply to teach on Maple. Sign up for a teacher account with another email address to apply." />;
  }
  return <ApplyForm key="form" application={state.application} page={page} wide={wide} scroller={scroller} editable={canEdit(state.application.status)} />;
}

function Body({ page, wide, scroller }: BodyProps) {
  const { status } = useAuth();
  if (status === 'restoring') return <Loading label="Loading your application" />;
  if (status === 'signedOut') return <SignedOut />;
  return <Signed page={page} wide={wide} scroller={scroller} />;
}

/** The For Teachers page's content (its photo, reasons and a teacher's words) from the sample or Maple. */
function useTeachersPage(): TeachersPage {
  const sample = useMemo(() => mockData()?.publicPages.teachersPage, []);
  const stored = useSiteTeachers();
  return sample ?? stored ?? BUILT_IN_TEACHERS;
}

export function ApplyScreen() {
  const page = useTeachersPage();
  const { width } = useWindowDimensions();
  const wide = width >= PUBLIC_WIDE;
  const gutter: Gutter = navInsets(width);
  const scroller = useRef<Scroller>(null);
  const { status } = useAuth();
  return (
    <LightOnly>
      <SafeAreaView style={s.safe} edges={['top', 'left', 'right']}>
        <HomeNav active="For Teachers" />
        <PageScroll ref={scroller} style={s.scroll} contentContainerStyle={s.content}>
          <ApplyHero photo={page.photo} wide={wide} gutter={gutter} />
          <View style={[s.body, { marginTop: -(wide ? OVERLAP_WIDE : OVERLAP_PHONE), paddingLeft: gutter.left, paddingRight: gutter.right }]}>
            {status === 'signedIn' ? (
              <Body page={page} wide={wide} scroller={scroller} />
            ) : (
              <View style={[s.row, !wide && s.column]}>
                <View style={s.main}>
                  <Body page={page} wide={wide} scroller={scroller} />
                </View>
                <View style={wide ? s.side : null}>
                  <HelpCard />
                </View>
              </View>
            )}
          </View>
        </PageScroll>
      </SafeAreaView>
    </LightOnly>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Maple.surface },
  scroll: { backgroundColor: Maple.canvas },
  content: { paddingBottom: Space.xxxl },
  body: { gap: Space.xl },
  row: { flexDirection: 'row', gap: Space.xl, alignItems: 'flex-start' },
  column: { flexDirection: 'column-reverse', alignItems: 'stretch' },
  main: { flex: 1, minWidth: 0 },
  side: { width: SIDE_WIDTH },
  notice: { gap: Space.sm, padding: Space.xxl, borderRadius: Radii.panel, backgroundColor: Maple.surface, ...CARD_SHADOW },
  noticeTitle: { ...TypeScale.pageTitle, color: Maple.navy },
  noticeBody: { ...TypeScale.body, color: Maple.body },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.sm, marginTop: Space.xs },
});
