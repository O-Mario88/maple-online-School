import { type Href, router } from 'expo-router';
import { useState } from 'react';

import { Banner, Body, Button, Card, ErrorText, Field, Row, Screen } from '@/components/ui';
import { typedCode, useApproveCode } from '@/features/auth/quick/quick-api';
import { DESIGN_DATA } from '@/lib/mock';
import { navFor, PORTAL_LABELS, tabBar } from '@/lib/navigation';
import { usePortal } from '@/lib/portal-context';

/** A signed-in phone signs a shared computer in: it types the code the computer shows (/qr-sign-in). */
function SignInAComputer() {
  const approve = useApproveCode();
  const [code, setCode] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const send = async () => {
    const shown = typedCode(code);
    if (!shown) return setProblem('The code is MPL- and four letters or numbers, as the computer shows it.');
    setProblem(null);
    const sent = await approve.submit(shown);
    if (sent.status === 'failed') setProblem(sent.error.message);
    if (sent.status === 'done') {
      setDone(true);
      setCode('');
    }
  };
  return (
    <Card title="Sign in on a computer" subtitle="On a shared computer, open Maple and choose “Sign in with your phone”" icon="qr">
      {done ? <Banner tone="good" title="The computer is signing in as you" body="Sign out on it when you finish, so the next person can’t use your account." /> : null}
      <Field label="Code on the computer" placeholder="MPL-XXXX" value={code} onChangeText={setCode} autoCapitalize="characters" autoCorrect={false} maxLength={9} />
      <ErrorText message={problem} />
      <Body muted>Only type a code shown on a computer in front of you: it signs that computer in as you.</Body>
      <Button label="Sign the computer in" icon="check" onPress={send} busy={approve.busy} />
    </Card>
  );
}

/** On phones: everything in the portal's menu that the tab bar can't fit. */
export default function MoreScreen() {
  const { portal } = usePortal();
  const all = navFor(portal, DESIGN_DATA);
  const { tabs } = tabBar(all);
  const rest = all.filter((i) => !tabs.includes(i));
  return (
    <Screen title="More" subtitle={`Everything in ${PORTAL_LABELS[portal]}`}>
      <Card>
        {rest.map((i) => (
          <Row key={i.key} icon={i.icon} title={i.label} onPress={() => router.navigate(i.href as Href)} />
        ))}
      </Card>
      {DESIGN_DATA ? null : <SignInAComputer />}
    </Screen>
  );
}
