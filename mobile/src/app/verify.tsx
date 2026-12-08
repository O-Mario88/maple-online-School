import { useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';

import { Banner, Button, Card, Chip, ChipRow, EmptyState, Field, KeyValue, Loading, Screen } from '@/components/ui';
import { PreviewScreen, PublicFrame } from '@/features/preview/PreviewScreen';
import { certificateCode, useCertificate } from '@/features/public/verify/verify-api';
import { mockData } from '@/lib/mock';

const TITLE = 'Check a certificate';
const SUBTITLE = 'Scan the QR on a Maple certificate, or enter its ID';

/** "2026-08-14" → "14 Aug 2026", as the certificate prints it. */
const printed = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

interface Shown {
  id: string;
  holder: string;
  title: string;
  issuer: string;
  issued: string;
  competencies: readonly string[];
}

/** A certificate as the check shows it: the verdict, what it was awarded for and to whom, and its skills. */
function CertificateView({ c, verdict }: { c: Shown; verdict: { tone: 'good' | 'danger'; title: string; body: string } }) {
  return (
    <>
      <Banner tone={verdict.tone} title={verdict.title} body={verdict.body} />
      <Card title={c.title} subtitle={c.issuer} icon="star">
        <KeyValue
          items={[
            { label: 'Awarded to', value: c.holder },
            { label: 'Issued', value: c.issued },
            { label: 'Certificate ID', value: c.id },
          ]}
        />
      </Card>
      {c.competencies.length ? (
        <Card title="Skills shown" icon="check">
          <ChipRow>
            {c.competencies.map((s) => (
              <Chip key={s} label={s} selected />
            ))}
          </ChipRow>
        </Card>
      ) : null}
    </>
  );
}

/** The answer for the ID asked about: the certificate, or that Maple has none with that ID. */
function Result({ code }: { code: string | null }) {
  const found = useCertificate(code);
  if (found.status === 'idle') return null;
  if (found.status === 'loading') return <Loading label="Checking the certificate" />;
  if (found.status === 'missing') return <EmptyState icon="alert" title="No Maple certificate has that ID" body="Check the ID against the certificate, letter by letter." />;
  if (found.status === 'failed')
    return <EmptyState icon="alert" title="The check didn’t go through" body="Check your connection and try again." action={<Button label="Try again" variant="secondary" onPress={found.retry} />} />;
  const c = found.certificate;
  const withdrawn = c.status === 'withdrawn';
  return (
    <CertificateView
      c={{ id: c.code, holder: c.holder, title: c.title, issuer: c.issuer, issued: printed(c.issued_on), competencies: c.competencies }}
      verdict={
        withdrawn
          ? { tone: 'danger', title: 'This certificate was withdrawn', body: 'Maple awarded it, then withdrew it. It no longer shows these skills.' }
          : { tone: 'good', title: 'This certificate is genuine', body: 'Checked against Maple’s records.' }
      }
    />
  );
}

/** A real build: check the ID typed in, or the one the certificate's QR opens (/verify?id=…). */
function CertificateCheck() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const fromQr = typeof id === 'string' && id.trim() ? certificateCode(id) : null;
  const [typed, setTyped] = useState(fromQr ?? '');
  const [asked, setAsked] = useState<string | null>(fromQr);
  const ask = () => setAsked(typed.trim() ? certificateCode(typed) : null);
  return (
    <PublicFrame>
      <Screen title={TITLE} subtitle={SUBTITLE} width="narrow">
        <Field label="Certificate ID" placeholder="CERT-7F3K-21" value={typed} onChangeText={setTyped} onSubmitEditing={ask} autoCapitalize="characters" autoCorrect={false} returnKeyType="search" />
        <Button label="Check certificate" icon="check" onPress={ask} />
        <Result code={asked} />
      </Screen>
    </PublicFrame>
  );
}

/** Inventory 13: anyone can check a Maple certificate is genuine. */
export default function VerifyScreen() {
  const mock = useMemo(() => mockData(), []);
  if (!mock) return <CertificateCheck />;
  return (
    <PreviewScreen publicNav title={TITLE} subtitle={SUBTITLE}>
      {(m) => {
        const c = m.publicPages.credential;
        return <CertificateView c={c} verdict={{ tone: 'good', title: 'This certificate is genuine', body: `Signature check: ${c.signature}` }} />;
      }}
    </PreviewScreen>
  );
}
