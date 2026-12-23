import { useState } from 'react';

import { Banner, Button, Card, Chip, ChipRow, Field, PageColumns, ToggleRow } from '@/components/ui';

/** The kinds of concern, what happens next and who to call: the sample's in a design build, the API's in a real one. */
export interface ConcernFacts {
  kinds: readonly string[];
  promise: string;
  helpline: string;
}

export interface ConcernReport {
  kind: string;
  description: string;
  attachScreen: boolean;
}

interface ReportConcernViewProps {
  c: ConcernFacts;
  /** Sends the report; resolves true once it is sent. */
  onSend: (report: ConcernReport) => Promise<boolean> | boolean;
  busy?: boolean;
}

/** Inventory 16, the approved design: anyone can report a safety, content or payment concern from any screen. */
export function ReportConcernView({ c, onSend, busy = false }: ReportConcernViewProps) {
  const [kind, setKind] = useState<string | null>(null);
  const [description, setDescription] = useState('');
  const [attachScreen, setAttachScreen] = useState(true);
  const [sent, setSent] = useState(false);
  if (sent) return <Banner tone="good" title="Thank you. We've got it." body={c.promise} />;
  const send = async () => {
    if (!kind) return;
    if (await onSend({ kind, description: description.trim(), attachScreen })) setSent(true);
  };
  // The Accounting page's two columns: the form on the left, the helpline and Send in the rail. On a phone they
  // stack as before.
  const rail = (
    <>
      <Banner tone="info" title="In danger right now?" body={c.helpline} />
      <Button label={busy ? 'Sending…' : 'Send report'} icon="check" disabled={kind === null || busy} onPress={send} />
    </>
  );
  return (
    <PageColumns rail={rail}>
      <Card title="What is it about?" icon="flag">
        <ChipRow>
          {c.kinds.map((k) => (
            <Chip key={k} label={k} selected={kind === k} onPress={() => setKind(k)} />
          ))}
        </ChipRow>
        <Field label="What happened?" multiline placeholder="Who, where in Maple, and when" value={description} onChangeText={setDescription} />
        <ToggleRow label="Attach the screen I was on" initial={attachScreen} onChange={setAttachScreen} />
      </Card>
    </PageColumns>
  );
}
