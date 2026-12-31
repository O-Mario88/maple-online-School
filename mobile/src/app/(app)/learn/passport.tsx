import { useMemo } from 'react';

import { ErrorText, Loading, Screen } from '@/components/ui';
import { PassportBody, passportFrom } from '@/features/learner/passport/PassportBody';
import { PassportActions } from '@/features/learner/passport/SharePassport';
import { useLearnerPassport } from '@/features/learner/records-api';
import { PreviewScreen } from '@/features/preview/PreviewScreen';
import { mockData } from '@/lib/mock';

const TITLE = 'Learning Passport';
const SUBTITLE = 'Your record for life: verified by schools, plus what you learned on your own';

function LivePassport() {
  const query = useLearnerPassport();
  const p = useMemo(() => (query.data ? passportFrom(query.data) : null), [query.data]);
  return (
    <Screen title={TITLE} subtitle={SUBTITLE} width="wide">
      {query.isPending && !p ? <Loading label="Loading learning passport" /> : null}
      {query.isError ? <ErrorText message={query.error.message} /> : null}
      {p ? <PassportBody p={p} actions={<PassportActions p={p} />} /> : null}
    </Screen>
  );
}

function DesignPassport() {
  return (
    <PreviewScreen title={TITLE} subtitle={SUBTITLE}>
      {(m) => <PassportBody p={m.learner.passport} actions={<PassportActions p={m.learner.passport} />} />}
    </PreviewScreen>
  );
}

/** Inventory 33: the lifetime learning passport, verified records apart from self-study. */
export default function PassportScreen() {
  const design = useMemo(() => mockData() !== null, []);
  return design ? <DesignPassport /> : <LivePassport />;
}
