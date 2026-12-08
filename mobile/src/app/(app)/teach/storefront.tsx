import { useMemo } from 'react';

import {
  LiveTeacherStorefrontScreen,
  SampleTeacherStorefrontScreen,
} from '@/features/teacher/storefront/TeacherStorefrontScreen';
import { mockData } from '@/lib/mock';

/** Teacher Storefront & Growth Promotions Editor (/teach/storefront). */
export default function StorefrontScreen() {
  const mock = useMemo(() => mockData(), []);
  if (!mock) return <LiveTeacherStorefrontScreen />;
  return <SampleTeacherStorefrontScreen sf={mock.teacher.storefrontEditor} />;
}
