/**
 * The teacher's application itself: the side panel, the five steps and the buttons under them. It holds
 * the answers while the teacher types; Save as Draft, every move between steps and Submit send them to
 * the API first, and a step stays open, saying why, when they can't be kept.
 */
import { router } from 'expo-router';
import { type RefObject, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/ui';
import { Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { pickUpload } from '@/lib/pick-file';

import { CARD_SHADOW } from '../../palette';
import type { TeachersPage } from '../teachers';
import { type Answers, type Application, type DocumentKind, STEPS, type StepKey, stepDone } from './application';
import { useRemoveDocument, useSaveAnswers, useSubmitApplication, useUploadDocument, useUploadPhoto } from './application-api';
import { Stepper, StepsPanel, WhyPanel } from './ApplyFrame';
import { IconTile, OutlineButton } from './FormParts';
import type { Scroller } from './ApplyScreen';
import type { Uploads } from './step-props';
import { StepPersonal } from './StepPersonal';
import { StepProfile } from './StepProfile';
import { StepQualifications } from './StepQualifications';
import { type Confirmations, StepReview } from './StepReview';
import { StepVerification } from './StepVerification';

const SIDE_WIDTH = 340;
const DOCUMENT_TYPES = '.pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png';
const PHOTO_TYPES = '.jpg,.jpeg,.png,image/jpeg,image/png';

const HEADS: Readonly<Record<StepKey, { title: string; sub: string }>> = {
  personal: { title: 'Teaching Application', sub: "Tell us about yourself, your teaching experience and the subjects you'd like to teach." },
  profile: { title: 'Teaching Profile', sub: "Tell us about your teaching experience, subjects, and how you'd like to teach on Maple." },
  qualifications: { title: 'Qualifications', sub: 'Tell us about your education, certifications and relevant teaching experience.' },
  verification: { title: 'Verification', sub: 'Help us verify your identity, credentials and teaching eligibility to keep Maple safe, trusted and high-quality.' },
  review: { title: 'Review & Submit', sub: 'Please review your information below, make any changes if needed, and submit your application.' },
};

const dateOf = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) : '');

/** Where a sent application stands: being reviewed, approved, or declined with Maple's reason. */
export function StatusBanner({ application }: { application: Application }) {
  if (application.status === 'draft') return null;
  if (application.status === 'declined') {
    return (
      <View style={[s.banner, s.bannerWarn]}>
        <Text style={s.bannerTitle}>Maple declined your application</Text>
        <Text style={s.bannerBody}>{application.declineReason}</Text>
        <Text style={s.bannerBody}>Change what&apos;s needed and submit it again.</Text>
      </View>
    );
  }
  if (application.status === 'approved') {
    return (
      <View style={[s.banner, s.bannerOk]}>
        <Text style={s.bannerTitle}>You&apos;re a verified teacher on Maple</Text>
        <Text style={s.bannerBody}>Maple approved your application, and your account now shows as verified.</Text>
        <View style={s.bannerAction}>
          <Button label="See your verification" icon="verified" onPress={() => router.push('/teach/verification')} />
        </View>
      </View>
    );
  }
  return (
    <View style={s.banner}>
      <Text style={s.bannerTitle}>Maple is reviewing your application</Text>
      <Text style={s.bannerBody}>
        You sent it{application.submittedAt ? ` on ${dateOf(application.submittedAt)}` : ''}. We&apos;ll tell you in your Maple inbox once a decision is made.
      </Text>
    </View>
  );
}

interface FormProps {
  application: Application;
  page: TeachersPage;
  wide: boolean;
  editable: boolean;
  scroller: RefObject<Scroller | null>;
}

type Note = { tone: 'ok' | 'error'; text: string } | null;

/** Opening the file chooser and uploading what was chosen, for documents and the profile photo. */
function useUploads(setNote: (n: Note) => void, editable: boolean): Uploads {
  const upload = useUploadDocument();
  const remove = useRemoveDocument();
  const photo = useUploadPhoto();
  const [busy, setBusy] = useState<Uploads['busy']>(null);
  const failed = (r: { status: string; error?: Error }) => {
    if (r.status === 'failed' && r.error) setNote({ tone: 'error', text: r.error.message });
  };
  const choose = pickUpload;
  if (!editable) return { busy: null, remove: () => undefined };
  return {
    busy,
    pick: choose
      ? async (kind: DocumentKind) => {
          const file = await choose(DOCUMENT_TYPES);
          if (!file) return;
          setNote(null);
          setBusy(kind);
          failed(await upload.submit({ kind, file }));
          setBusy(null);
        }
      : undefined,
    pickPhoto: choose
      ? async () => {
          const file = await choose(PHOTO_TYPES);
          if (!file) return;
          setNote(null);
          setBusy('photo');
          failed(await photo.submit(file));
          setBusy(null);
        }
      : undefined,
    remove: async (id: string) => {
      setNote(null);
      failed(await remove.submit(id));
    },
  };
}

