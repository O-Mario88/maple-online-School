import { type Href, router } from 'expo-router';
import { useState } from 'react';

import { Banner, Body, Button, Card, Chip, ChipRow, Field, Screen, ToggleRow } from '@/components/ui';
import { PreviewScreen } from '@/features/preview/PreviewScreen';
import { mockData } from '@/lib/mock';

function LiveReportConcern() {
  return (
    <Screen back title="Safeguarding & Support" subtitle="How to report a concern or get immediate help" width="narrow">
      <Banner tone="info" title="In danger right now?" body="Call the Uganda child helpline on 116 (free, 24 hours)." />
      <Card title="Report content on School Network" icon="flag">
        <Body muted>You can report any post directly from its menu on the School Network, which sends it straight to Maple’s moderation queue.</Body>
        <Button label="Open School Network" icon="globe" variant="secondary" onPress={() => router.push('/network' as Href)} />
      </Card>
      <Card title="Message your school" icon="chat">
        <Body muted>Parents and staff can message school leaders directly through Messages.</Body>
        <Button label="Open Messages" icon="chat" onPress={() => router.push('/messages' as Href)} />
      </Card>
    </Screen>
  );
}

/** Inventory 16: anyone can report a safety, content or payment concern from any screen. */
export default function ReportConcernScreen() {
  const [kind, setKind] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  if (!mockData()) return <LiveReportConcern />;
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
