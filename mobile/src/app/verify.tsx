import { useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';

import { Banner, Button, Card, Chip, ChipRow, EmptyState, Field, KeyValue, Loading, Screen } from '@/components/ui';
import { PreviewScreen, PublicFrame } from '@/features/preview/PreviewScreen';
import { certificateCode, isReportCard, useCertificate, useReportCardCheck } from '@/features/public/verify/verify-api';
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
  /** A year-end certificate of completion lists the year's subjects and grades; any other, the skills it shows. */
  year?: boolean;
}

/** The signature check when Maple's signature holds. */
const SIGNED = 'Ed25519 · valid';

interface Verdict {
  tone: 'good' | 'danger';
  title: string;
  body: string;
}

/** A certificate as the check shows it: the verdict, what it was awarded for and to whom, and its skills. */
function CertificateView({ c, verdict }: { c: Shown; verdict: Verdict }) {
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
        <Card title={c.year ? 'Subjects and grades' : 'Skills shown'} icon="check">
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

/** A school report card's Learning Passport check: genuine as signed, replaced by a corrected edition, changed since, or no such card. */
function ReportCardResult({ code }: { code: string }) {
  const found = useReportCardCheck(code);
  if (found.status === 'idle') return null;
  if (found.status === 'loading') return <Loading label="Checking the report card" />;
  if (found.status === 'missing') return <EmptyState icon="alert" title="No Maple report card has that ID" body="Check the ID against the report card, letter by letter." />;
  if (found.status === 'failed')
    return <EmptyState icon="alert" title="The check didn’t go through" body="Check your connection and try again." action={<Button label="Try again" variant="secondary" onPress={found.retry} />} />;
  const c = found.check;
  if (!c.valid) {
    return <Banner tone="danger" title="This report card has been changed" body="It no longer matches the card the school signed into the Maple Learning Passport. Ask the school for the card as issued." />;
  }
  return (
    <>
      {c.replaced ? (
        <Banner tone="danger" title="This report card was replaced" body={`The school signed this card, then published a corrected edition on ${printed(c.replaced)}. Ask for the new card: this one is no longer in force.`} />
      ) : (
        <Banner tone="good" title="This report card is genuine" body="It matches the card the school signed into the Maple Learning Passport." />
      )}
      <Card title={`${c.term ?? ''} report card`} subtitle={c.school} icon="clipboard">
        <KeyValue
          items={[
            { label: 'Learner', value: c.learner ?? '' },
            { label: 'Admission No.', value: c.admission || '—' },
            { label: 'Class', value: c.class ?? '' },
            { label: 'Average', value: `${c.average ?? 0}% · ${c.grade ?? ''}` },
            { label: 'Position in class', value: c.position ? `${c.position} of ${c.size}` : '—' },
            { label: 'Issued', value: c.issued ? printed(c.issued) : '' },
            { label: 'Verification ID', value: c.verification },
          ]}
        />
      </Card>
      {c.subjects?.length ? (
        <Card title="Subjects" icon="book">
          <KeyValue items={c.subjects.map((x) => ({ label: x.name, value: `${x.mark} · ${x.grade}` }))} />
        </Card>
      ) : null}
    </>
  );
}

/** The answer for the ID asked about: the certificate or report card, or that Maple has none with that ID. */
function Result({ code }: { code: string | null }) {
  if (code && isReportCard(code)) return <ReportCardResult code={code} />;
  return <CertificateResult code={code} />;
}

function CertificateResult({ code }: { code: string | null }) {
  const found = useCertificate(code);
  if (found.status === 'idle') return null;
  if (found.status === 'loading') return <Loading label="Checking the certificate" />;
  if (found.status === 'missing') return <EmptyState icon="alert" title="No Maple certificate has that ID" body="Check the ID against the certificate, letter by letter." />;
  if (found.status === 'failed')
    return <EmptyState icon="alert" title="The check didn’t go through" body="Check your connection and try again." action={<Button label="Try again" variant="secondary" onPress={found.retry} />} />;
  const c = found.certificate;
  const signature = `Signature check: ${c.signature}`;
  let verdict: Verdict = { tone: 'good', title: 'This certificate is genuine', body: signature };
  if (c.status === 'withdrawn') verdict = { tone: 'danger', title: 'This certificate was withdrawn', body: 'Maple awarded it, then withdrew it. It no longer shows these skills.' };
  else if (c.signature !== SIGNED) verdict = { tone: 'danger', title: 'This certificate can’t be confirmed', body: signature };
  return <CertificateView c={{ id: c.code, holder: c.holder, title: c.title, issuer: c.issuer, issued: printed(c.issued_on), competencies: c.competencies, year: c.kind === 'year' }} verdict={verdict} />;
}

/**
 * A real build: the approved page for the ID the certificate's QR opens (/verify?id=…), checked on the API with
 * Maple's signature. Without an ID in the address it asks for one, and then shows the same page.
 */
function CertificateCheck() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const fromQr = typeof id === 'string' && id.trim() ? certificateCode(id) : null;
  const [typed, setTyped] = useState('');
  const [asked, setAsked] = useState<string | null>(null);
  const ask = () => setAsked(typed.trim() ? certificateCode(typed) : null);
  const code = fromQr ?? asked;
  return (
    <PublicFrame>
      <Screen title={TITLE} subtitle={SUBTITLE} width="wide">
        {fromQr ? null : (
          <>
            <Field label="Certificate ID" placeholder="CERT-7F3K-21" value={typed} onChangeText={setTyped} onSubmitEditing={ask} autoCapitalize="characters" autoCorrect={false} returnKeyType="search" />
            <Button label="Check certificate" icon="check" onPress={ask} />
          </>
        )}
        <Result code={code} />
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
