import { usePathname } from 'expo-router';
import { useMemo } from 'react';

import { ErrorText, Loading, Screen } from '@/components/ui';
import { PreviewScreen } from '@/features/preview/PreviewScreen';
import { type ConcernReport, ReportConcernView } from '@/features/shared/pages/ReportConcernView';
import { useSharedConcerns, useSubmitSharedConcern } from '@/features/shared/shared-pages-api';
import { mockData } from '@/lib/mock';
import { toast } from '@/lib/toast';

const TITLE = 'Report a concern';
const SUBTITLE = 'Tell us what happened. You can stay anonymous to other users.';

/** A real build: the approved form on the API's kinds and helpline, sent to Maple Trust & Safety. */
function LiveReportConcern() {
  const pathname = usePathname();
  const query = useSharedConcerns();
  const submit = useSubmitSharedConcern();
  const c = query.data;
  const send = async ({ kind, description, attachScreen }: ConcernReport) => {
    try {
      await submit.mutateAsync({ kind, description, attach_screen: attachScreen, screen_path: pathname });
      toast('Report sent to Maple Trust & Safety.');
      return true;
    } catch (err) {
      toast(err instanceof Error ? err.message : 'The report didn’t send. Try again.');
      return false;
    }
  };
  return (
    <Screen back title={TITLE} subtitle={SUBTITLE} width="narrow">
      {query.isPending && !c ? <Loading label="Loading safeguarding form" /> : null}
      {query.isError ? <ErrorText message={query.error.message} /> : null}
      {c ? <ReportConcernView c={c} onSend={send} busy={submit.isPending} /> : null}
    </Screen>
  );
}

/** Inventory 16: anyone can report a safety, content or payment concern from any screen. */
export default function ReportConcernScreen() {
  const mock = useMemo(() => mockData(), []);
  if (!mock) return <LiveReportConcern />;
  return (
    <PreviewScreen back title={TITLE} subtitle={SUBTITLE} width="narrow">
      {(m) => <ReportConcernView c={m.shared.concern} onSend={() => true} />}
    </PreviewScreen>
  );
}
