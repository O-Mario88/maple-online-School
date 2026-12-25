import { useLocalSearchParams } from 'expo-router';
import { Fragment, useMemo } from 'react';
import { useWindowDimensions } from '@/lib/window-size';

import { useShell } from '@/components/ui';
import { AcademicsDesk, AcademicsPhone, AcademicsTablet } from '@/features/parent/academics/AcademicsViews';
import { LiveParentAcademics } from '@/features/parent/academics/LiveParentAcademics';
import { mockData } from '@/lib/mock';

/** Below this width a wide screen gets the tablet reference (no sidebar). */
const DESK_FROM = 1280;

/**
 * Child Assignments, Grades & Digital Report Cards (`/(parent)/academics`). The parent home sidebar opens it on a tab
 * (?tab=assignments, grades, report-cards or skill-tree); a new tab parameter opens the page afresh on that tab.
 */
export default function FamilyAcademicsScreen() {
  const { tab } = useLocalSearchParams<{ tab?: string }>();
  return (
    <Fragment key={tab ?? 'overview'}>
      <AcademicsPage />
    </Fragment>
  );
}

function AcademicsPage() {
  const mock = useMemo(() => mockData(), []);
  const { wide } = useShell();
  const { width } = useWindowDimensions();
  if (!mock) return <LiveParentAcademics />;
  const p = mock.portal.parent;
  if (!wide) return <AcademicsPhone p={p} />;
  return width >= DESK_FROM ? <AcademicsDesk p={p} /> : <AcademicsTablet p={p} />;
}
