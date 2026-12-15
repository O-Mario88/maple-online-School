import { useMemo } from 'react';

import { CANVAS } from '@/features/teacher/frame/TeacherParts';
import {
  VERIFICATION_REF_WIDTH,
  VerificationDesk,
  VerificationPhone,
} from '@/features/teacher/verification/VerificationViews';
import { LiveTeacherWorkspace } from '@/features/teacher/workspace/LiveTeacherWorkspace';
import { mockData } from '@/lib/mock';
import type { MockData } from '@/mock';

type VerificationKyc = MockData['teacher']['verificationKyc'];

/** Inventory 49: Teacher Verification & KYC Credentials Upload (`/(teacher)/verification`). */
export default function VerificationScreen() {
  const mock = useMemo(() => mockData(), []);
  return (
    <LiveTeacherWorkspace<VerificationKyc>
      module="verification"
      refWidth={VERIFICATION_REF_WIDTH}
      bg={CANVAS}
      loadingLabel="Loading verification and credentials"
      sample={mock ? { section: mock.teacher.verificationKyc, me: mock.teacher.teacherHome.me } : null}
      renderDesk={(v, me) => <VerificationDesk v={v} me={me} />}
      renderPhone={(v, me) => <VerificationPhone v={v} me={me} />}
    />
  );
}
