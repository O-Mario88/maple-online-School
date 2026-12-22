import { useMemo } from 'react';
import { StyleSheet } from 'react-native';
import { useWindowDimensions } from '@/lib/window-size';

import { useShell } from '@/components/ui';
import { RefScale } from '@/features/public/home/RefScale';
import { CANVAS } from '@/features/teacher/frame/TeacherParts';
import {
  VERIFICATION_REF_WIDTH,
  VerificationDesk,
  VerificationPhone,
} from '@/features/teacher/verification/VerificationViews';
import { LiveVerification } from '@/features/teacher/verification/LiveVerification';
import { mockData } from '@/lib/mock';
import { PageScroll } from '@/components/shell/PageScroll';

/** Inventory 49: Teacher Verification & KYC Credentials Upload (`/(teacher)/verification`). */
export default function VerificationScreen() {
  const mock = useMemo(() => mockData(), []);
  const { wide } = useShell();
  const { width } = useWindowDimensions();
  if (!mock) return <LiveVerification />;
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
