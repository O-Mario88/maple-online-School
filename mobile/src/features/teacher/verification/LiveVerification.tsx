/**
 * Teach › Verification in real builds: the approved design (VerificationDesk on a desk, VerificationPhone on a
 * phone) in its own frame, on the teacher's application to teach from the Go API. Each upload box picks a file
 * and keeps it on the application as that kind of document; Verification Status shows what is uploaded and where
 * the review stands; Submit for Verification takes the teacher to their application to finish it and accept
 * Maple's terms; the help buttons open Help and Messages.
 */
import { type Href, router } from 'expo-router';
import { useMemo } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';

import { PageScroll } from '@/components/shell/PageScroll';
import { Body, Button, Loading, useShell } from '@/components/ui';
import { RefScale } from '@/features/public/home/RefScale';
import { useTeacherApplication, useUploadDocument } from '@/features/public/for-teachers/apply/application-api';
import type { TeacherMe } from '@/features/teacher/frame/TeacherFrame';
import { CANVAS } from '@/features/teacher/frame/TeacherParts';
import { useTeacherStorefrontApi } from '@/features/teacher/storefront/storefront-api';
import { API_URL } from '@/lib/api/client';
import { useMe } from '@/lib/auth/auth-context';
import { useUnreadCount } from '@/lib/inbox/queries';
import { pickUpload } from '@/lib/pick-file';
import { toast } from '@/lib/toast';

import { submitStep, type VerificationDocKind, verificationFromApi } from './verification-data';
import { VERIFICATION_REF_WIDTH, VerificationDesk, type VerificationLive, VerificationPhone } from './VerificationViews';

const DOCUMENT_TYPES = '.pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png';

export function LiveVerification() {
  const state = useTeacherApplication(true);
  const storefront = useTeacherStorefrontApi();
  const upload = useUploadDocument();
  const me = useMe();
  const unread = useUnreadCount();
  const { wide } = useShell();
  const { width } = useWindowDimensions();
  const person: TeacherMe = { name: me.data?.full_name ?? '', notifications: unread.data ?? 0, mode: 'Teacher Mode' };

  const sf = storefront.data;
  const view = useMemo(() => {
    if (state.status !== 'ready' || !state.raw) return null;
    const base = API_URL.replace(/\/+$/, '');
    const avatar = sf?.avatar_url ? { uri: /^https?:\/\//.test(sf.avatar_url) ? sf.avatar_url : `${base}${sf.avatar_url}` } : undefined;
    return verificationFromApi(state.raw, {
      name: me.data?.full_name ?? '',
      username: sf?.handle ? `@${sf.handle}` : '',
      roleTitle: sf?.title ?? '',
      avatar,
    });
  }, [state, sf, me.data?.full_name]);

  const live = useMemo<VerificationLive | undefined>(() => {
    if (!view) return undefined;
    return {
      uploaded: view.uploaded,
      badge: view.badge,
      progress: view.progress,
      upload: (kind: VerificationDocKind) => {
        if (!pickUpload) {
          toast('Upload your documents from Maple on the web for now.');
          return;
        }
        const choose = pickUpload;
        void (async () => {
          const file = await choose(DOCUMENT_TYPES);
          if (!file) return;
          const r = await upload.submit({ kind, file });
          if (r.status === 'failed') toast(r.error.message);
          else if (r.status === 'done') toast(`Uploaded ${file.name}`);
        })();
      },
      submit: (confirmed: boolean) => {
        const step = submitStep(view, confirmed);
        toast(step.message);
        if (step.openApplication) router.push('/teachers/apply' as Href);
      },
      guide: () => router.push('/help' as Href),
      support: () => router.push('/messages' as Href),
    };
  }, [view, upload]);

  if (state.status === 'loading') return <Loading label="Loading your verification" />;
  if (state.status === 'not_teacher' || state.status === 'failed' || !view) {
    return (
      <View style={styles.message}>
        <Body muted>
          {state.status === 'not_teacher' ? 'Verification is for teacher accounts.' : 'Your verification didn’t load.'}
        </Body>
        {state.status === 'failed' ? <Button label="Try again" icon="restart" variant="secondary" onPress={state.retry} /> : null}
      </View>
    );
  }
  if (!wide) return <VerificationPhone v={view.kyc} me={person} live={live} />;
  return (
    <PageScroll style={styles.bg}>
      <RefScale width={width} refWidth={VERIFICATION_REF_WIDTH}>
        <VerificationDesk v={view.kyc} me={person} live={live} />
      </RefScale>
    </PageScroll>
  );
}

const styles = StyleSheet.create({
  bg: { backgroundColor: CANVAS },
  message: { padding: 24, gap: 12 },
});
