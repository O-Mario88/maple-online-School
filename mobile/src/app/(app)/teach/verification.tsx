import { useMemo } from 'react';

import { useShell } from '@/components/ui';
import { TeacherPage } from '@/features/teacher/frame/TeacherPage';
import {
  VERIFICATION_REF_WIDTH,
  VerificationDesk,
  VerificationPhone,
} from '@/features/teacher/verification/VerificationViews';
import { LiveVerification } from '@/features/teacher/verification/LiveVerification';
import { mockData } from '@/lib/mock';

/** Inventory 49: Teacher Verification & KYC Credentials Upload (`/(teacher)/verification`). */
export default function VerificationScreen() {
  const mock = useMemo(() => mockData(), []);
  const { wide } = useShell();
  if (!mock) return <LiveVerification />;
  const me = mock.teacher.teacherHome.me;
  const v = mock.teacher.verificationKyc;
  if (!wide) return <VerificationPhone v={v} me={me} />;
  return (
    <TeacherPage refWidth={VERIFICATION_REF_WIDTH}>
      <VerificationDesk v={v} me={me} />
    </TeacherPage>
  );
}
