import { useMemo } from 'react';
import { StyleSheet, useWindowDimensions } from 'react-native';

import { useShell } from '@/components/ui';
import { RefScale } from '@/features/public/home/RefScale';
import { CANVAS } from '@/features/teacher/frame/TeacherParts';
import { LiveTeacherVerification } from '@/features/teacher/LiveTeacherScreens';
import {
  VERIFICATION_REF_WIDTH,
  VerificationDesk,
  VerificationPhone,
} from '@/features/teacher/verification/VerificationViews';
import { mockData } from '@/lib/mock';
import { PageScroll } from '@/components/shell/PageScroll';

/** Inventory 49: Teacher Verification & KYC Credentials Upload (`/(teacher)/verification`). */
export default function VerificationScreen() {
  const mock = useMemo(() => mockData(), []);
  const { wide } = useShell();
  const { width } = useWindowDimensions();
  if (!mock) return <LiveTeacherVerification />;
  const me = mock.teacher.teacherHome.me;
  const v = mock.teacher.verificationKyc;
  if (!wide) return <VerificationPhone v={v} me={me} />;
  return (
    <PageScroll style={styles.bg}>
      <RefScale width={width} refWidth={VERIFICATION_REF_WIDTH}>
        <VerificationDesk v={v} me={me} />
      </RefScale>
    </PageScroll>
  );
}

const styles = StyleSheet.create({
  bg: { backgroundColor: CANVAS },
});
