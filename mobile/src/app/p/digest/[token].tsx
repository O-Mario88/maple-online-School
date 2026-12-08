import { useLocalSearchParams } from 'expo-router';
import Head from 'expo-router/head';
import { type ReactNode, useMemo, useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button, EmptyState, Loading } from '@/components/ui';
import { AttendanceCard, CompetenciesCard, FeesCard, HighlightsCard, SubjectsCard, SupportBar, VoiceNoteCard } from '@/features/public/digest/DigestCards';
import { DigestHeader, DigestHero } from '@/features/public/digest/DigestHero';
import { PUBLIC_WIDE } from '@/features/public/palette';
import { LightOnly } from '@/hooks/use-theme';
import { useDigest } from '@/features/public/digest/digest-api';
import { digestFromApi, digestFromSample, type DigestView } from '@/features/public/digest/digest-data';
import { API_URL } from '@/lib/api/client';
import { readDigestToken } from '@/lib/digest-link';
import type { MockData } from '@/mock';
import { mockData } from '@/lib/mock';
import { Maple } from '@/constants/maple';
import { PageScroll } from '@/components/shell/PageScroll';

const MAX_WIDTH = 1180;
const PAGE_BACKGROUND = Maple.blueSelected;

function Private({ children }: { children: ReactNode }) {
  return (
    <LightOnly>
      {/* A private link: never indexed or previewed by search engines. */}
      <Head>
        <title>Weekly Learning Digest | Maple</title>
        <meta name="robots" content="noindex, nofollow" />
      </Head>
      <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
        {children}
      </SafeAreaView>
    </LightOnly>
  );
}

function Closed({ title, body, action }: { title: string; body: string; action?: ReactNode }) {
  return (
    <Private>
      <EmptyState icon="lock" title={title} body={body} action={action} />
    </Private>
  );
}

const EXPIRED = {
  title: 'This digest link has expired',
  body: "Links last two weeks to keep your child's information private. Sunday's message will have a new one, or sign in to see every week.",
};
const INVALID = { title: "This link isn't valid", body: 'Please open the link exactly as it arrived in WhatsApp or SMS.' };

/** The week in the digest's design: the sample's in a design build, the API's in a real one. */
function DigestWeekView({ d }: { d: DigestView }) {
  const { width } = useWindowDimensions();
  const wide = width >= PUBLIC_WIDE;
  // Without a voice note or class photos (a real build has neither yet), the subjects fill the middle column.
  const middleEmpty = !d.voice && d.highlights.length === 0;
  return (
    <Private>
      <PageScroll style={styles.flex} contentContainerStyle={styles.page}>
        <View style={styles.inner}>
          <DigestHeader validUntil={d.validUntil} wide={wide} />
          <DigestHero d={d} wide={wide} />
          {wide ? (
            <View style={styles.columns}>
              <View style={styles.column}>
                <AttendanceCard d={d} />
                <CompetenciesCard d={d} />
              </View>
              <View style={styles.column}>
                <VoiceNoteCard d={d} />
                <HighlightsCard d={d} />
                {middleEmpty ? <SubjectsCard d={d} /> : null}
              </View>
              <View style={styles.column}>
                {middleEmpty ? null : <SubjectsCard d={d} />}
                <FeesCard d={d} />
              </View>
            </View>
          ) : (
            <>
              <VoiceNoteCard d={d} />
              <AttendanceCard d={d} />
              <FeesCard d={d} />
              <SubjectsCard d={d} />
              <CompetenciesCard d={d} />
              <HighlightsCard d={d} />
            </>
          )}
          <SupportBar d={d} />
        </View>
      </PageScroll>
    </Private>
  );
}

/** A real build: the week the link names, from the API. */
function LiveDigest({ token }: { token: string | undefined }) {
  const digest = useDigest(token);
  if (digest.status === 'invalid') return <Closed {...INVALID} />;
  if (digest.status === 'expired') return <Closed {...EXPIRED} />;
  if (digest.status === 'failed')
    return <Closed title="The digest didn’t load" body="Check your connection and try again." action={<Button label="Try again" variant="secondary" onPress={digest.retry} />} />;
  if (digest.status === 'loading')
    return (
      <Private>
        <Loading label="Opening the digest" />
      </Private>
    );
  return <DigestWeekView d={digestFromApi(digest.week, API_URL)} />;
}

/** The design build: the sample week, behind the sample's signed link. */
function SampleDigest({ token, sample }: { token: string | undefined; sample: MockData['publicPages']['parentDigest'] }) {
  // The moment the link was opened, used for the expiry check.
  const [openedAt] = useState(() => Date.now());
  const link = useMemo(() => readDigestToken(token, openedAt), [token, openedAt]);
  if (!link.ok) return <Closed {...(link.reason === 'expired' ? EXPIRED : INVALID)} />;
  if (link.child !== sample.childSlug) return <Closed title="We couldn't find this digest" body="Please open the newest link from Maple." />;
  return <DigestWeekView d={digestFromSample(sample)} />;
}

/**
 * Inventory 11: the parent's Sunday digest, opened from WhatsApp or SMS with
 * no sign-in. The link is the key; the API checks it and how long it lasts.
 */
export default function ParentDigestScreen() {
  const { token } = useLocalSearchParams<{ token?: string }>();
  const mock = useMemo(() => mockData(), []);
  if (!mock) return <LiveDigest token={token} />;
  return <SampleDigest token={token} sample={mock.publicPages.parentDigest} />;
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: PAGE_BACKGROUND },
  flex: { flex: 1 },
  page: { paddingBottom: 32 },
  inner: { width: '100%', maxWidth: MAX_WIDTH, alignSelf: 'center', gap: 18, padding: 16 },
  columns: { flexDirection: 'row', alignItems: 'flex-start', gap: 18 },
  column: { flex: 1, gap: 18 },
});
