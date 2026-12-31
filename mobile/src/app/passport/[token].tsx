import { useQuery } from '@tanstack/react-query';
import { useLocalSearchParams } from 'expo-router';
import Head from 'expo-router/head';

import { Button, EmptyState, Loading, Screen } from '@/components/ui';
import { PassportBody, type PassportData, passportFrom } from '@/features/learner/passport/PassportBody';
import { PublicFrame } from '@/features/preview/PreviewScreen';
import { api } from '@/lib/api/client';
import { mockData } from '@/lib/mock';

type Read = { passport: PassportData } | { closed: 'invalid' | 'expired' };

const CLOSED = {
  invalid: { title: 'This link isn’t valid', body: 'Open the link exactly as it was sent to you.' },
  expired: { title: 'This link has stopped working', body: 'Links to a Learning Passport last 30 days. Ask the learner for a new one.' },
} as const;

const NOT_FOUND = 404;
const GONE = 410;

async function read(token: string): Promise<Read> {
  const sample = mockData();
  if (sample) return { passport: sample.learner.passport };
  const { data, response } = await api.GET('/api/v1/passports/{token}/', { params: { path: { token } } });
  if (response.status === NOT_FOUND) return { closed: 'invalid' };
  if (response.status === GONE) return { closed: 'expired' };
  if (!data) throw new Error('Could not open the passport.');
  return { passport: passportFrom(data) };
}

/** A Learning Passport opened from the link or QR code its learner shared, without signing in. */
export default function SharedPassportScreen() {
  const { token = '' } = useLocalSearchParams<{ token: string }>();
  // A private link: read fresh, never from what another visit left.
  const query = useQuery({ queryKey: ['shared-passport', token], queryFn: () => read(token), gcTime: 0, retry: 1 });
  const got = query.data;
  const closed = got && 'closed' in got ? CLOSED[got.closed] : null;
  return (
    <PublicFrame>
      <Head>
        <title>Learning Passport | Maple</title>
        <meta name="robots" content="noindex, nofollow" />
      </Head>
      <Screen title="Learning Passport" subtitle="Shared by the learner: verified by schools, plus what they learned on their own" width="wide">
        {query.isPending ? <Loading label="Opening the passport" /> : null}
        {query.isError ? <EmptyState icon="alert" title="The passport didn’t open" body="Check your connection and try again." action={<Button label="Try again" variant="secondary" onPress={() => void query.refetch()} />} /> : null}
        {closed ? <EmptyState icon="lock" title={closed.title} body={closed.body} /> : null}
        {got && 'passport' in got ? <PassportBody p={got.passport} /> : null}
      </Screen>
    </PublicFrame>
  );
}