export function ApplyForm({ application, page, wide, editable, scroller }: FormProps) {
  const [step, setStep] = useState<StepKey>(editable ? 'personal' : 'review');
  const [answers, setAnswers] = useState<Answers>(application.answers);
  const [confirm, setConfirm] = useState<Confirmations>({ accurate: false, terms: false });
  const [note, setNote] = useState<Note>(null);
  const save = useSaveAnswers();
  const send = useSubmitApplication();
  const uploads = useUploads(setNote, editable);
  const at = STEPS.findIndex((st) => st.key === step);
  const done = (key: StepKey) => stepDone(key, answers, application.documents, application.photo !== null);
  const change = (patch: Partial<Answers>) => setAnswers((a) => ({ ...a, ...patch }));

  /** Sends the answers; false (with the reason shown) when they couldn't be kept. */
  async function keep(): Promise<boolean> {
    const r = await save.submit(answers);
    if (r.status === 'failed') {
      setNote({ tone: 'error', text: r.error.message });
      return false;
    }
    return true;
  }

  async function saveDraft() {
    setNote(null);
    if (await keep()) setNote({ tone: 'ok', text: 'Draft saved.' });
  }

  async function go(key: StepKey) {
    if (key === step) return;
    if (editable && !(await keep())) return;
    setNote(null);
    setStep(key);
    scroller.current?.scrollTo({ y: 0, animated: false });
  }

  async function submit() {
    setNote(null);
    if (!(await keep())) return;
    const r = await send.submit({ confirm_accurate: confirm.accurate, accept_terms: confirm.terms });
    if (r.status === 'failed') setNote({ tone: 'error', text: r.error.message });
    else scroller.current?.scrollTo({ y: 0, animated: false });
  }

  const props = { answers, change, application, uploads, wide };
  const head = HEADS[step];
  const next = STEPS[at + 1];
  const side = step === 'personal' && editable ? <WhyPanel page={page} /> : <StepsPanel step={step} done={done} go={(k) => void go(k)} />;
  const working = save.busy || send.busy;

  return (
    <View style={[s.layout, !wide && s.layoutPhone]}>
      {wide ? <View style={s.side}>{side}</View> : null}
      <View style={s.card}>
        <StatusBanner application={application} />
        <View style={s.head}>
          <IconTile icon={STEPS[at].icon} size={Space.huge + Space.xs} />
          <View style={s.grow}>
            <Text style={wide ? s.title : s.titlePhone} accessibilityRole="header">
              {head.title}
            </Text>
            <Text style={s.sub}>{head.sub}</Text>
          </View>
        </View>
        {editable ? <Stepper step={step} done={done} go={(k) => void go(k)} wide={wide} /> : null}
        {step === 'personal' ? <StepPersonal {...props} /> : null}
        {step === 'profile' ? <StepProfile {...props} /> : null}
        {step === 'qualifications' ? <StepQualifications {...props} /> : null}
        {step === 'verification' ? <StepVerification {...props} /> : null}
        {step === 'review' ? <StepReview answers={answers} application={application} editable={editable} go={(k) => void go(k)} confirm={confirm} setConfirm={setConfirm} /> : null}
        {editable ? (
          <View style={[s.footer, !wide && s.footerPhone]}>
            <OutlineButton label="Save as Draft" icon="doc" onPress={() => void saveDraft()} disabled={working} stretch={!wide} />
            <View style={[s.footerRight, !wide && s.footerPhone]}>
              {at > 0 ? <OutlineButton label="Back" icon="arrowLeft" onPress={() => setStep(STEPS[at - 1].key)} disabled={working} stretch={!wide} /> : null}
              {next ? (
                <Button label={`Next: ${next.title}`} icon="arrowRight" size="large" busy={save.busy} onPress={() => go(next.key)} />
              ) : (
                <Button label="Submit Application" icon="send" size="large" busy={working} disabled={!confirm.accurate || !confirm.terms} onPress={submit} />
              )}
            </View>
          </View>
        ) : null}
        {note ? (
          <Text style={[s.note, note.tone === 'error' && s.noteError]} accessibilityRole={note.tone === 'error' ? 'alert' : undefined} accessibilityLiveRegion="polite">
            {note.text}
          </Text>
        ) : null}
      </View>
      {wide ? null : side}
    </View>
  );
}

const s = StyleSheet.create({
  grow: { flex: 1, minWidth: 0, gap: Space.xxs },
  layout: { flexDirection: 'row', gap: Space.xl, alignItems: 'flex-start' },
  layoutPhone: { flexDirection: 'column', alignItems: 'stretch' },
  side: { width: SIDE_WIDTH },
  card: { flex: 1, minWidth: 0, gap: Space.xl, padding: Space.xl, borderRadius: Radii.panel, backgroundColor: Maple.surface, ...CARD_SHADOW },
  head: { flexDirection: 'row', alignItems: 'center', gap: Space.lg },
  title: { ...TypeScale.displayCard, color: Maple.navy },
  titlePhone: { ...TypeScale.sectionTitle, color: Maple.navy },
  sub: { ...TypeScale.bodySecondary, color: Maple.body },
  footer: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: Space.sm, padding: Space.md, borderRadius: Radii.card, backgroundColor: Maple.canvas },
  footerRight: { flexDirection: 'row', flexWrap: 'wrap', flexShrink: 1, justifyContent: 'flex-end', gap: Space.sm },
  /** On a phone the buttons stack, the next step first. */
  footerPhone: { flexDirection: 'column-reverse', flexWrap: 'nowrap', alignItems: 'stretch', flexShrink: 0 },
  note: { ...TypeScale.bodySecondary, color: Maple.successText },
  noteError: { color: Maple.errorText },
  banner: { gap: Space.xxs, padding: Space.lg, borderRadius: Radii.card, backgroundColor: Maple.blueSoft, borderWidth: 1, borderColor: Maple.blueLine },
  bannerOk: { backgroundColor: Maple.successSoft, borderColor: Maple.success },
  bannerWarn: { backgroundColor: Maple.warningSoft, borderColor: Maple.warning },
  bannerTitle: { ...TypeScale.cardTitle, fontWeight: '700', color: Maple.navy },
  bannerBody: { ...TypeScale.bodySecondary, color: Maple.body },
  bannerAction: { flexDirection: 'row', marginTop: Space.xs },
});
