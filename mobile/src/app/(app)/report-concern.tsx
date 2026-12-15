import { usePathname } from 'expo-router';
import { useMemo, useState } from 'react';

import { Banner, Button, Card, Chip, ChipRow, ErrorText, Field, Loading, Screen, ToggleRow } from '@/components/ui';
import { PreviewScreen } from '@/features/preview/PreviewScreen';
import { useSharedConcerns, useSubmitSharedConcern } from '@/features/shared/shared-pages-api';
import { mockData } from '@/lib/mock';
import { toast } from '@/lib/toast';

function LiveReportConcern() {
  const pathname = usePathname();
  const query = useSharedConcerns();
  const submit = useSubmitSharedConcern();
  const [kind, setKind] = useState<string | null>(null);
  const [description, setDescription] = useState('');
  const [attachScreen, setAttachScreen] = useState(true);
  const [sent, setSent] = useState(false);

  const c = query.data;
  return (
    <Screen back title="Report a concern" subtitle="Tell us what happened. You can stay anonymous to other users." width="narrow">
      {query.isPending && !c ? <Loading label="Loading safeguarding form" /> : null}
      {query.isError ? <ErrorText message={query.error.message} /> : null}
      {sent ? (
        <Banner tone="good" title="Thank you. We've got it." body={c?.promise ?? 'Our Trust & Safety team will review your report promptly.'} />
      ) : c ? (
        <>
          <Card title="What is it about?" icon="flag">
            <ChipRow>
              {c.kinds.map((k) => (
                <Chip key={k} label={k} selected={kind === k} onPress={() => setKind(k)} />
              ))}
            </ChipRow>
            <Field
              label="What happened?"
              multiline
              placeholder="Who, where in Maple, and when"
              value={description}
              onChangeText={setDescription}
            />
            <ToggleRow label="Attach the screen I was on" initial={attachScreen} onChange={setAttachScreen} />
          </Card>
          <Banner tone="info" title="In danger right now?" body={c.helpline} />
          <Button
            label={submit.isPending ? 'Sending…' : 'Send report'}
            icon="check"
            disabled={kind === null || submit.isPending}
            onPress={() => {
              if (!kind) return;
              submit.mutate(
                {
                  kind,
                  description: description.trim(),
                  attach_screen: attachScreen,
                  screen_path: pathname,
                },
                {
                  onSuccess: () => {
                    setSent(true);
                    toast('Report sent to Maple Trust & Safety.');
                  },
                  onError: (err) => toast(err.message),
                },
              );
            }}
          />
        </>
      ) : null}
    </Screen>
  );
}

/** Inventory 16: anyone can report a safety, content or payment concern from any screen. */
export default function ReportConcernScreen() {
  const [kind, setKind] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const mock = useMemo(() => mockData(), []);
  if (!mock) return <LiveReportConcern />;
  return (
    <PreviewScreen back title="Report a concern" subtitle="Tell us what happened. You can stay anonymous to other users." width="narrow">
      {(m) => {
        const c = m.shared.concern;
        if (sent) {
          return <Banner tone="good" title="Thank you. We've got it." body={c.promise} />;
        }
        return (
          <>
            <Card title="What is it about?" icon="flag">
              <ChipRow>
                {c.kinds.map((k) => (
                  <Chip key={k} label={k} selected={kind === k} onPress={() => setKind(k)} />
                ))}
              </ChipRow>
              <Field label="What happened?" multiline placeholder="Who, where in Maple, and when" />
              <ToggleRow label="Attach the screen I was on" initial />
            </Card>
            <Banner tone="info" title="In danger right now?" body="Call the Uganda child helpline on 116 (free)." />
            <Button label="Send report" icon="check" disabled={kind === null} onPress={() => setSent(true)} />
          </>
        );
      }}
    </PreviewScreen>
  );
}
